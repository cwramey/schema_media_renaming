/** Turns journal entries into the lines History shows: one per film, one per season (pure, unit tested). */
import type { HistoryEntry, HistoryEntryType, MediaKind, RenameMode } from '@/api/types';
import { formatBytes, sentence } from '@/lib/format';
import { LIBRARY_NAME, countFiles, fullTitle, seasonName, undoReturnsFile, undoneTitle } from '@/lib/words';

export interface HistoryLine {
  key: string;
  type: HistoryEntryType;
  title: string;
  /** What it is called in a sentence ("Undo Battleship (2012)"). */
  name: string;
  sub: string;
  /** When the newest of its files was handled. */
  ts: string;
  /** Newest first. More than one: episodes of one season. */
  entries: HistoryEntry[];
}

export interface LogStep {
  ts: string;
  text: string;
}

const isEpisode = (e: HistoryEntry): e is HistoryEntry & { show: string; season: number; episode: number } =>
  !!e.show && typeof e.season === 'number' && typeof e.episode === 'number';

const UNDO_FAILED = 'Undo failed';
const undoFailed = (e: HistoryEntry) => e.type === 'moved' && !!e.detail?.startsWith(UNDO_FAILED);

/** Folds the episodes of one season that ended the same way on the same day into one line. */
export function historyLines(entries: readonly HistoryEntry[]): HistoryLine[] {
  const groups = new Map<string, HistoryEntry[]>();
  for (const e of entries) {
    const folds = isEpisode(e) && (e.type === 'moved' || e.type === 'undone') && !undoFailed(e);
    let key = folds ? `${e.type}|${e.kind}|${e.show}|${e.season}` : e.key;
    // The same episode again (a newer copy) is not another episode: it gets its own line.
    while (groups.get(key)?.some((x) => x.episode === e.episode)) key += '+';
    const group = groups.get(key);
    if (group) group.push(e);
    else groups.set(key, [e]);
  }
  return [...groups.values()].map(line);
}

const fileName = (path: string) => path.split(/[\\/]/).pop() || path;

const intoLibrary = (kind: MediaKind) => (kind === 'unknown' ? 'your library' : LIBRARY_NAME[kind]);

function line(entries: HistoryEntry[]): HistoryLine {
  const e = entries[0];
  const many = entries.length > 1;
  const name = !isEpisode(e) ? e.title : many ? `${e.show}, ${seasonName(e.season)}` : fullTitle(e.show, e.season, e.episode);
  const base = { key: e.key, type: e.type, name, ts: e.ts, entries };
  switch (e.type) {
    case 'moved': {
      const bytes = entries.reduce((n, x) => n + x.bytes, 0);
      const size = `${countFiles(e.kind, entries.length, isEpisode(e))}${bytes > 0 ? `, ${formatBytes(bytes)}` : ''}`;
      return {
        ...base,
        title: `${name} was added to ${intoLibrary(e.kind)}`,
        sub: undoFailed(e) ? 'It could not be put back. Open this line to see why.' : size,
      };
    }
    case 'undone':
      return {
        ...base,
        title: undoneTitle(name, e.mode),
        sub: many ? `You pressed Undo, ${countFiles(e.kind, entries.length, true)}` : 'You pressed Undo',
      };
    case 'problem':
      return { ...base, title: `${name} could not be added`, sub: e.detail ?? 'Something went wrong with this file' };
    case 'skipped':
      return { ...base, title: skippedTitle(e, name), sub: fileName(e.source) };
  }
}

const isSample = (e: HistoryEntry) => e.detail === 'Sample clip';
const isBonus = (e: HistoryEntry) => !!e.detail?.startsWith('Bonus clip');

function skippedTitle(e: HistoryEntry, name: string): string {
  if (isSample(e)) return 'A sample clip was left alone';
  if (isBonus(e)) return 'A bonus clip was left alone';
  return `${name} was left alone`;
}

/* ------------------------------------------------------------------ what happened */

const ACTED: Record<RenameMode, string> = {
  move: 'renamed and moved to',
  copy: 'copied under its new name to',
  hardlink: 'linked under its new name in',
  symlink: 'linked under its new name in',
  keeplink: 'renamed and moved to',
  test: 'tried out for',
};

/** The story of a line, oldest step first. */
export function storyOf({ entries, name }: HistoryLine): LogStep[] {
  const e = entries[0];
  const many = entries.length > 1;
  const first = (pick: (x: HistoryEntry) => string | null) => entries.map(pick).filter((t): t is string => !!t).sort()[0];
  const steps: LogStep[] = [];

  const started = first((x) => x.started_at);
  if (started) steps.push({ ts: started, text: `Schema started on the file${many ? 's' : ''}.` });

  const done = e.moved_at ?? e.ts;
  if (e.confidence !== null) {
    const sure = Math.round(Math.min(...entries.map((x) => x.confidence ?? 1)) * 100);
    steps.push({ ts: done, text: `It recognized ${many ? 'them' : 'it'} as ${name}, ${sure}% sure.` });
  }

  if (e.type === 'moved' || e.type === 'undone') {
    const how = ACTED[(e.mode as RenameMode | null) ?? 'move'] ?? ACTED.move;
    steps.push({
      ts: done,
      text: many
        ? `The ${entries.length} files were ${how.replace('its new name', 'their new names')} ${intoLibrary(e.kind)}.`
        : `It was ${how} ${intoLibrary(e.kind)}.`,
    });
    if (entries.some((x) => x.replaced)) steps.push({ ts: done, text: 'The new file took the place of the copy you had.' });
    if (undoFailed(e)) steps.push({ ts: e.ts, text: `You pressed Undo, but it did not work. ${sentence((e.detail ?? '').slice(UNDO_FAILED.length).replace(/^:\s*/, ''))}`.trim() });
    if (e.type === 'undone') {
      steps.push({
        ts: e.ts,
        text: !undoReturnsFile(e.mode)
          ? `You pressed Undo, and ${many ? 'they were' : 'it was'} taken out of your library again.`
          : many
            ? 'You pressed Undo, and the files went back with their old names.'
            : 'You pressed Undo, and the file went back with its old name.',
      });
    }
  } else if (e.type === 'problem') {
    steps.push({ ts: e.ts, text: sentence(e.detail ?? 'Something went wrong with this file') });
  } else {
    steps.push({
      ts: e.ts,
      text: isSample(e)
        ? 'This is a short preview that came with the download, not the full file. Schema left it where it is.'
        : isBonus(e)
          ? `This is an extra${e.detail?.includes(' of ') ? ` that belongs to ${e.detail.split(' of ').slice(1).join(' of ')}` : ''}, not the main file. Schema left it where it is.`
          : 'It was skipped, so Schema left it where it is.',
    });
  }
  return steps;
}

/** The hint next to "Add it anyway" and "Try again". */
export function fixHint(e: HistoryEntry): string {
  if (e.type === 'undone') return 'Schema renames and moves it to your library once more.';
  if (e.type === 'problem') {
    return e.detail?.startsWith('The file was moved or deleted')
      ? 'Put the file back in your downloads folder first.'
      : 'Schema looks at the file again and adds it if it can.';
  }
  if (isSample(e) || isBonus(e)) {
    return `To stop skipping ${isSample(e) ? 'sample' : 'bonus'} clips, change it in Settings, under When to ask you.`;
  }
  return 'Schema adds it to your library, or asks you on Home if it is not sure.';
}

/* ------------------------------------------------------------------ before and after */

/** The folder all of these files are in (with its trailing separator), or the file itself when there is one. */
export function commonPath(paths: readonly string[]): string {
  if (paths.length === 0) return '';
  if (new Set(paths).size === 1) return paths[0];
  const sep = paths[0].includes('\\') && !paths[0].includes('/') ? '\\' : '/';
  const parts = paths.map((p) => p.split(sep));
  let n = 0;
  while (parts.every((p) => n < p.length - 1 && p[n] === parts[0][n])) n += 1;
  return n === 0 ? '' : parts[0].slice(0, n).join(sep) + sep;
}
