import { describe, expect, it } from 'vitest';
import type { HomeOut, LibraryCard, ProviderStatus } from '@/api/types';
import { headline, libraryRows, openQuestions, serviceLines, serviceTitle, totalsSentence } from './status';

const provider = (name: string, over: Partial<ProviderStatus> = {}): ProviderStatus => ({
  name,
  label: name,
  kinds: ['movie'],
  requires_key: true,
  configured: true,
  enabled: true,
  healthy: true,
  last_error: null,
  last_checked: null,
  rate_limit: null,
  requests_made: 0,
  cache_hits: 0,
  ...over,
});

const status = (over: Partial<HomeOut['status']> = {}): HomeOut['status'] => ({
  watch: [{ id: 1, path: '/media/downloads', status: 'watching', enabled: true }],
  providers: [provider('tmdb')],
  media_servers: [{ id: 'j', kind: 'jellyfin', name: 'Jellyfin', url: 'http://jf', enabled: true }],
  ...over,
});

describe('serviceLines', () => {
  const says = (over: Partial<HomeOut['status']> = {}) => serviceLines(status(over)).map((l) => [l.state, l.text]);

  it('says what works, in three lines', () => {
    expect(says()).toEqual([
      ['ok', 'Watching your downloads'],
      ['ok', 'Finding titles with TMDb'],
      ['ok', 'Connected to Jellyfin'],
    ]);
  });

  it('sums them up, and does not call a paused Schema working', () => {
    const title = (over: Partial<HomeOut['status']> = {}) => serviceTitle(serviceLines(status(over)));
    const off = { id: 1, path: '/a', status: 'stopped', enabled: false } as const;
    expect(title()).toBe('Everything is working');
    expect(title({ watch: [] })).toBe('Something needs a look');
    expect(title({ watch: [off] })).toBe('Schema is paused');
    expect(title({ watch: [off, { id: 2, path: '/b', status: 'watching', enabled: true }] })).toBe('Everything is working');
  });

  it('keeps the other sources quiet unless they are set up and failing', () => {
    expect(
      says({
        watch: [],
        media_servers: [],
        providers: [
          provider('tmdb'),
          provider('tvdb', { configured: false, healthy: null }),
          provider('anidb', { healthy: false }),
          provider('trakt', { enabled: false, healthy: false }),
        ],
      }),
    ).toEqual([
      ['problem', 'No downloads folder chosen yet'],
      ['ok', 'Finding titles with TMDb'],
      ['problem', 'Can’t reach AniDB'],
    ]);
  });

  it('explains folder problems, and links to the folders', () => {
    const lines = serviceLines(
      status({
        watch: [
          { id: 1, path: '/a', status: 'missing', enabled: true },
          { id: 2, path: '/b', status: 'error', enabled: true },
          { id: 3, path: '/c', status: 'watching', enabled: false },
          { id: 4, path: '/d', status: 'watching', enabled: true },
        ],
        providers: [],
        media_servers: [],
      }),
    );
    expect(lines.map((l) => [l.state, l.text])).toEqual([
      ['ok', 'Watching /d'],
      ['problem', 'Can’t find /a'],
      ['problem', 'Can’t watch /b'],
      ['off', 'Not watching /c'],
    ]);
    expect(new Set(lines.map((l) => l.topic))).toEqual(new Set(['folders']));
  });

  it('reports TMDb plainly, unless another source stands in', () => {
    const titles = (...providers: ProviderStatus[]) => says({ media_servers: [], providers })[1];
    expect(titles(provider('tmdb', { configured: false }))).toEqual(['problem', 'TMDb needs a key to look up titles']);
    expect(titles(provider('tmdb', { healthy: false }))).toEqual(['problem', 'Can’t reach TMDb to look up titles']);
    expect(titles(provider('tmdb', { enabled: false }))).toEqual(['off', 'TMDb is turned off']);
    expect(titles(provider('tmdb', { configured: false }), provider('tvdb'))).toEqual(['ok', 'Finding titles with TheTVDB']);
  });

  it('says when a media app is not told', () => {
    const off = { ...status().media_servers[0], enabled: false };
    expect(says({ media_servers: [off] })[2]).toEqual(['off', 'Jellyfin isn’t told about new files']);
  });
});

describe('headline', () => {
  it('counts what waits for an answer', () => {
    expect(headline(0)).toBe('Everything is up to date');
    expect(headline(1)).toBe('1 file needs your answer');
    expect(headline(3)).toBe('3 files need your answer');
    expect(headline(2, false)).toBe('2 things need your answer');
  });

  it('counts a card about many files as one question', () => {
    const cards = [{ count: null }, { count: 1019 }, { count: null }] as HomeOut['needs_you'];
    expect(openQuestions({ needs_you: cards, needs_you_count: 1022 })).toBe(4); // one more than the cards shown
    expect(openQuestions({ needs_you: [], needs_you_count: 0 })).toBe(0);
  });

  it('sums up the library', () => {
    expect(totalsSentence(156, 2.7 * 1024 ** 4)).toBe('156 files organized so far, 2.7 TB in total.');
    expect(totalsSentence(1, 0)).toBe('1 file organized so far.');
    expect(totalsSentence(0, 0)).toMatch(/^Nothing yet/);
  });
});

const lib = (id: number, over: Partial<LibraryCard> = {}): LibraryCard => ({
  operation_id: id,
  title: `Film ${id}`,
  kind: 'movie',
  destination: `/media/movies/Film ${id}.mkv`,
  ts: '2026-11-20T10:00:00Z',
  bytes: 1,
  can_undo: true,
  ...over,
});
const ep = (id: number, show: string, season: number, episode: number) =>
  lib(id, { kind: 'series', show, season, episode, title: `${show} S${season}E${episode}` });

describe('libraryRows', () => {
  const ids = (cards: LibraryCard[], max?: number) => libraryRows(cards, max).map((r) => r.cards.map((c) => c.operation_id));

  it('folds a run of episodes of one show and season into one row', () => {
    const cards = [lib(1), ep(2, 'Show (2013)', 4, 12), ep(3, 'Show (2013)', 4, 11), lib(5)];
    expect(ids(cards)).toEqual([[1], [2, 3], [5]]);
    expect(libraryRows(cards).map((r) => [r.title, r.says])).toEqual([
      ['Film 1', '1 film added to Movies, 1 B'],
      ['Show (2013), season 4', '2 episodes added to TV, 2 B'],
      ['Film 5', '1 film added to Movies, 1 B'],
    ]);
  });

  it('keeps a lone episode, other seasons and interrupted runs apart', () => {
    const cards = [ep(1, 'A', 1, 1), ep(2, 'A', 2, 1), lib(3), ep(4, 'A', 2, 2)];
    expect(ids(cards)).toEqual([[1], [2], [3], [4]]);
    expect(libraryRows(cards)[0].title).toBe('A, season 1, episode 1');
  });

  it('stops at the row limit but still finishes the last run', () => {
    expect(ids([lib(1), ep(2, 'A', 1, 2), ep(3, 'A', 1, 1), lib(4)], 2)).toEqual([[1], [2, 3]]);
  });
});
