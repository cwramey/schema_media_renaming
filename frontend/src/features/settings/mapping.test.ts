import { describe, expect, it } from 'vitest';
import {
  addChips,
  clientSnippet,
  moveItem,
  backupFileName,
  checkAbsolutePath,
  checkExtension,
  clearSolvedOptions,
  deletesReplacedNow,
  deleteReplacedOptions,
  detectNaming,
  hasQuality,
  confidenceCards,
  namingLabel,
  WATCH_APPS,
  EDIT_KINDS,
  hostOf,
  normalizeExtension,
  normalizePath,
  presetExpression,
  presetIdFor,
  providerConn,
  selectedKey,
  settleOptions,
  sourceProblem,
} from './mapping';

describe('settle presets', () => {
  it('maps the four presets to seconds', () => {
    const opts = settleOptions(120);
    expect(opts.map((o) => [o.label, o.value])).toEqual([
      ['30 seconds', 30],
      ['1 minute', 60],
      ['2 minutes', 120],
      ['5 minutes', 300],
    ]);
    expect(selectedKey(opts, 120)).toBe('120');
  });

  it('shows a stored non-preset value as an extra custom option', () => {
    const opts = settleOptions(45);
    expect(opts).toHaveLength(5);
    expect(opts[4]).toMatchObject({ key: 'custom', value: 45, label: '45 seconds', custom: true });
    expect(selectedKey(opts, 45)).toBe('custom');
  });
});

describe('how sure it has to be', () => {
  it('offers 95, 85 and 70 percent, and tolerates float noise from the API', () => {
    expect(confidenceCards(0.8500000001)).toMatchObject({ selected: '0.85', options: [{ value: '0.95' }, { value: '0.85' }, { value: '0.7' }] });
  });

  it('keeps showing another stored threshold', () => {
    const { options, selected } = confidenceCards(0.6);
    expect(options).toHaveLength(4);
    expect(options.at(-1)).toMatchObject({ value: selected, label: '60% sure' });
    expect(Number(selected)).toBe(0.6);
  });
});

describe('clear solved mapping', () => {
  it('maps Right away / 1 day / 7 days / Never to 0 / 24 / 168 / null', () => {
    const opts = clearSolvedOptions(24);
    expect(opts.map((o) => [o.label, o.value])).toEqual([
      ['Right away', 0],
      ['After 1 day', 24],
      ['After 7 days', 168],
      ['Never', null],
    ]);
    expect(selectedKey(opts, null)).toBe('never');
    expect(selectedKey(opts, 0)).toBe('0');
  });

  it('treats a missing field (older server) as the 24 h default', () => {
    expect(clearSolvedOptions(undefined)).toHaveLength(4);
  });

  it('shows other values as custom', () => {
    const opts = clearSolvedOptions(48);
    expect(opts.at(-1)).toMatchObject({ key: 'custom', value: 48, label: 'After 2 days' });
    expect(clearSolvedOptions(5).at(-1)?.label).toBe('After 5 hours');
  });
});

describe('delete replaced files mapping', () => {
  const day = 86_400_000;
  const now = Date.parse('2026-12-01T00:00:00Z');
  const trash = { files: 3, bytes: 100, oldest: new Date(now - 40 * day).toISOString() };

  it('is off by default, also on an older server without the setting', () => {
    expect(selectedKey(deleteReplacedOptions(undefined), null)).toBe('never');
    expect(deleteReplacedOptions(undefined)).toHaveLength(4);
    expect(deleteReplacedOptions(1).at(-1)).toMatchObject({ key: 'custom', value: 1, label: 'After 1 day' });
  });

  it('asks first when files would be deleted right away', () => {
    expect(deletesReplacedNow(30, trash, now)).toBe(true);
    expect(deletesReplacedNow(90, trash, now)).toBe(false);
    expect(deletesReplacedNow(null, trash, now)).toBe(false);
    expect(deletesReplacedNow(7, { files: 0, bytes: 0, oldest: null }, now)).toBe(false);
    expect(deletesReplacedNow(7, undefined, now)).toBe(true); // the trash couldn't be read
  });
});

describe('chip normalization', () => {
  it('lowercases extensions and drops leading dots', () => {
    expect(normalizeExtension(' .MKV ')).toBe('mkv');
    expect(normalizeExtension('..srt')).toBe('srt');
  });

  it('adds several chips at once, rejecting empties and duplicates', () => {
    expect(addChips(['mkv'], '.MP4, avi  mkv', normalizeExtension, checkExtension)).toEqual({
      next: ['mkv', 'mp4', 'avi'],
      error: '"mkv" is already in the list.',
    });
    expect(addChips(['mkv'], '   ', normalizeExtension)).toEqual({ next: ['mkv'], error: 'Type something first.' });
    expect(addChips([], 'a b a')).toEqual({ next: ['a', 'b'], error: '"a" is already in the list.' });
  });

  it('validates extensions and paths', () => {
    expect(addChips([], 'm k/v', normalizeExtension, checkExtension, false).error).toMatch(/letters and numbers/);
    expect(addChips([], 'media', normalizePath, checkAbsolutePath, false).error).toMatch(/full path/);
    expect(addChips([], '/media/My Movies/', normalizePath, checkAbsolutePath, false)).toEqual({
      next: ['/media/My Movies'],
      error: null,
    });
    expect(checkAbsolutePath('D:\\Media')).toBeNull();
    expect(normalizePath('/')).toBe('/');
    expect(normalizePath('C:\\')).toBe('C:\\');
  });
});

const withTags = <T extends { expression: string }>(presets: T[]) => presets.map((p) => ({ ...p, expression_with_quality: `${p.expression}+tag` }));

describe('naming preset detection', () => {
  const presets = withTags([
    { id: 'jellyfin-movie', kind: 'movie' as const, expression: '{ny} [tmdbid-{tmdbid}]/{ny}' },
    { id: 'plex-movie', kind: 'movie' as const, expression: '{ny}/{ny}' },
    { id: 'default-movie', kind: 'movie' as const, expression: "{ny}/{ny}{' - ' + edition}" },
    { id: 'plex-series', kind: 'series' as const, expression: '{ny}/Season {s}/{ny} - {s00e00}' },
    { id: 'default-anime', kind: 'anime' as const, expression: '{n}/{n} - {s00e00}' },
    { id: 'anime-absolute', kind: 'anime' as const, expression: '{n}/{n} - {absolute}' },
  ]);

  it('maps choices to catalog preset ids', () => {
    expect(presetIdFor('plex-ids', 'series')).toBe('plex-ids-series');
    expect(presetIdFor('default', 'movie')).toBe('default-movie');
    expect(presetIdFor('anime', 'anime')).toBe('default-anime');
    expect(presetIdFor('anime-absolute', 'anime')).toBe('anime-absolute');
    expect(presetIdFor('anime-absolute', 'movie')).toBeNull();
    expect(presetIdFor('custom', 'movie')).toBeNull();
  });

  const film = (expression: string | undefined) => detectNaming({ movie: expression }, presets).movie;
  const anime = (expression: string) => detectNaming({ anime: expression }, presets).anime;

  it('recognises preset expressions, ignoring stray whitespace', () => {
    expect(film('{ny}/{ny}')).toBe('plex');
    expect(film('  {ny} [tmdbid-{tmdbid}]/{ny}\n')).toBe('jellyfin');
    expect(anime('{n}/{n} - {absolute}')).toBe('anime-absolute');
    expect(anime('{n}/{n} - {s00e00}')).toBe('anime');
  });

  it('treats unknown, empty and other-kind expressions as custom', () => {
    expect(film('{n} hand made')).toBe('custom');
    expect(film(undefined)).toBe('custom');
    expect(film('{ny}/Season {s}/{ny} - {s00e00}')).toBe('custom');
  });

  it('tells Kodi films from Schema’s own (the same rule) by what TV and anime use', () => {
    const own = "{ny}/{ny}{' - ' + edition}";
    const all = [
      ...presets,
      ...withTags([
        { id: 'kodi-movie', kind: 'movie' as const, expression: own },
        { id: 'kodi-series', kind: 'series' as const, expression: 'kodi tv' },
        { id: 'default-series', kind: 'series' as const, expression: 'own tv' },
      ]),
    ];
    expect(detectNaming({ movie: own, series: 'own tv', anime: '{n}/{n} - {s00e00}' }, all)).toEqual({ movie: 'default', series: 'default', anime: 'anime' });
    expect(detectNaming({ movie: own, series: 'kodi tv' }, all).movie).toBe('kodi');
    expect(detectNaming({ movie: own }, all).movie).toBe('default');
  });

  it('knows a preset with resolution and codecs, and that it has them', () => {
    expect(film('{ny}/{ny}+tag')).toBe('plex');
    expect(hasQuality(' {ny}/{ny}+tag\n', 'movie', presets)).toBe(true);
    expect(hasQuality('{ny}/{ny}', 'movie', presets)).toBe(false);
    expect(hasQuality('{ny}/{ny}+tag', 'series', presets)).toBe(false);
    expect(hasQuality('{n} hand made [{vf} {vc}]', 'movie', presets)).toBe(false);
    expect(hasQuality(undefined, 'movie', presets)).toBe(false);
    expect([true, false].map((q) => presetExpression(presets[1], q))).toEqual(['{ny}/{ny}+tag', '{ny}/{ny}']);
  });
});

describe('naming choices', () => {
  it('can set every watch app for films, TV and anime in one go', () => {
    for (const app of WATCH_APPS) for (const k of EDIT_KINDS) expect(presetIdFor(app.value, k)).toBe(`${app.value}-${k}`);
  });

  it('names a choice', () => {
    expect(namingLabel('movie', 'plex-ids')).toBe('Plex, with ID numbers');
    expect(namingLabel('anime', 'custom')).toBe('My own naming rule');
  });
});

describe('provider connection status', () => {
  const base = { requires_key: true, configured: false, healthy: null };

  it('shows a missing optional source as grey, and missing TMDb as something to do', () => {
    for (const name of ['tvdb', 'anidb', 'trakt']) {
      expect(providerConn({ ...base, name }, false)).toEqual({ tone: 'neutral', status: 'Not set up. You can do without it.', needsSetup: true });
    }
    expect(providerConn({ ...base, name: 'tmdb' }, false)).toMatchObject({ tone: 'warning', needsSetup: true });
  });

  it('is green when connected, red only when a configured provider fails', () => {
    expect(providerConn({ ...base, name: 'tmdb', configured: true, healthy: true }, false)).toMatchObject({
      tone: 'success',
      status: 'Connected',
    });
    expect(providerConn({ ...base, name: 'tmdb', configured: true, healthy: false }, false).tone).toBe('danger');
    expect(providerConn({ ...base, name: 'tvmaze', requires_key: false, configured: true }, false)).toMatchObject({
      tone: 'success',
      status: 'On',
    });
    expect(providerConn({ ...base, name: 'tvmaze', requires_key: false, configured: true }, true).status).toBe('Turned off');
  });
});

describe('misc helpers', () => {
  it('shows host:port of a server URL', () => {
    expect(hostOf('http://192.168.1.20:8096/')).toBe('192.168.1.20:8096');
    expect(hostOf('not a url')).toBe('not a url');
  });

  it('names backups by date', () => {
    expect(backupFileName(new Date(2026, 9, 3))).toBe('schema-settings-20261003.json');
  });

  it('reorders lists', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moveItem(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
    expect(moveItem(['a', 'b'], 0, 5)).toEqual(['a', 'b']);
  });

  it('builds download-client hooks with the real origin and key', () => {
    const q = clientSnippet('qbittorrent', 'http://nas:8420', 'KEY');
    expect(q.code).toContain('"http://nas:8420/api/webhooks/qbittorrent"');
    expect(q.keyFile).toMatchObject({ path: '/config/schema-api-key', content: 'X-Api-Key: KEY' });
    expect(clientSnippet('sabnzbd', 'http://nas:8420', 'KEY').code).toBe('SCHEMA_URL=http://nas:8420\nSCHEMA_API_KEY=KEY');
  });

  it('keeps the key out of command lines', () => {
    for (const client of ['qbittorrent', 'generic'] as const) {
      const s = clientSnippet(client, 'http://nas:8420', 'SECRET-KEY');
      expect(s.code).not.toContain('SECRET-KEY');
      expect(s.code).not.toContain('apikey');
      expect(s.code).toContain(`-H @${s.keyFile?.path}`);
      expect(s.keyFile?.content).toBe('X-Api-Key: SECRET-KEY');
    }
    expect(clientSnippet('sabnzbd', 'http://nas:8420', 'K').keyFile).toBeUndefined();
  });
});

describe('what a failing title source needs', () => {
  it('says what to do about it, not what the website answered', () => {
    expect(sourceProblem('TMDb', 'tmdb: GET /3/configuration: HTTP 401 (credentials rejected)')).toMatch(/did not accept your key/);
    expect(sourceProblem('TMDb', 'tmdb: GET /3/search: HTTP 429 (rate limited)')).toMatch(/slow down/);
    expect(sourceProblem('AniDB', 'Banned for 30 min (too many requests)')).toMatch(/slow down/);
    expect(sourceProblem('TVmaze', 'tvmaze: GET /shows timed out')).toMatch(/could not reach TVmaze/);
    expect(sourceProblem('TVmaze', null)).toMatch(/could not reach TVmaze/);
  });
});
