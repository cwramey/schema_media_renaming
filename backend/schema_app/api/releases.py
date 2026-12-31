"""``POST /api/releases/rank``: which release of a pasted list to get (SPEC §6.6)."""

from __future__ import annotations

import asyncio
import logging

from fastapi import APIRouter

from schema_app.api_models import ReleaseRanking, ReleaseRankRequest
from schema_app.core import releases
from schema_app.deps import AppContext, CtxDep
from schema_app.domain import MatchHint, MediaKind, MovieInfo, ParsedMedia
from schema_app.services.jobs import ApiError

log = logging.getLogger(__name__)
router = APIRouter()

LOOKUP_SECONDS = 8.0  # the answer doesn't wait longer than this for the film's length
LOOKUP_CONFIDENCE = 0.7


async def _look_up(ctx: AppContext, parsed: ParsedMedia) -> MovieInfo | None:
    """The film the list is about, for its length and language. The ranking works without it."""
    if ctx.matcher is None:
        return None
    try:
        async with asyncio.timeout(LOOKUP_SECONDS):
            result = await ctx.matcher.match(parsed, MatchHint(kind=MediaKind.MOVIE))
    except Exception as exc:
        log.info("no film details for %r: %s", parsed.title, exc or type(exc).__name__)
        return None
    best = result.best
    return best.movie if best is not None and best.score >= LOOKUP_CONFIDENCE else None


@router.post("/releases/rank", response_model=ReleaseRanking)
async def releases_rank(req: ReleaseRankRequest, ctx: CtxDep) -> ReleaseRanking:
    rows = await asyncio.to_thread(releases.read_listing, req.text)
    if not rows:
        raise ApiError(422, "no releases found in that text")
    main = releases.main_title(rows)
    film = await _look_up(ctx, main) if main is not None and not releases.is_episodic(rows) else None
    language = ctx.store.get_providers().language
    return await asyncio.to_thread(
        lambda: releases.rank_releases(rows, film=film, minutes=req.runtime_minutes, language=language)
    )
