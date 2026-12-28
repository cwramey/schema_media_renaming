/**
 * Mock Home board and History feed for `npm run dev:mock`, seeded with made-up samples
 * (one file waiting, one downloading, a few questions, a library and a week of history).
 * A tiny simulation moves the settling file through Renaming into the library when its wait ends.
 * Dev-only: never imported by production code paths.
 */
import { ApiError } from '@/api/client';
import type {
  HistoryEntry,
  HistoryFilter,
  HistoryPage,
  HomeActionRequest,
  HomeActionResult,
  HomeCompare,
  HomeOut,
  IncomingFile,
  LibraryCard,
  MediaKind,
  NeedsYouCard,
  OperationOut,
  RenamingCard,
} from '@/api/types';
import { providers } from './data';

const GB = 1024 ** 3;
const DL = '/media/downloads';
const MOVIES = '/media/movies';
const TV = '/media/tv';

/** Local wall-clock time `daysAgo` days back, never later than a few minutes ago. */
function at(daysAgo: number, h: number, m: number): string {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, h, m);
  // Before that time of day: a few minutes ago instead, keeping later times newer.
  const latest = now.getTime() - (24 * 60 - (h * 60 + m)) * 1000;
  return new Date(Math.min(d.getTime(), latest)).toISOString();
}

/* ------------------------------------------------------------------ incoming (simulated) */

interface SimIncoming extends IncomingFile {
  /** When the simulated rename finishes (after the settle wait ends). */
  doneAt?: number;
}

const SETTLE = 120;
let incoming: SimIncoming[] = [];
let renaming: RenamingCard[] = [];

function seedIncoming() {
  const now = Date.now();
  incoming = [
    {
      folder_id: 1,
      path: `${DL}/Never.After.Dark.2026.1080p.WEBRip.DUAL.10Bit.DDP5.1.x265-NeoNoir.mkv`,
      name: 'Never.After.Dark.2026.1080p.WEBRip.DUAL.10Bit.DDP5.1.x265-NeoNoir.mkv',
      size: 1.4 * GB,
      state: 'settling',
      settle_seconds: SETTLE,
      stable_since: new Date(now - 72_000).toISOString(),
      settles_at: new Date(now + 48_000).toISOString(),
      title_guess: 'Never After Dark (2026)',
    },
    {
      folder_id: 1,
      path: `${DL}/The.Last.Lighthouse.2026.2160p.WEB-DL.DDP5.1.HEVC-FLUX.mkv.part`,
      name: 'The.Last.Lighthouse.2026.2160p.WEB-DL.DDP5.1.HEVC-FLUX.mkv.part',
      size: 3.1 * GB,
      state: 'partial',
      settle_seconds: SETTLE,
      stable_since: null,
      settles_at: null,
      title_guess: 'The Last Lighthouse (2026)',
    },
  ];
  renaming = [];
}

/* ------------------------------------------------------------------ needs you */

let needsYou: NeedsYouCard[] = [];

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const question = (over: Partial<NeedsYouCard> & Pick<NeedsYouCard, 'key' | 'title' | 'reason' | 'reason_code'>): NeedsYouCard => ({
  kind: 'item',
  item_id: null,
  job_id: 1,
  event_id: null,
  primary: null,
  candidate_title: null,
  season: null,
  episode: null,
  confidence: null,
  media: 'movie',
  options: [],
  can_add: false,
  can_replace: false,
  ts: ago(4),
  ...over,
});

const option = (id: string, title: string, year: number, score: number) => ({
  id: `tmdb:movie:${id}`,
  title,
  year,
  kind: 'movie' as const,
  season: null,
  episode: null,
  score,
  poster_url: null,
});

function seedNeedsYou() {
  needsYou = [
    question({
      key: 'item:104',
      item_id: 104,
      title: 'Low.Tide.1080p.WEB-DL.DDP5.1.H.264-GRP.mkv',
      reason: 'Not sure this is Low Tide (2003) (71% match)',
      reason_code: 'low_confidence',
      primary: { label: 'Use Low Tide (2003)', action: 'approve' },
      candidate_title: 'Low Tide (2003)',
      confidence: 0.71,
      options: [option('701', 'Low Tide', 2003, 0.71), option('702', 'Low Tide', 2019, 0.66)],
      can_add: true,
    }),
    question({
      key: 'item:109',
      item_id: 109,
      title: 'Glass.Harbor.2011.2160p.UHD.BluRay.HDR.x265-GRP.mkv',
      reason: 'A file with that name already exists (Glass Harbor (2011))',
      reason_code: 'conflict',
      primary: { label: 'Skip', action: 'skip' },
      candidate_title: 'Glass Harbor (2011)',
      confidence: 0.98,
      can_add: true,
      can_replace: true,
      ts: ago(5),
    }),
    question({
      key: 'item:112',
      item_id: 112,
      title: 'The Funboy Fight.mkv',
      reason: 'Looks like a bonus clip of Paper Moons (2004).',
      reason_code: 'extra',
      primary: { label: 'Skip as extra', action: 'skip' },
      candidate_title: 'Paper Moons (2004)',
      confidence: 0.62,
      can_add: true,
      ts: ago(6),
    }),
    question({
      key: 'group:8',
      kind: 'group',
      job_id: 8,
      count: 1019,
      title: "1,019 files from job 'tv' no longer exist at their source",
      reason: 'The file was moved or deleted before Schema could rename it',
      reason_code: 'source_missing',
      primary: { label: 'Dismiss all', action: 'dismiss' },
      media: 'unknown',
      ts: ago(9),
    }),
  ];
}

/* ------------------------------------------------------------------ history + library */

let history: HistoryEntry[] = [];
let totalFiles = 156;
let totalBytes = 2.7 * 1024 ** 4;
let nextOpId = 300;

const entry = (over: Partial<HistoryEntry> & Pick<HistoryEntry, 'key' | 'type' | 'ts' | 'title' | 'source'>): HistoryEntry => ({
  kind: 'movie',
  destination: null,
  detail: null,
  bytes: 0,
  mode: null,
  operation_id: null,
  item_id: null,
  job_id: null,
  can_undo: false,
  can_fix: false,
  can_add: false,
  show: null,
  season: null,
  episode: null,
  confidence: null,
  started_at: null,
  moved_at: null,
  replaced: false,
  ...over,
});

function moved(
  operation_id: number,
  title: string,
  from: string,
  to: string,
  bytes: number,
  ts: string,
  kind: MediaKind = 'movie',
): HistoryEntry {
  const ep = /^(.*) · S(\d+)E(\d+)$/.exec(title);
  return entry({
    key: `op:${operation_id}`,
    type: 'moved',
    ts,
    title,
    kind,
    source: from,
    destination: to,
    bytes,
    mode: 'move',
    operation_id,
    item_id: operation_id,
    job_id: 1,
    can_undo: true,
    show: ep ? ep[1] : null,
    season: ep ? Number(ep[2]) : null,
    episode: ep ? Number(ep[3]) : null,
    confidence: 0.98,
    started_at: new Date(Date.parse(ts) - 45_000).toISOString(),
    moved_at: ts,
  });
}

const FILLER = [
  'Paper Moons (2004)',
  'The Quiet Meridian (2019)',
  'Iron Orchard (1987)',
  'Glass Harbor (2011)',
  'Northbound (1999)',
  'Cinder & Salt (2015)',
  'A Year Without Winter (2021)',
  'Low Tide (2003)',
];

function seedHistory() {
  history = [
    entry({
      key: 'op:240',
      type: 'undone',
      ts: at(0, 11, 42),
      title: 'Iron Orchard (2023)',
      source: `${DL}/Iron Orchard 2023 2160p WEB-DL DDP5.1 Atmos HDR10 HEVC-CMRG.mkv`,
      destination: `${MOVIES}/Iron Orchard (2023)/Iron Orchard (2023).mkv`,
      detail: `Moved back to ${DL}`,
      bytes: 18.2 * GB,
      mode: 'move',
      operation_id: 240,
      item_id: 240,
      job_id: 1,
      can_add: true,
      confidence: 0.97,
      started_at: at(0, 11, 20),
      moved_at: at(0, 11, 21),
    }),
    entry({
      key: 'item:150',
      type: 'problem',
      ts: at(0, 9, 15),
      title: 'Harbor.Lights.S01E01',
      kind: 'series',
      source: `${DL}/Harbor.Lights.S01E01.mkv`,
      detail: 'Not enough free space to move this file',
      item_id: 109,
      job_id: 1,
      can_fix: true,
      started_at: at(0, 9, 14),
    }),
    moved(
      203,
      'Soulm8te (2026)',
      `${DL}/Soulm8te.2026.1080p.WEBRip.10Bit.DDP5.1.x265-NeoNoir.mkv`,
      `${MOVIES}/Soulm8te (2026)/Soulm8te (2026).mkv`,
      1.4 * GB,
      at(1, 18, 14),
    ),
    moved(
      202,
      'A Nightmare on Elm Street 3 – Dream Warriors (1987)',
      `${DL}/A Nightmare on Elm Street 3 Dream Warriors 1987 REPACK 1080p BluRay x265-YAWNTiC.mkv`,
      `${MOVIES}/A Nightmare on Elm Street 3 - Dream Warriors (1987)/A Nightmare on Elm Street 3 - Dream Warriors (1987).mkv`,
      4.1 * GB,
      at(1, 18, 14),
    ),
    moved(
      201,
      'Hallowarrior (2026)',
      `${DL}/Hallowarrior.2026.1080p.WEBRip.x264.AAC5.1-[YTS.GG - YTS.BZ].mp4`,
      `${MOVIES}/Hallowarrior (2026)/Hallowarrior (2026).mp4`,
      1.4 * GB,
      at(1, 18, 8),
    ),
    ...[3, 2, 1].map((ep) =>
      moved(
        204 + ep,
        `Harbor Lights (2024) · S01E0${ep}`,
        `${DL}/Harbor.Lights.2024.S01E0${ep}.1080p.WEB.h264.mkv`,
        `${TV}/Harbor Lights (2024)/Season 01/Harbor Lights - S01E0${ep}.mkv`,
        2.1 * GB,
        at(1, 12, 30 - ep),
        'series',
      ),
    ),
    entry({
      key: 'item:103',
      type: 'skipped',
      ts: at(2, 19, 5),
      title: 'Sample',
      source: `${DL}/True.Romance.1993/sample.mkv`,
      detail: 'Sample clip',
      item_id: 103,
      job_id: 1,
      can_add: true,
      started_at: at(2, 19, 3),
    }),
    moved(
      200,
      "Trick 'r Treat (2007)",
      `${MOVIES}/Trick'r.Treat.2007.mkv`,
      `${MOVIES}/Trick 'r Treat (2007)/Trick 'r Treat (2007).mkv`,
      56.8 * GB,
      at(2, 19, 4),
    ),
    moved(
      199,
      'True Romance (1993)',
      `${MOVIES}/True Romance 1993 Director's Cut.mkv`,
      `${MOVIES}/True Romance (1993)/True Romance (1993) - Director's Cut.mkv`,
      27.4 * GB,
      at(2, 19, 4),
    ),
  ];
  // Older filler so "Show older" has something to page through.
  for (let i = 0; i < 64; i++) {
    const title = FILLER[i % FILLER.length];
    const id = 198 - i;
    const name = title.replace(/[()]/g, '').replace(/ /g, '.');
    history.push(
      moved(id, title, `${DL}/${name}.1080p.BluRay.x264.mkv`, `${MOVIES}/${title}/${title}.mkv`, (2 + (i % 9)) * GB, at(3 + Math.floor(i / 3), 20 - (i % 3), 10 + i % 40)),
    );
  }
  totalFiles = 156;
  totalBytes = 2.7 * 1024 ** 4;
}

function libraryRecent(): LibraryCard[] {
  return history
    .filter((e) => e.type === 'moved' && e.operation_id !== null && e.destination)
    .slice(0, 12)
    .map(({ operation_id, item_id, title, kind, destination, ts, bytes, can_undo, mode, replaced, show, season, episode }) => ({
      operation_id: operation_id as number,
      item_id,
      title,
      kind,
      destination: destination as string,
      ts,
      bytes,
      can_undo,
      mode,
      replaced,
      show,
      season,
      episode,
    }));
}

export function resetHomeMock() {
  seedIncoming();
  seedNeedsYou();
  seedHistory();
}
resetHomeMock();

/* ------------------------------------------------------------------ simulation */

function tick() {
  const now = Date.now();
  for (const f of incoming) {
    if (f.state !== 'settling' || !f.settles_at || Date.parse(f.settles_at) > now || f.doneAt) continue;
    f.doneAt = now + 6_000;
    renaming = [
      ...renaming,
      { item_id: 900 + renaming.length, job_id: 1, title: f.title_guess ?? f.name, filename: f.name, status: 'executing', job_progress: 0.4 },
    ];
  }
  const finished = incoming.filter((f) => f.doneAt !== undefined && f.doneAt <= now);
  if (finished.length === 0) return;
  incoming = incoming.filter((f) => !finished.includes(f));
  for (const f of finished) {
    const title = f.title_guess ?? f.name;
    renaming = renaming.filter((r) => r.filename !== f.name);
    history = [
      moved(nextOpId++, title, f.path, `${MOVIES}/${title}/${title}.mkv`, f.size, new Date().toISOString()),
      ...history,
    ];
    totalFiles += 1;
    totalBytes += f.size;
  }
}

/* ------------------------------------------------------------------ handlers */

export function homeOut(status: Pick<HomeOut['status'], 'watch' | 'media_servers'>): HomeOut {
  tick();
  return {
    needs_you_count: needsYou.reduce((n, c) => n + (c.count ?? 1), 0),
    incoming: incoming.map(({ doneAt: _d, ...f }) => f).filter((f) => !renaming.some((r) => r.filename === f.name)),
    needs_you: needsYou,
    renaming,
    library: { recent: libraryRecent(), total_files: totalFiles, total_bytes: totalBytes },
    status: {
      ...status,
      // The demo catalogue's AniDB ban is not Home's business: optional providers stay quiet.
      providers: providers.filter((p) => p.name === 'tmdb' || p.name === 'tvmaze'),
    },
    server_time: new Date().toISOString(),
  };
}

export function homeDismissAll(): { cleared: number } {
  const cleared = needsYou.length;
  needsYou = [];
  return { cleared };
}

const gone = (path: string) => new ApiError(404, 'That card is gone', 'That card is gone', path);

export function homeAction(body: HomeActionRequest): HomeActionResult {
  const card = needsYou.find((c) => c.key === body.key);
  if (!card) {
    // "Add it again" / "Try again" from History and the library list.
    const old = history.find((e) => `item:${e.item_id}` === body.key && (e.can_add || e.can_fix));
    if (!old || body.action !== 'retry') throw gone('/home/actions');
    history = [
      moved(nextOpId++, old.title, old.source, old.destination ?? `${MOVIES}/${old.title}/${old.title}.mkv`, old.bytes, new Date().toISOString(), old.kind),
      ...history.filter((e) => e !== old),
    ];
    return { ok: true };
  }
  needsYou = needsYou.filter((c) => c.key !== body.key);
  if (body.action === 'dismiss') return { ok: true };
  const now = new Date().toISOString();
  if (body.action === 'skip') {
    const { key, title, media, item_id, job_id } = card;
    history = [
      entry({ key, type: 'skipped', ts: now, title, kind: media, source: `${DL}/${title}`, detail: 'Skipped', item_id, job_id, can_add: true }),
      ...history,
    ];
  } else {
    const picked = card.options.find((o) => o.id === body.candidate_id);
    const name = picked ? `${picked.title} (${picked.year})` : (card.candidate_title ?? card.title);
    history = [
      { ...moved(nextOpId++, name, `${DL}/${card.title}`, `${MOVIES}/${name}/${name}.mkv`, 4.2 * GB, now, card.media), replaced: body.action === 'replace' },
      ...history,
    ];
    totalFiles += 1;
  }
  return { ok: true };
}

export function homeCompare(itemId: number): HomeCompare {
  const card = needsYou.find((c) => c.item_id === itemId);
  if (!card) throw gone(`/home/compare/${itemId}`);
  const have = `${card.candidate_title}.mkv`;
  return {
    existing: { path: `${MOVIES}/${card.candidate_title}/${have}`, name: have, size: 7.4 * GB, resolution: '1080p', hdr: false },
    incoming: { path: `${DL}/${card.title}`, name: card.title, size: 21.6 * GB, resolution: '2160p', hdr: true },
  };
}

export function startNow(folderId: number, path?: string): { started: number } {
  let started = 0;
  const nowIso = new Date().toISOString();
  for (const f of incoming) {
    if (f.folder_id !== folderId || f.state !== 'settling' || (path && f.path !== path)) continue;
    f.settles_at = nowIso;
    started += 1;
  }
  return { started };
}

export function historyPage(query: Record<string, unknown> | undefined): HistoryPage {
  tick();
  const filter = (query?.filter as HistoryFilter | undefined) ?? 'all';
  const q = String(query?.q ?? '').toLowerCase();
  const kind = query?.kind as MediaKind | undefined;
  const limit = typeof query?.limit === 'number' ? query.limit : 50;
  const offset = query?.before ? Number(query.before) : 0;
  const type = { all: null, moved: 'moved', skipped: 'skipped', problems: 'problem', undone: 'undone' }[filter];
  const matching = history.filter(
    (e) =>
      (!type || e.type === type) &&
      (!kind || e.kind === kind) &&
      (!q || e.title.toLowerCase().includes(q) || e.source.toLowerCase().includes(q) || (e.destination ?? '').toLowerCase().includes(q)),
  );
  const entries = matching.slice(offset, offset + limit);
  return { entries, next_before: offset + limit < matching.length ? String(offset + limit) : null };
}

/** Undo for operations that live in the Home/History mock (null when the id is not one of them). */
export function undoOperation(id: number): OperationOut | null {
  const e = history.find((x) => x.operation_id === id);
  if (!e) return null;
  if (e.type !== 'moved') throw new ApiError(409, 'Already undone', 'Already undone', `/operations/${id}/undo`);
  Object.assign(e, { type: 'undone', can_undo: false, can_add: true, detail: 'Moved back to downloads', ts: new Date().toISOString() });
  history = [e, ...history.filter((x) => x !== e)];
  totalFiles -= 1;
  totalBytes -= e.bytes;
  return {
    id,
    job_id: e.job_id,
    item_id: e.item_id,
    mode: 'move',
    source: e.source,
    destination: e.destination ?? '',
    status: 'undone',
    bytes: e.bytes,
    sidecars: [],
    error: null,
    created_at: e.ts,
    undone_at: new Date().toISOString(),
  };
}
