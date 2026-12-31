import { describe, expect, it } from 'vitest';
import type { RankedRelease, ReleaseRanking } from '@/api/types';
import { isLink, lengthWords, picks, sizeWords } from './grades';

const ranking = (over: Partial<ReleaseRanking>): ReleaseRanking => ({
  title: 'Film',
  year: 2020,
  episodic: false,
  runtime_minutes: 100,
  runtime_from: 'found',
  releases: [0, 1].map((id) => ({ id, name: `r${id}` }) as RankedRelease),
  quality: { order: [0, 1], pick: 0, fits: true },
  quality_plus: { order: [1, 0], pick: 1, fits: true },
  ...over,
});

describe('picks', () => {
  it('gives Quality as the top choice, then Quality+', () => {
    expect(picks(ranking({})).map((p) => [p.title, p.top, p.release.id])).toEqual([
      ['Quality', true, 0],
      ['Quality+', false, 1],
    ]);
  });

  it('gives one answer when both come down to the same release', () => {
    const same = ranking({ quality_plus: { order: [0, 1], pick: 0, fits: false } });
    expect(picks(same).map((p) => [p.use, p.release.id, p.fits])).toEqual([['quality', 0, true]]);
    expect(picks(same)[0].aside).toContain('nothing for Quality+');
    const large = ranking({ quality: { order: [1, 0], pick: 1, fits: false } });
    expect(picks(large).map((p) => [p.use, p.release.id, p.fits])).toEqual([['quality_plus', 1, true]]);
    expect(picks(large)[0].top).toBe(true);
  });

  it('gives one answer for episodes, and none when everything has a problem', () => {
    expect(picks(ranking({ episodic: true }))).toHaveLength(1);
    const none = { order: [0, 1], pick: null, fits: false };
    expect(picks(ranking({ quality: none, quality_plus: none }))).toEqual([]);
  });
});

it('knows a link from a list', () => {
  expect(isLink(' https://example.org/film-m1/ ')).toBe(true);
  expect(isLink('www.example.org/film')).toBe(true);
  expect(isLink('Film.2020.1080p.WEB-A')).toBe(false);
  expect(isLink('https://example.org/film\nFilm.2020.1080p.WEB-A 2 GB')).toBe(false);
});

it('writes lengths and sizes', () => {
  expect([112, 60, 45].map(lengthWords)).toEqual(['1 h 52 min', '1 h', '45 min']);
  expect([18.27, 2, null].map(sizeWords)).toEqual(['18.27 GB', '2 GB', 'Size unknown']);
});
