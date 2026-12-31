/** Words and small decisions of the Compare page. */
import type { RankedRelease, ReleaseGradeName, ReleaseRanking } from '@/api/types';

export const GRADE_WORD: Record<ReleaseGradeName, string> = {
  best: 'Best',
  good: 'Good',
  okay: 'Okay',
  last: 'Last resort',
  skip: 'Skip',
  unknown: 'Unknown',
};

export const GRADE_TONE: Record<ReleaseGradeName, string> = {
  best: 'text-success',
  good: 'text-accent',
  okay: 'text-ice-100',
  last: 'text-warning',
  skip: 'text-warning',
  unknown: 'text-muted',
};

export type Use = 'quality' | 'quality_plus';

export const sizeWords = (gb: number | null) => (gb === null ? 'Size unknown' : `${Number(gb.toFixed(2))} GB`);

export const sizeGrade = (r: RankedRelease, use: Use) => (use === 'quality' ? r.quality_size : r.quality_plus_size);

/** "1 h 52 min" */
export function lengthWords(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h && `${h} h`, (m || !h) && `${m} min`].filter(Boolean).join(' ');
}

export const USE_NAME: Record<Use, string> = { quality: 'Quality', quality_plus: 'Quality+' };

export interface PickedRelease {
  release: RankedRelease;
  use: Use;
  fits: boolean;
  /** The first card: what to get unless you want more. */
  top: boolean;
  title: string;
  lead: string;
  /** Said when the other use has nothing to offer. */
  aside: string | null;
}

const LEAD: Record<Use, string> = { quality: 'About 7 GB', quality_plus: '4K HDR at 12–20 GB' };

/** The answer: Quality first, then Quality+. A single card when both come down to the same release. */
export function picks(ranking: ReleaseRanking): PickedRelease[] {
  const card = (use: Use, over: Partial<PickedRelease> = {}): PickedRelease[] => {
    const release = ranking.releases.find((r) => r.id === ranking[use].pick);
    if (!release) return [];
    return [{ release, use, fits: ranking[use].fits, top: use === 'quality', title: USE_NAME[use], lead: LEAD[use], aside: null, ...over }];
  };
  const { quality, quality_plus, episodic } = ranking;
  if (episodic) return card('quality', { title: 'For this show', lead: 'By picture and sound' });
  if (quality.pick !== quality_plus.pick) return [...card('quality'), ...card('quality_plus')];
  if (quality_plus.fits) return card('quality_plus', { top: true, aside: 'This list has nothing for Quality, at about 7 GB.' });
  return card('quality', { aside: quality.fits ? 'This list has nothing for Quality+, which is 4K HDR at 12–20 GB.' : null });
}

/** A pasted link instead of a list. */
export const isLink = (text: string) => /^\s*(?:https?:\/\/|www\.)\S+\s*$/i.test(text);
