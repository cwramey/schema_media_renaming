/** Turns a "needs you" card into a question a person can answer (pure, unit tested). */
import type { HomeAction, HomeOption, MediaKind, NeedsYouCard } from '@/api/types';
import { formatNumber, sentence } from '@/lib/format';
import { fullTitle, libraryFolder, seasonName } from '@/lib/words';

export interface Answer {
  label: string;
  action: HomeAction;
  candidateId?: string;
  /** What Home says once it is answered; null when the card just goes away. */
  done: string | null;
}

export interface Question {
  /** `match`: pick from suggestions. `copies`: the library already has it. `simple`: a few buttons. */
  type: 'match' | 'copies' | 'simple';
  title: string;
  why: string;
  /** The file it is about (the card's own title is the message for events and groups). */
  file: string | null;
  /** The first one is the suggested answer. */
  answers: Answer[];
  /** "Search for another title" makes sense. */
  canSearch: boolean;
}

export interface OptionText {
  id: string;
  title: string;
  says: string;
  done: string;
}

const NOUN: Record<MediaKind, string> = { movie: 'film', series: 'show', anime: 'anime', unknown: 'title' };

const titleOf = (o: Pick<HomeOption, 'title' | 'year'>) => (o.year ? `${o.title} (${o.year})` : o.title);

const LEAVE: Answer = {
  label: 'Leave this file alone',
  action: 'skip',
  done: 'Schema will leave this file where it is and not ask again.',
};
const CLEAR: Answer = { label: 'OK, clear this', action: 'dismiss', done: null };

/** The file the card is about, named as well as Schema can. */
export function cardTitle(card: NeedsYouCard): string {
  return card.candidate_title ? fullTitle(card.candidate_title, card.season, card.episode) : 'this file';
}

function add(card: NeedsYouCard, label: string): Answer {
  const what = card.candidate_title ? cardTitle(card) : 'The file';
  return { label, action: 'approve', done: `${what} is on its way to ${libraryFolder(card.media)}.` };
}

/** `minConfidence` (0..1) is the "How sure does it have to be?" setting, once it is loaded. */
export function questionFor(card: NeedsYouCard, minConfidence?: number): Question {
  const simple = (title: string, answers: Answer[], why = sentence(card.reason)): Question => ({
    type: 'simple',
    title,
    why,
    file: card.kind === 'item' ? card.title : null,
    answers,
    canSearch: false,
  });

  if (card.kind === 'group') {
    const n = card.count ?? 0;
    return simple(`${formatNumber(n)} files are gone`, [{ ...CLEAR, label: 'OK, clear these' }], `${sentence(card.title)} ${sentence(card.reason)}`);
  }
  if (card.kind === 'event') return simple(card.title, [CLEAR]);
  if (card.primary?.action === 'dismiss' && card.reason_code !== 'source_missing') {
    return simple('This one is already solved', [CLEAR], 'Schema has handled this file since, so there is nothing left to do.');
  }

  const addAnyway = card.can_add && !card.can_replace ? [add(card, 'Add it anyway')] : [];
  const again: Answer[] =
    card.primary?.action === 'retry' ? [{ label: 'Try again', action: 'retry', done: 'Schema is trying this file again.' }] : [];

  switch (card.reason_code) {
    case 'source_missing':
      return simple('This file is gone', [CLEAR]);
    case 'extra':
      return simple('Is this just a bonus clip?', [LEAVE, ...addAnyway]);
    case 'sample':
      return simple('Is this just a sample clip?', [LEAVE, ...addAnyway]);
    case 'crc_mismatch':
      return simple(
        'This download may be damaged. Use it anyway?',
        [LEAVE, ...addAnyway],
        'The file name carries a check code, and it doesn’t match the file. That usually means the download went wrong.',
      );
    case 'conflict':
      if (card.can_replace) return copies(card);
      return { ...simple('Two files would get the same name', [...again, LEAVE]), canSearch: true };
    case 'interrupted':
      return simple('Schema was stopped while moving this file', [...again, LEAVE]);
    case 'low_confidence':
    case 'no_match':
    case 'episode_mismatch':
      return match(card, minConfidence);
    default:
      return { ...simple('This file could not be added', [...again, LEAVE]), canSearch: true };
  }
}

function copies(card: NeedsYouCard): Question {
  const name = cardTitle(card);
  return {
    type: 'copies',
    title: `You already have ${name}. Which copy do you want?`,
    why: '',
    file: card.title,
    answers: [
      { label: 'Keep this one', action: 'skip', done: `Your copy of ${name} stays. The new file is left where it is.` },
      { label: 'Use the new one', action: 'replace', done: `The new copy of ${name} is replacing your old one.` },
      { label: 'Keep both', action: 'keep_both', done: `Both copies of ${name} will be in your library.` },
    ],
    canSearch: true,
  };
}

function match(card: NeedsYouCard, minConfidence: number | undefined): Question {
  const sure = card.confidence ?? 0;
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const certain = card.reason_code === 'low_confidence' && card.can_add && minConfidence !== undefined && sure >= minConfidence;
  const plain = card.primary?.label === `Use ${card.candidate_title}`;

  let why = sentence(card.reason);
  if (card.reason_code === 'no_match') why = 'Schema couldn’t find a title that fits this file name.';
  else if (certain && plain) why = `Schema is ${pct(sure)} sure. It asks because you want to see files before they move.`;
  else if (card.reason_code === 'low_confidence' && minConfidence !== undefined && sure < minConfidence) {
    why = `${why} Schema only goes ahead by itself from ${pct(minConfidence)}.`;
  }

  const answers = [LEAVE];
  // Anything the suggestions don't cover ("Use the date"), or a match without stored suggestions.
  if (card.primary?.action === 'approve' && (!plain || card.options.length === 0)) answers.unshift(add(card, card.primary.label));
  return {
    type: 'match',
    title:
      card.reason_code === 'episode_mismatch'
        ? 'Which episode is this?'
        : certain && plain
          ? `Is this ${card.candidate_title}?`
          : card.media === 'unknown'
            ? 'What is this file?'
            : `Which ${NOUN[card.media]} is this?`,
    why,
    file: card.title,
    answers,
    canSearch: true,
  };
}

/** The suggestions of a match question, without the same title twice (two sources often agree). */
export function optionTexts(options: readonly HomeOption[]): OptionText[] {
  const seen = new Set<string>();
  const out: OptionText[] = [];
  for (const o of options) {
    const title = titleOf(o);
    const full = fullTitle(title, o.season, o.episode);
    const key = `${o.kind}|${full.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const part =
      o.episode === null ? '' : `${o.season === null ? '' : `${capital(seasonName(o.season))}, `}episode ${o.episode}. `;
    out.push({
      id: o.id,
      title,
      says: `${capital(part)}${out.length === 0 ? 'Best guess' : 'Also possible'}. Goes to ${libraryFolder(o.kind)}.`,
      done: `${full} is on its way to ${libraryFolder(o.kind)}.`,
    });
  }
  return out;
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
