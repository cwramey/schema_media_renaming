import { describe, expect, it } from 'vitest';
import type { HomeOption, NeedsYouCard } from '@/api/types';
import { optionTexts, questionFor } from './questions';

const card = (over: Partial<NeedsYouCard> = {}): NeedsYouCard =>
  ({
    kind: 'item',
    id: 1,
    title: 'Dune.Part.Two.2024.mkv',
    reason: 'Only 62% sure',
    reason_code: 'low_confidence',
    media: 'movie',
    confidence: 0.62,
    candidate_title: 'Dune: Part Two (2024)',
    season: null,
    episode: null,
    count: null,
    options: [{ id: 'a', title: 'Dune: Part Two', year: 2024, kind: 'movie', season: null, episode: null }],
    primary: { label: 'Use Dune: Part Two (2024)', action: 'approve' },
    can_add: true,
    can_replace: false,
    ...over,
  }) as NeedsYouCard;

const labels = (c: NeedsYouCard) => questionFor(c, 0.85).answers.map((a) => a.label);

describe('questionFor', () => {
  it('asks which film it is, and says why it asks', () => {
    const q = questionFor(card(), 0.85);
    expect(q).toMatchObject({ type: 'match', title: 'Which film is this?', canSearch: true, file: 'Dune.Part.Two.2024.mkv' });
    expect(q.why).toBe('Only 62% sure. Schema only goes ahead by itself from 85%.');
    expect(labels(card())).toEqual(['Leave this file alone']);
  });

  it('asks for a yes when it is sure but may not move files by itself', () => {
    const q = questionFor(card({ confidence: 0.97 }), 0.85);
    expect(q.title).toBe('Is this Dune: Part Two (2024)?');
    expect(q.why).toBe('Schema is 97% sure. It asks because you want to see files before they move.');
  });

  it('offers a match without stored suggestions as a button', () => {
    const q = questionFor(card({ options: [] }), 0.85);
    expect(q.answers[0]).toMatchObject({ action: 'approve', done: 'Dune: Part Two (2024) is on its way to your Movies folder.' });
  });

  it('asks which copy to keep when the library has it', () => {
    const c = card({ reason_code: 'conflict', can_replace: true, media: 'series', candidate_title: 'Show (2016)', season: 1, episode: 2 });
    expect(questionFor(c)).toMatchObject({
      type: 'copies',
      title: 'You already have Show (2016), season 1, episode 2. Which copy do you want?',
    });
    expect(questionFor(c).answers.map((a) => a.action)).toEqual(['skip', 'replace', 'keep_both']);
  });

  it('only clears cards that need no answer', () => {
    expect(labels(card({ kind: 'event', title: 'Trash is full' }))).toEqual(['OK, clear this']);
    expect(labels(card({ reason_code: 'source_missing' }))).toEqual(['OK, clear this']);
    expect(labels(card({ primary: { label: 'Dismiss', action: 'dismiss' } }))).toEqual(['OK, clear this']);
    expect(questionFor(card({ kind: 'group', count: 1019, title: 'Files gone' })).title).toBe('1,019 files are gone');
  });

  it('suggests leaving clips and damaged files alone', () => {
    for (const reason_code of ['extra', 'sample', 'crc_mismatch'] as const) {
      expect(labels(card({ reason_code }))).toEqual(['Leave this file alone', 'Add it anyway']);
      expect(labels(card({ reason_code, can_add: false }))).toEqual(['Leave this file alone']);
    }
  });

  it('offers another try when one makes sense', () => {
    expect(labels(card({ reason_code: 'interrupted', primary: { label: 'Try again', action: 'retry' } }))).toEqual([
      'Try again',
      'Leave this file alone',
    ]);
  });
});

describe('optionTexts', () => {
  const option = (id: string, over: Partial<HomeOption> = {}): HomeOption =>
    ({ id, title: 'Show', year: 2016, kind: 'series', season: 1, episode: 2, ...over }) as HomeOption;

  it('says where each one goes, without repeating a title', () => {
    const texts = optionTexts([option('a'), option('b'), option('c', { episode: 3 })]);
    expect(texts.map((t) => t.id)).toEqual(['a', 'c']);
    expect(texts[0]).toMatchObject({ title: 'Show (2016)', says: 'Season 1, episode 2. Best guess. Goes to your TV folder.' });
    expect(texts[1].says).toBe('Season 1, episode 3. Also possible. Goes to your TV folder.');
  });
});
