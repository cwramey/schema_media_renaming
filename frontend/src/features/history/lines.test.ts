import { describe, expect, it } from 'vitest';
import type { HistoryEntry } from '@/api/types';
import { commonPath, fixHint, historyLines, storyOf } from './lines';

const entry = (n: number, over: Partial<HistoryEntry> = {}): HistoryEntry =>
  ({
    key: `op:${n}`,
    type: 'moved',
    kind: 'movie',
    title: `Film ${n}`,
    show: null,
    season: null,
    episode: null,
    detail: null,
    source: `/media/downloads/film.${n}.mkv`,
    destination: `/media/movies/Film ${n}/Film ${n}.mkv`,
    ts: `2026-12-01T10:0${n}:00Z`,
    started_at: `2026-12-01T09:0${n}:00Z`,
    moved_at: `2026-12-01T10:0${n}:00Z`,
    bytes: 1024,
    confidence: 0.9,
    mode: 'move',
    replaced: false,
    ...over,
  }) as HistoryEntry;
const ep = (n: number, over: Partial<HistoryEntry> = {}) => entry(n, { kind: 'series', show: 'Show', season: 1, episode: n, title: 'Show', ...over });
const only = (e: HistoryEntry) => historyLines([e])[0];

describe('historyLines', () => {
  it('folds the episodes of a season into one line, films stay apart', () => {
    const lines = historyLines([ep(3), entry(4), ep(2), ep(1, { season: 2 })]);
    expect(lines.map((l) => [l.title, l.sub])).toEqual([
      ['Show, season 1 was added to TV', '2 episodes, 2.0 KB'],
      ['Film 4 was added to Movies', '1 film, 1.0 KB'],
      ['Show, season 2, episode 1 was added to TV', '1 episode, 1.0 KB'],
    ]);
  });

  it('does not count a newer copy of an episode as another episode', () => {
    const lines = historyLines([ep(3, { key: 'op:9' }), ep(3), ep(2)]);
    expect(lines.map((l) => l.sub)).toEqual(['2 episodes, 2.0 KB', '1 episode, 1.0 KB']);
  });

  it('keeps an episode that could not be put back on its own line', () => {
    const lines = historyLines([ep(2), ep(1, { detail: 'Undo failed: the file is gone' })]);
    expect(lines).toHaveLength(2);
    expect(lines[1].sub).toMatch(/could not be put back/);
    expect(storyOf(lines[1]).at(-1)?.text).toBe('You pressed Undo, but it did not work. The file is gone.');
  });

  it('words the other endings', () => {
    expect(only(entry(1, { type: 'undone' })).title).toBe('Film 1 was put back');
    expect(only(entry(1, { type: 'undone', mode: 'copy' })).title).toBe('Film 1 was taken out of your library');
    expect(only(entry(1, { type: 'problem', detail: 'No space left' }))).toMatchObject({ title: 'Film 1 could not be added', sub: 'No space left' });
    expect(only(entry(1, { type: 'skipped' }))).toMatchObject({ title: 'Film 1 was left alone', sub: 'film.1.mkv' });
    expect(only(entry(1, { type: 'skipped', detail: 'Sample clip' })).title).toBe('A sample clip was left alone');
  });
});

describe('storyOf', () => {
  it('tells what happened, oldest first', () => {
    expect(storyOf(only(entry(1, { replaced: true }))).map((s) => s.text)).toEqual([
      'Schema started on the file.',
      'It recognized it as Film 1, 90% sure.',
      'It was renamed and moved to Movies.',
      'The new file took the place of the copy you had.',
    ]);
  });

  it('uses the least sure match for a whole season', () => {
    const [line] = historyLines([ep(2, { confidence: 0.99 }), ep(1, { confidence: 0.88 })]);
    expect(storyOf(line)[1].text).toBe('It recognized them as Show, season 1, 88% sure.');
    expect(storyOf(line)[2].text).toBe('The 2 files were renamed and moved to TV.');
  });

  it('says a copy was copied', () => {
    expect(storyOf(only(entry(1, { mode: 'copy' }))).at(-1)?.text).toBe('It was copied under its new name to Movies.');
  });
});

describe('hints and paths', () => {
  it('says what a button will do', () => {
    expect(fixHint(entry(1, { type: 'skipped', detail: 'Sample clip' }))).toMatch(/When to ask you/);
    expect(fixHint(entry(1, { type: 'problem', detail: 'The file was moved or deleted' }))).toMatch(/Put the file back/);
  });

  it('finds the folder all files are in', () => {
    expect(commonPath(['/tv/Show/Season 01/a.mkv', '/tv/Show/Season 01/b.mkv'])).toBe('/tv/Show/Season 01/');
    expect(commonPath(['D:\\TV\\a.mkv', 'D:\\TV\\x\\b.mkv'])).toBe('D:\\TV\\');
    expect(commonPath(['/a/b.mkv'])).toBe('/a/b.mkv');
    expect(commonPath(['/a/b.mkv', 'c.mkv'])).toBe('');
  });
});
