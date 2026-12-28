/** The everyday words the main pages use for files, folders and counts. */
import type { MediaKind } from '@/api/types';
import { formatNumber } from './format';

/** Name of the library a kind of file goes to. */
export const LIBRARY_NAME: Record<MediaKind, string> = {
  movie: 'Movies',
  series: 'TV',
  anime: 'Anime',
  unknown: 'your library',
};

/** "your Movies folder" */
export const libraryFolder = (kind: MediaKind) => (kind === 'unknown' ? 'your library' : `your ${LIBRARY_NAME[kind]} folder`);

/** "1 film", "6 episodes", "2 files" */
export function countFiles(kind: MediaKind, n: number, episodes = kind === 'series'): string {
  const noun = episodes ? 'episode' : kind === 'movie' ? 'film' : 'file';
  return `${formatNumber(n)} ${noun}${n === 1 ? '' : 's'}`;
}

/** "Starfall Station (2016), season 1, episode 2" (just the title for films). */
export function fullTitle(title: string, season?: number | null, episode?: number | null): string {
  if (typeof episode !== 'number') return title;
  return typeof season === 'number' ? `${title}, ${seasonName(season)}, episode ${episode}` : `${title}, episode ${episode}`;
}

/** What Undo is about to do with one or more files. Only a moved file goes back: a copy or link is just removed. */
export function undoWords(files: readonly { mode?: string | null; replaced?: boolean }[]): string {
  const many = files.length > 1;
  const old = files.some((f) => f.replaced) ? ` The ${many ? 'copies' : 'copy'} you had before ${many ? 'come' : 'comes'} back.` : '';
  switch (files[0]?.mode) {
    case 'copy':
      return `The ${many ? 'copies' : 'copy'} in your library ${many ? 'are' : 'is'} removed. The download${many ? 's stay' : ' stays'} where ${many ? 'they are' : 'it is'}.${old}`;
    case 'hardlink':
    case 'symlink':
      return `The ${many ? 'links' : 'link'} in your library ${many ? 'are' : 'is'} removed. The download${many ? 's stay' : ' stays'} where ${many ? 'they are' : 'it is'}.${old}`;
    default:
      return many
        ? `They leave your library and go back to where they came from, with their old names.${old}`
        : `It leaves your library and goes back to where it came from, with its old name.${old}`;
  }
}

/** Undo sends the file itself back (the other modes never took it away). */
export const undoReturnsFile = (mode: string | null | undefined) => mode !== 'copy' && mode !== 'hardlink' && mode !== 'symlink';

/** "Battleship (2012) was put back" */
export const undoneTitle = (name: string, mode: string | null | undefined) =>
  undoReturnsFile(mode) ? `${name} was put back` : `${name} was taken out of your library`;

export const seasonName = (season: number) => (season === 0 ? 'specials' : `season ${season}`);
