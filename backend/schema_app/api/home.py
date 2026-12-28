"""``/api/home`` (the flow board), ``/api/home/actions`` (its card buttons), ``/home/refresh`` and ``/home/dismiss-all``."""

from __future__ import annotations

import asyncio
import threading
import time
from typing import Any

from fastapi import APIRouter
from sqlalchemy import select

from schema_app.api.dashboard import provider_statuses
from schema_app.api_models import (
    ExecuteRequest,
    HomeActionIn,
    HomeActionOut,
    HomeClearedOut,
    HomeCompareOut,
    HomeOut,
    HomeRefreshOut,
    ItemStatus,
    ItemUpdate,
    JobStatus,
)
from schema_app.deps import CtxDep, SessionDep, pipeline_of
from schema_app.domain import ConflictPolicy, MatchHint
from schema_app.models import Event, Job, JobItem
from schema_app.services.home import (
    build_home,
    clear_vanished,
    compare_copies,
    dismiss,
    dismiss_all,
    dismiss_many,
    open_item_clauses,
    source_missing_clause,
)
from schema_app.services.jobs import RUNNABLE_ITEM_STATUSES, ApiError, conflict

router = APIRouter()

_RETRYABLE = {ItemStatus.ERROR.value, ItemStatus.REVIEW.value, ItemStatus.SKIPPED.value}
_ANSWERABLE = {ItemStatus.ERROR.value, ItemStatus.REVIEW.value, ItemStatus.MATCHED.value, ItemStatus.APPROVED.value}
# "You already have this one": what each answer does with the file in the way, for this one file.
_COPY_ANSWERS = {"replace": ConflictPolicy.OVERWRITE, "keep_both": ConflictPolicy.INDEX}
_LOOKING_UP = {JobStatus.QUEUED.value, JobStatus.MATCHING.value}
_SKIPPABLE = {ItemStatus.REVIEW.value, ItemStatus.ERROR.value, ItemStatus.MATCHED.value, ItemStatus.APPROVED.value}
_APPROVABLE = {ItemStatus.REVIEW.value, ItemStatus.MATCHED.value, ItemStatus.APPROVED.value}
# Review warnings that mean "the match itself is the problem": retrying re-runs matching.
_REMATCH_WARNINGS = ("no_match", "match_error", "matcher_unavailable", "provider_error", "parse_error")

# Every open tab polls the board, and refetches it on pushes: one build serves them all for a moment.
# An entry is reused only while nothing was published since (bus version) and the settings are the
# same; the TTL bounds what pushes don't cover (files settling in watch folders).
HOME_TTL = 1.0
_home_cache: dict[int, tuple[float, tuple[Any, ...], HomeOut]] = {}
_home_lock = threading.Lock()


def _cached_home(ctx: Any, key: tuple[Any, ...]) -> HomeOut | None:
    entry = _home_cache.get(id(ctx))
    if entry is not None and entry[1] == key and time.monotonic() - entry[0] < HOME_TTL:
        return entry[2]
    return None


def forget_home(ctx: Any) -> None:
    """Drop the cached board (after a Home action: the next poll must show its effect)."""
    _home_cache.pop(id(ctx), None)


@router.get("/home", response_model=HomeOut)
def home(session: SessionDep, ctx: CtxDep) -> HomeOut:
    settings = ctx.store.get_app()
    key = (getattr(ctx.bus, "version", None), settings.model_dump_json())
    hit = _cached_home(ctx, key)
    if hit is not None:
        return hit
    with _home_lock:  # concurrent polls wait for one build instead of each building the board
        hit = _cached_home(ctx, key)
        if hit is not None:
            return hit
        out = build_home(session, settings, watch=ctx.watch, providers=provider_statuses(ctx))
        if len(_home_cache) > 8:  # one entry per app (tests start many)
            _home_cache.clear()
        _home_cache[id(ctx)] = (time.monotonic(), key, out)
        return out


@router.get("/home/compare/{item_id}", response_model=HomeCompareOut)
def home_compare(item_id: int, session: SessionDep) -> HomeCompareOut:
    """The copy in the library and the new file, for a card that asks which one to keep."""
    return compare_copies(session, item_id)


@router.post("/home/refresh", response_model=HomeRefreshOut)
async def home_refresh(ctx: CtxDep) -> HomeRefreshOut:
    """Re-check the disk: cards for files that are no longer there (cleaned out by hand) clear, and
    finished files sitting in the watch (download) folders start now instead of after the settle wait."""

    def run() -> int:
        with ctx.db.session() as session:
            return clear_vanished(session)

    cleared = await asyncio.to_thread(run)
    started = await ctx.watch.scan_now() if ctx.watch is not None else 0
    forget_home(ctx)
    return HomeRefreshOut(cleared=cleared, started=started)


@router.post("/home/dismiss-all", response_model=HomeClearedOut)
async def home_dismiss_all(ctx: CtxDep) -> HomeClearedOut:
    """Clear the whole Needs review list (the files themselves are left alone)."""

    def run() -> int:
        with ctx.db.session() as session:
            return dismiss_all(session)

    cleared = await asyncio.to_thread(run)
    forget_home(ctx)
    return HomeClearedOut(cleared=cleared)


def _parse_key(key: str) -> tuple[str, int]:
    kind, _, raw = key.partition(":")
    if kind not in {"item", "event", "group"} or not raw.isdigit():
        raise ApiError(404, f"unknown card {key!r}")
    return kind, int(raw)


@router.post("/home/actions", response_model=HomeActionOut, response_model_exclude_none=True)
async def home_action(body: HomeActionIn, ctx: CtxDep) -> HomeActionOut:
    try:
        return await _home_action(body, ctx)
    finally:
        forget_home(ctx)


async def _home_action(body: HomeActionIn, ctx: Any) -> HomeActionOut:
    kind, ref = _parse_key(body.key)
    if kind == "group":
        if body.action != "dismiss":
            raise conflict("a grouped card can only be dismissed")

        def dismiss_group() -> None:
            with ctx.db.session() as session:
                ids = session.scalars(
                    select(JobItem.id).where(JobItem.job_id == ref, *open_item_clauses(), source_missing_clause())
                ).all()  # fmt: skip
                if not ids:
                    raise ApiError(404, "nothing to dismiss for this job")
                dismiss_many(session, "item", ids)  # one insert + one prune, not one per file

        await asyncio.to_thread(dismiss_group)
        return HomeActionOut()
    if kind == "event":
        if body.action != "dismiss":
            raise conflict("an event card can only be dismissed")

        def dismiss_event() -> None:
            with ctx.db.session() as session:
                if session.get(Event, ref) is None:
                    raise ApiError(404, "event not found")
                dismiss(session, "event", ref)

        await asyncio.to_thread(dismiss_event)
        return HomeActionOut()

    def load() -> tuple[str, int, bool, list[str], str | None]:
        with ctx.db.session() as session:
            item = session.get(JobItem, ref)
            if item is None:
                raise ApiError(404, "item not found")
            runnable = bool(item.proposed_path and (item.selected_candidate_id or item.path_overridden))
            job = session.get(Job, item.job_id)
            return item.status, item.job_id, runnable, list(item.warnings or []), job.status if job else None

    status, job_id, runnable, warnings, job_status = await asyncio.to_thread(load)
    pipeline = pipeline_of(ctx)

    async def run(policy: ConflictPolicy | None = None) -> None:
        """Move just this file, behind whatever the job is moving right now."""
        await pipeline.execute_job(job_id, ExecuteRequest(item_ids=[ref], conflict_policy=policy), queue=True)

    if body.action != "dismiss" and job_status in _LOOKING_UP:
        # Answering now would approve the file with nothing left to move it.
        raise conflict("Schema is still looking up the other files of this download. Try again in a moment.")
    out = HomeActionOut()
    if body.action == "dismiss":

        def dismiss_item() -> None:
            with ctx.db.session() as session:
                dismiss(session, "item", ref)

        await asyncio.to_thread(dismiss_item)
    elif body.action == "skip":
        if status not in _SKIPPABLE:
            raise conflict(f"item is {status}; only items waiting for you can be skipped")
        await pipeline.update_item(ref, ItemUpdate(status="skipped"), while_running=True)
    elif body.action == "approve":
        if status not in _APPROVABLE:
            raise conflict(f"item is {status}; only matched items or items in review can be approved")
        if status != ItemStatus.APPROVED.value:
            await pipeline.update_item(ref, ItemUpdate(status="approved"), while_running=True)
        await run()
    elif body.action == "pick":
        if status not in _ANSWERABLE:
            raise conflict(f"item is {status}; its match can't be changed here")
        if not body.candidate_id:
            raise ApiError(422, "pick needs a candidate_id")
        item = await pipeline.update_item(ref, ItemUpdate(selected_candidate_id=body.candidate_id), while_running=True)
        if item.status in RUNNABLE_ITEM_STATUSES:
            await run()
        else:  # e.g. the picked film is already in the library
            out.still_asking = True
    elif body.action in _COPY_ANSWERS:
        if status not in _ANSWERABLE or not runnable:
            raise conflict(f"item is {status}; there is nothing to choose between")
        if status != ItemStatus.APPROVED.value:
            await pipeline.update_item(ref, ItemUpdate(status="approved"), while_running=True)
        await run(_COPY_ANSWERS[body.action])
    elif body.action == "retry":
        if status not in _RETRYABLE:
            raise conflict(f"item is {status}; only failed or waiting items can be retried")
        rematch = not runnable or any(w.startswith(_REMATCH_WARNINGS) for w in warnings)
        if rematch:
            item = await pipeline.rematch_item(ref, MatchHint(), while_running=True)
            if item.status in RUNNABLE_ITEM_STATUSES:
                await run()
            else:
                out.still_asking = True
        else:
            await pipeline.update_item(ref, ItemUpdate(status="approved"), while_running=True)
            await run()
    return out
