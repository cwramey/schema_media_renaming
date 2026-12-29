/**
 * Pure mappings between the Settings page's friendly controls and the stored settings values.
 * Kept free of React so they can be unit tested (mapping.test.ts).
 */
import { durationWords } from '@/lib/format';
import type { ConflictPolicy, FormatOut, FormatPreset, MediaKind, RenameMode, TrashInfo } from '@/api/types';

export type EditKind = Exclude<MediaKind, 'unknown'>;
export const EDIT_KINDS: readonly EditKind[] = ['movie', 'series', 'anime'];

/** Plural, user-facing kind names (the Settings copy says "Films / TV / Anime"). */
export const KIND_PLURAL: Record<EditKind, string> = { movie: 'Films', series: 'TV', anime: 'Anime' };

/* ------------------------------------------------------------------ segmented presets */

export interface PresetOption<V> {
  /** Stable key used as the segmented button value. */
  key: string;
  label: string;
  value: V;
  /** True for the extra option that shows a stored value no preset matches. */
  custom?: boolean;
}

/** Add a "custom" option when the stored value matches none of the presets, so the UI never lies. */
function withCustom<V>(
  presets: PresetOption<V>[],
  value: V,
  same: (a: V, b: V) => boolean,
  customLabel: (v: V) => string,
): PresetOption<V>[] {
  if (presets.some((p) => same(p.value, value))) return presets;
  return [...presets, { key: 'custom', label: customLabel(value), value, custom: true }];
}

export function selectedKey<V>(options: PresetOption<V>[], value: V, same: (a: V, b: V) => boolean = Object.is): string {
  return options.find((o) => same(o.value, value))?.key ?? 'custom';
}

/* settle_seconds */

export const SETTLE_PRESETS: PresetOption<number>[] = [30, 60, 120, 300].map((value) => ({
  key: String(value),
  label: durationWords(value * 1000),
  value,
}));

export const settleOptions = (seconds: number) => withCustom(SETTLE_PRESETS, seconds, Object.is, (v) => durationWords(v * 1000));

/* min_confidence */

export interface CardOption<V> {
  value: V;
  label: string;
  description: string;
  /** Short recommendation next to the name. */
  tag?: string;
}

const CONFIDENCE_CARDS: CardOption<number>[] = [
  { value: 0.95, label: 'Very sure (95%)', description: 'Fewest mistakes, but it asks you more often.' },
  { value: 0.85, label: 'Fairly sure (85%)', description: 'A good balance.', tag: 'Good for most people' },
  { value: 0.7, label: 'Reasonably sure (70%)', description: 'Asks less often, with more wrong guesses to undo.' },
];

/** The choices, plus the stored value when it is none of them. The value itself is the key. */
export function confidenceCards(value: number): { options: CardOption<string>[]; selected: string } {
  const same = (c: CardOption<number>) => Math.abs(c.value - value) < 0.005; // 0.8500000001 is still 85%
  const known = CONFIDENCE_CARDS.find(same);
  const cards = known
    ? CONFIDENCE_CARDS
    : [...CONFIDENCE_CARDS, { value, label: `${Math.round(value * 100)}% sure`, description: 'Your current setting.' }];
  return { options: cards.map((c) => ({ ...c, value: String(c.value) })), selected: String(known?.value ?? value) };
}

/* clear_solved_after_hours */

export const CLEAR_SOLVED_PRESETS: PresetOption<number | null>[] = [
  { key: '0', label: 'Right away', value: 0 },
  { key: '24', label: 'After 1 day', value: 24 },
  { key: '168', label: 'After 7 days', value: 168 },
  { key: 'never', label: 'Never', value: null },
];

/** The backend default is 24 h; an older server without the field behaves like that. */
export const CLEAR_SOLVED_DEFAULT = 24;

export function formatHours(h: number): string {
  if (h % 24 === 0 && h >= 24) return `After ${h / 24} day${h === 24 ? '' : 's'}`;
  return `After ${h} hour${h === 1 ? '' : 's'}`;
}

export const clearSolvedOptions = (hours: number | null | undefined) =>
  withCustom(
    CLEAR_SOLVED_PRESETS,
    hours === undefined ? CLEAR_SOLVED_DEFAULT : hours,
    (a, b) => a === b,
    (v) => (v === null ? 'Never' : formatHours(v)),
  );

/* delete_replaced_after_days */

export const DELETE_REPLACED_PRESETS: PresetOption<number | null>[] = [
  { key: 'never', label: 'Never', value: null },
  { key: '7', label: 'After 7 days', value: 7 },
  { key: '30', label: 'After 30 days', value: 30 },
  { key: '90', label: 'After 90 days', value: 90 },
];

export const deleteReplacedOptions = (days: number | null | undefined) =>
  withCustom(
    DELETE_REPLACED_PRESETS,
    days ?? null,
    (a, b) => a === b,
    (v) => formatHours((v ?? 0) * 24),
  );

/** Whether choosing `days` deletes something that is in the trash already (also when that isn't known). */
export function deletesReplacedNow(days: number | null, trash: TrashInfo | undefined, now = Date.now()): boolean {
  if (days === null) return false;
  if (!trash) return true;
  return trash.files > 0 && (trash.oldest === null || now - Date.parse(trash.oldest) >= days * 86_400_000);
}

/* ------------------------------------------------------------------ radio cards */

export const MODE_CARDS: CardOption<RenameMode>[] = [
  { value: 'move', label: 'Move it', description: 'It leaves downloads and goes into your library. Uses no extra space.', tag: 'Good for most people' },
  { value: 'copy', label: 'Copy it', description: 'The original stays in downloads. Uses twice the space.' },
  { value: 'hardlink', label: 'Show it in both places (hardlink)', description: 'Takes up space only once. Best if you keep sharing torrents.' },
  { value: 'keeplink', label: 'Move it and leave a link behind', description: 'Your torrent app can keep sharing it through the link.' },
  { value: 'symlink', label: 'Leave it, and put a link in the library (symlink)', description: 'The file itself stays in downloads.' },
  { value: 'test', label: 'Only pretend (test run)', description: 'Shows what would happen and changes nothing. Good for trying out settings.' },
];

export const CONFLICT_CARDS: CardOption<ConflictPolicy>[] = [
  { value: 'skip', label: 'Ask me', description: 'Both files stay where they are until you choose on Home.', tag: 'Safest' },
  { value: 'upgrade', label: 'Keep the better one', description: 'Replaces your copy only if the new one has better picture quality.' },
  { value: 'overwrite', label: 'Always use the new one', description: 'The old one goes to the trash.' },
  { value: 'index', label: 'Keep both', description: 'The new file gets a number in its name.' },
  { value: 'fail', label: 'Stop and report a problem', description: 'The file is marked as a problem in History.' },
];

export const AUTO_CARDS: CardOption<'go' | 'ask'>[] = [
  { value: 'go', label: 'Rename and move it by itself', description: 'You only hear about files it isn’t sure of.', tag: 'Good for most people' },
  { value: 'ask', label: 'Show it to me first', description: 'Nothing moves until you say yes on Home.' },
];

/* ------------------------------------------------------------------ chips */

/** Extensions are stored lowercase without the leading dot ("MKV", ".mkv" → "mkv"). */
export const normalizeExtension = (raw: string) => raw.trim().replace(/^\.+/, '').toLowerCase();
export const normalizePattern = (raw: string) => raw.trim();
/** Paths: trimmed, trailing separators dropped (but "/" and "C:\" stay intact). */
export const normalizePath = (raw: string) => {
  const t = raw.trim();
  if (/^([A-Za-z]:)?[\\/]+$/.test(t)) return t;
  return t.replace(/[\\/]+$/, '');
};

export const isAbsolutePath = (p: string) => /^(\/|[A-Za-z]:[\\/]|\\\\)/.test(p.trim());

export type ChipCheck = (value: string) => string | null;

export const checkExtension: ChipCheck = (v) =>
  /^[a-z0-9][a-z0-9._!-]*$/.test(v) ? null : 'Use letters and numbers only, like "mkv".';
export const checkAbsolutePath: ChipCheck = (v) => (isAbsolutePath(v) ? null : 'Use a full path, like /media.');

export interface ChipAddResult {
  next: string[];
  /** Why nothing (or not everything) was added. */
  error: string | null;
}

/**
 * Add one or more chips typed into the inline input. Commas, spaces and newlines separate several
 * (except for paths, which may contain spaces: pass `split: false`). Empty and duplicate entries
 * are rejected with a reason.
 */
export function addChips(
  list: readonly string[],
  raw: string,
  normalize: (s: string) => string = normalizePattern,
  check?: ChipCheck,
  split = true,
): ChipAddResult {
  const parts = (split ? raw.split(/[\s,]+/) : [raw]).map(normalize).filter((p) => p.length > 0);
  if (parts.length === 0) return { next: [...list], error: 'Type something first.' };
  const next = [...list];
  let error: string | null = null;
  for (const p of parts) {
    const problem = check?.(p) ?? null;
    if (problem) {
      error = problem;
      continue;
    }
    if (next.includes(p)) {
      error = `"${p}" is already in the list.`;
      continue;
    }
    next.push(p);
  }
  return { next, error };
}

/* ------------------------------------------------------------------ naming presets */

export type NamingChoice =
  | 'jellyfin'
  | 'plex'
  | 'plex-ids'
  | 'emby'
  | 'kodi'
  | 'default'
  | 'anime'
  | 'anime-absolute'
  | 'custom';

export interface NamingOption {
  value: NamingChoice;
  label: string;
}

/** The apps "I watch with" offers; each has a preset for every kind. */
export const WATCH_APPS = [
  { value: 'jellyfin', label: 'Jellyfin' },
  { value: 'plex', label: 'Plex' },
  { value: 'emby', label: 'Emby' },
  { value: 'kodi', label: 'Kodi' },
] as const satisfies readonly NamingOption[];
export type WatchApp = (typeof WATCH_APPS)[number]['value'];

const APPS: NamingOption[] = [
  WATCH_APPS[0],
  WATCH_APPS[1],
  { value: 'plex-ids', label: 'Plex, with ID numbers' },
  WATCH_APPS[2],
  WATCH_APPS[3],
];
const OWN_STYLE = 'Schema’s own style';
const OWN_RULE: NamingOption = { value: 'custom', label: 'My own naming rule' };

/** Select options per kind. Schema's own anime layout is the catalog's "default-anime" preset. */
export const NAMING_OPTIONS: Record<EditKind, NamingOption[]> = {
  movie: [...APPS, { value: 'default', label: OWN_STYLE }, OWN_RULE],
  series: [...APPS, { value: 'default', label: OWN_STYLE }, OWN_RULE],
  anime: [
    ...APPS,
    { value: 'anime', label: OWN_STYLE },
    { value: 'anime-absolute', label: `${OWN_STYLE}, counting episodes 1 to 500` },
    OWN_RULE,
  ],
};

export const namingLabel = (kind: EditKind, choice: NamingChoice) =>
  NAMING_OPTIONS[kind].find((o) => o.value === choice)?.label ?? OWN_RULE.label;

/** Catalog preset id behind a choice ("plex-ids" + series → "plex-ids-series"). */
export function presetIdFor(choice: NamingChoice, kind: EditKind): string | null {
  switch (choice) {
    case 'custom':
      return null;
    case 'anime-absolute':
      return kind === 'anime' ? 'anime-absolute' : null;
    case 'anime':
      return kind === 'anime' ? 'default-anime' : null;
    case 'default':
      return `default-${kind}`;
    default:
      return `${choice}-${kind}`;
  }
}

/** Whitespace-insensitive comparison (formats are often pasted with stray spaces/newlines). */
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

type PresetLike = Pick<FormatPreset, 'id' | 'kind' | 'expression' | 'expression_with_quality'>;

/** The naming rule of a preset, with or without resolution and codecs in the file name. */
export const presetExpression = (preset: PresetLike, quality: boolean) => (quality ? preset.expression_with_quality : preset.expression);

/** Whether a kind's rule is a preset that puts resolution and codecs in the file name. */
export function hasQuality(expression: string | null | undefined, kind: EditKind, presets: readonly PresetLike[]): boolean {
  if (!expression) return false;
  const target = squash(expression);
  return presets.some((p) => p.kind === kind && squash(p.expression_with_quality) === target);
}

function matchingChoices(expression: string | null | undefined, kind: EditKind, presets: readonly PresetLike[]): NamingChoice[] {
  if (!expression) return [];
  const target = squash(expression);
  return NAMING_OPTIONS[kind]
    .map((o) => o.value)
    .filter((choice) => {
      const preset = presets.find((p) => p.id === presetIdFor(choice, kind));
      return !!preset && [preset.expression, preset.expression_with_quality].some((e) => squash(e) === target);
    });
}

/**
 * Which naming choice each kind uses; anything unrecognised is "custom". Some presets are the same rule
 * (Kodi's films and Schema's own), so a tie goes to what the other kinds use, then to Schema's own style.
 */
export function detectNaming(
  expressions: Partial<Record<EditKind, string | null>>,
  presets: readonly PresetLike[],
): Record<EditKind, NamingChoice> {
  const ownStyle = (c: NamingChoice) => c === 'default' || c === 'anime';
  const same = (a: NamingChoice, b: NamingChoice) => a === b || (ownStyle(a) && ownStyle(b));
  const found = Object.fromEntries(EDIT_KINDS.map((k) => [k, matchingChoices(expressions[k], k, presets)])) as Record<EditKind, NamingChoice[]>;
  const pick = (k: EditKind): NamingChoice => {
    const others = EDIT_KINDS.filter((o) => o !== k);
    const shared = (n: number) => found[k].find((c) => others.filter((o) => found[o].some((x) => same(x, c))).length === n);
    return shared(2) ?? shared(1) ?? found[k].find(ownStyle) ?? found[k][0] ?? 'custom';
  };
  return { movie: pick('movie'), series: pick('series'), anime: pick('anime') };
}

/** Sample release names for the live naming preview (fictional titles, matching the canvas). */
export const PREVIEW_SAMPLES: Record<EditKind, string> = {
  movie: 'Never.After.Dark.2026.1080p.WEBRip.DUAL.10Bit.DDP5.1.x265-NeoNoir.mkv',
  series: 'Starfall.Station.S01E02.1080p.WEB-DL.AAC2.0.H.264.mkv',
  anime: '[NeoSubs] Moonlit Harbor - 15 (1080p HEVC FLAC) [8F3A21C0].mkv',
};

/* ------------------------------------------------------------------ misc */

/** "http://192.168.1.20:8096/" → "192.168.1.20:8096". */
export function hostOf(url: string): string {
  try {
    return new URL(url).host || url;
  } catch {
    return url.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  }
}

/** schema-settings-20261030.json */
export function backupFileName(d: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `schema-settings-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.json`;
}

/** Rough shape check of a backup file before it is sent to /settings/restore. */
export function looksLikeBackup(data: unknown): data is { schema_backup: number; created_at?: string } {
  return !!data && typeof data === 'object' && 'schema_backup' in data;
}

/* ------------------------------------------------------------------ connection status */

export type ConnTone = 'neutral' | 'success' | 'info' | 'warning' | 'danger';

export interface ProviderLike {
  name: string;
  requires_key: boolean;
  configured: boolean;
  healthy: boolean | null;
}

/** Providers Schema works fine without: never shown as a problem when they aren't set up. */
export const OPTIONAL_PROVIDERS = new Set(['tvdb', 'anidb', 'trakt']);

/** Only a configured provider that actually failed is red; one that isn't set up is grey. */
export function providerConn(p: ProviderLike, off: boolean): { tone: ConnTone; status: string; needsSetup: boolean } {
  if (p.requires_key && !p.configured) {
    return OPTIONAL_PROVIDERS.has(p.name)
      ? { tone: 'neutral', status: 'Not set up. You can do without it.', needsSetup: true }
      : { tone: 'warning', status: 'Not set up yet. It needs a free key.', needsSetup: true };
  }
  if (off) return { tone: 'neutral', status: 'Turned off', needsSetup: false };
  if (p.healthy === false) return { tone: 'danger', status: 'Can’t connect', needsSetup: false };
  if (!p.requires_key) return { tone: 'success', status: 'On', needsSetup: false };
  if (p.healthy === true) return { tone: 'success', status: 'Connected', needsSetup: false };
  return { tone: 'info', status: 'Set up. It is checked the first time it is used.', needsSetup: false };
}

/** What a failing title source needs, from the technical message the server keeps. */
export function sourceProblem(name: string, error: string | null | undefined): string {
  const e = (error ?? '').toLowerCase();
  if (/429|rate limit|banned|too many/.test(e)) return `${name} asked Schema to slow down. It tries again by itself.`;
  if (/http 40[13]|credentials|client/.test(e)) return `${name} did not accept your key. Check it for typing mistakes, or get a new one.`;
  return `Schema could not reach ${name}. It tries again by itself. If it stays like this, check your server’s internet connection.`;
}

/* ------------------------------------------------------------------ lists & languages */

/** Move `from` to `to` (both in range), returning a new array. */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return [...list];
  const next = list.slice();
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x);
  return next;
}

export const LANGUAGES: { code: string; name: string }[] = [
  { code: 'en', name: 'English' },
  { code: 'ja', name: 'Japanese' },
  { code: 'de', name: 'German' },
  { code: 'es', name: 'Spanish' },
  { code: 'fr', name: 'French' },
  { code: 'it', name: 'Italian' },
  { code: 'pt', name: 'Portuguese' },
  { code: 'nl', name: 'Dutch' },
  { code: 'sv', name: 'Swedish' },
  { code: 'da', name: 'Danish' },
  { code: 'no', name: 'Norwegian' },
  { code: 'fi', name: 'Finnish' },
  { code: 'pl', name: 'Polish' },
  { code: 'ru', name: 'Russian' },
  { code: 'ko', name: 'Korean' },
  { code: 'zh', name: 'Chinese' },
];

/** The kind's current default format (user formats win over presets; there is one per kind). */
export function defaultFormat(formats: readonly FormatOut[] | undefined, kind: EditKind): FormatOut | undefined {
  return formats?.find((f) => f.kind === kind && f.is_default);
}

/* ------------------------------------------------------------------ download clients */

export type DownloadClient = 'qbittorrent' | 'sabnzbd' | 'generic';

export const MASKED_KEY = '••••••••';

/** Where the download app keeps the key: a one-line header file curl reads with `-H @file`. */
export const KEY_FILE = '/config/schema-api-key';

export interface ClientSnippet {
  where: string;
  /** The command or settings to paste. Never holds the key when `keyFile` is set. */
  code: string;
  /** A file to create first; its content holds the key, so commands stay free of it. */
  keyFile?: { path: string; content: string; where: string };
}

/** The key as a header line, the format curl's `-H @file` and the hook scripts read. */
export function keyFileContent(key: string): string {
  return `X-Api-Key: ${key}`;
}

/**
 * Copy-ready hook for each download client. The key never goes into a command line (where `ps`,
 * the client's settings file and its execution log would show it): commands read it from
 * `keyFile`, and SABnzbd's script reads it from its environment.
 */
export function clientSnippet(client: DownloadClient, origin: string, key: string): ClientSnippet {
  const keyFile = (where: string) => ({ path: KEY_FILE, content: keyFileContent(key), where });
  switch (client) {
    case 'qbittorrent':
      return {
        where:
          'Paste the command in qBittorrent → Options → Downloads → "Run external program on torrent finished". It reads the key from the key file, so save that first. Failed downloads are ignored.',
        code: `curl -fsS -X POST -H @${KEY_FILE} --data-urlencode "content_path=%F" --data-urlencode "name=%N" --data-urlencode "category=%L" --data-urlencode "hash=%I" --data-urlencode "save_path=%D" "${origin}/api/webhooks/qbittorrent"`,
        keyFile: keyFile(
          `Key file: save this line as ${KEY_FILE} inside qBittorrent’s container (its config folder), readable only by qBittorrent.`,
        ),
      };
    case 'sabnzbd':
      return {
        where:
          'Copy deploy/hooks/sabnzbd/schema_notify.py into SABnzbd’s scripts folder, pick it as the post-processing script for your categories, and give SABnzbd’s container these environment variables. Failed downloads are ignored.',
        code: `SCHEMA_URL=${origin}\nSCHEMA_API_KEY=${key}`,
      };
    case 'generic':
      return {
        where:
          'Any tool that can send a web request when a download finishes (Sonarr/Radarr custom scripts, cron, n8n …) can call this, or use deploy/hooks/generic/schema-notify.sh.',
        code: `curl -fsS -X POST -H @${KEY_FILE} -H "Content-Type: application/json" \\\n  -d '{"path": "/media/downloads/complete/Some.Show.S01E01.mkv", "kind": "series"}' \\\n  "${origin}/api/webhooks/generic"`,
        keyFile: keyFile(`Key file: save this line as ${KEY_FILE}, or any private file (then change the path in the command).`),
      };
  }
}
