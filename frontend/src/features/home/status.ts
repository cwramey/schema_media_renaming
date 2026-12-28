/** What Home and the menu say about the server's state, in plain words (pure, unit tested). */
import type { HomeOut, LibraryCard } from '@/api/types';
import { formatBytes, formatNumber } from '@/lib/format';
import { providerLabel } from '@/lib/labels';
import type { SettingsTopic } from '@/lib/routes';
import { LIBRARY_NAME, countFiles, fullTitle, seasonName } from '@/lib/words';

/* ------------------------------------------------------------------ is it working? */

export interface ServiceLine {
  key: string;
  /** `off`: turned off on purpose. `problem`: files are not handled until someone looks at it. */
  state: 'ok' | 'off' | 'problem';
  text: string;
  /** The settings that fix it. */
  topic: SettingsTopic;
}

const PRIMARY_PROVIDER = 'tmdb';
const DEMO_PROVIDER = 'fixtures';

export function serviceLines(status: HomeOut['status']): ServiceLine[] {
  return [...watchLines(status.watch), ...titleLines(status.providers), ...serverLines(status.media_servers)];
}

/** The one-glance answer above the lines. Switched off on purpose is neither a problem nor "working". */
export function serviceTitle(lines: readonly ServiceLine[]): string {
  if (lines.some((l) => l.state === 'problem')) return 'Something needs a look';
  const watching = lines.filter((l) => l.topic === 'folders');
  return watching.length > 0 && watching.every((l) => l.state === 'off') ? 'Schema is paused' : 'Everything is working';
}

function watchLines(watch: HomeOut['status']['watch']): ServiceLine[] {
  const line = (key: string, state: ServiceLine['state'], text: string): ServiceLine => ({ key, state, text, topic: 'folders' });
  if (watch.length === 0) return [line('watch', 'problem', 'No downloads folder chosen yet')];
  const lines: ServiceLine[] = [];
  const working = watch.filter((w) => w.enabled && w.status === 'watching');
  if (working.length > 0) {
    const all = working.length === watch.length;
    const text = watch.length === 1 || (all && working.length === 1) ? 'Watching your downloads' : `Watching ${working.length} folders`;
    lines.push(line('watch', 'ok', working.length === 1 && !all ? `Watching ${working[0].path}` : text));
  }
  for (const w of watch) {
    const key = `watch:${w.id}`;
    if (!w.enabled) lines.push(line(key, 'off', watch.length === 1 ? 'Watching is turned off' : `Not watching ${w.path}`));
    else if (w.status === 'missing') lines.push(line(key, 'problem', `Can’t find ${w.path}`));
    else if (w.status === 'error') lines.push(line(key, 'problem', `Can’t watch ${w.path}`));
    else if (w.status !== 'watching') lines.push(line(key, 'off', `Not watching ${w.path} right now`));
  }
  return lines;
}

/** TMDb is always mentioned; the other sources only when they do its job or are set up and failing. */
function titleLines(providers: HomeOut['status']['providers']): ServiceLine[] {
  const line = (key: string, state: ServiceLine['state'], text: string): ServiceLine => ({
    key: `titles:${key}`,
    state,
    text,
    topic: 'connections',
  });
  const lines: ServiceLine[] = [];
  const main = providers.find((p) => p.name === PRIMARY_PROVIDER);
  const others = providers.filter((p) => p.name !== PRIMARY_PROVIDER);
  // Another source with its own key (or the demo's made-up catalogue) can stand in for TMDb.
  const standIn = others.find((p) => (p.requires_key || p.name === DEMO_PROVIDER) && p.configured && p.enabled && p.healthy !== false);
  if (main?.configured && main.enabled) {
    lines.push(
      main.healthy === false
        ? line(main.name, 'problem', 'Can’t reach TMDb to look up titles')
        : line(main.name, 'ok', 'Finding titles with TMDb'),
    );
  } else if (standIn) {
    const source = standIn.name === DEMO_PROVIDER ? 'the demo catalogue' : providerLabel(standIn.name);
    lines.push(line(standIn.name, 'ok', `Finding titles with ${source}`));
  } else if (main) {
    lines.push(
      main.configured
        ? line(main.name, 'off', 'TMDb is turned off')
        : line(main.name, 'problem', 'TMDb needs a key to look up titles'),
    );
  }
  for (const p of others) {
    if (p.configured && p.enabled && p.healthy === false) lines.push(line(p.name, 'problem', `Can’t reach ${providerLabel(p.name)}`));
  }
  return lines;
}

const serverLines = (servers: HomeOut['status']['media_servers']): ServiceLine[] =>
  servers.map((m) => ({
    key: `server:${m.id}`,
    state: m.enabled ? 'ok' : 'off',
    text: m.enabled ? `Connected to ${m.name}` : `${m.name} isn’t told about new files`,
    topic: 'connections',
  }));

/* ------------------------------------------------------------------ headline */

/** How many answers Home waits for: a card about many missing files is one question, not a thousand. */
export function openQuestions(data: Pick<HomeOut, 'needs_you' | 'needs_you_count'>): number {
  return data.needs_you.reduce((n, c) => (c.count && c.count > 1 ? n - c.count + 1 : n), data.needs_you_count);
}

export function headline(count: number, files = true): string {
  if (count <= 0) return 'Everything is up to date';
  const noun = files ? 'file' : 'thing';
  return count === 1 ? `1 ${noun} needs your answer` : `${formatNumber(count)} ${noun}s need your answer`;
}

/** "1,093 files organized so far, 3.8 TB in total." */
export function totalsSentence(files: number, bytes: number): string {
  if (files === 0) return 'Nothing yet. Files show up here once they reach your library.';
  return `${formatNumber(files)} file${files === 1 ? '' : 's'} organized so far${bytes > 0 ? `, ${formatBytes(bytes)} in total` : ''}.`;
}

/* ------------------------------------------------------------------ library rows */

/** One line under "Added to your library": a film, an episode, or a run of episodes of one season. */
export interface LibraryRow {
  key: string;
  title: string;
  says: string;
  cards: LibraryCard[];
}

const isEpisode = (c: LibraryCard): c is LibraryCard & { show: string; season: number; episode: number } =>
  !!c.show && typeof c.season === 'number' && typeof c.episode === 'number';

/** "Starfall Station (2016), season 1, episode 3" */
export const cardName = (c: LibraryCard): string => (isEpisode(c) ? fullTitle(c.show, c.season, c.episode) : c.title);

/** Folds each run of episodes of one show and season (cards newest first) into one row; at most `max` rows. */
export function libraryRows(cards: LibraryCard[], max = 6): LibraryRow[] {
  const runs: LibraryCard[][] = [];
  for (const card of cards) {
    const run = runs[runs.length - 1];
    const last = run?.[0];
    if (last && isEpisode(card) && isEpisode(last) && last.show === card.show && last.season === card.season) {
      run.push(card);
      continue;
    }
    if (runs.length >= max) break;
    runs.push([card]);
  }
  return runs.map(libraryRow);
}

function libraryRow(cards: LibraryCard[]): LibraryRow {
  const first = cards[0];
  const bytes = cards.reduce((n, c) => n + c.bytes, 0);
  const episodes = isEpisode(first);
  const title = episodes && cards.length > 1 ? `${first.show}, ${seasonName(first.season)}` : cardName(first);
  const says = `${countFiles(first.kind, cards.length, episodes)} added to ${LIBRARY_NAME[first.kind]}${bytes > 0 ? `, ${formatBytes(bytes)}` : ''}`;
  return { key: `op:${first.operation_id}`, title, says, cards };
}
