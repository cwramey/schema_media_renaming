import { describe, expect, it } from 'vitest';
import { durationWords, formatBytes, listWords, sentence } from './format';
import { countFiles, fullTitle, libraryFolder, seasonName, undoWords } from './words';

describe('everyday words', () => {
  it('counts files the way people say it', () => {
    expect(countFiles('movie', 1)).toBe('1 film');
    expect(countFiles('series', 1200)).toBe('1,200 episodes');
    expect(countFiles('anime', 2)).toBe('2 files');
    expect(countFiles('anime', 2, true)).toBe('2 episodes');
  });

  it('names episodes and folders', () => {
    expect(fullTitle('Show', 1, 2)).toBe('Show, season 1, episode 2');
    expect(fullTitle('Show', null, 212)).toBe('Show, episode 212');
    expect(fullTitle('Film (2020)', null, null)).toBe('Film (2020)');
    expect(seasonName(0)).toBe('specials');
    expect(libraryFolder('unknown')).toBe('your library');
  });

  it('says what Undo will do, depending on how the file got there', () => {
    expect(undoWords([{ mode: 'move' }])).toBe('It leaves your library and goes back to where it came from, with its old name.');
    expect(undoWords([{ mode: 'move', replaced: true }])).toMatch(/The copy you had before comes back\.$/);
    expect(undoWords([{ mode: 'copy' }])).toBe('The copy in your library is removed. The download stays where it is.');
    expect(undoWords([{ mode: 'hardlink' }, { mode: 'hardlink' }])).toBe(
      'The links in your library are removed. The downloads stay where they are.',
    );
  });

  it('writes waits, lists, sizes and sentences', () => {
    expect([30_000, 60_000, 300_000].map((ms) => durationWords(ms))).toEqual(['30 seconds', '1 minute', '5 minutes']);
    expect(listWords(['Jellyfin'])).toBe('Jellyfin');
    expect(listWords(['Jellyfin', 'Plex', 'Emby'])).toBe('Jellyfin, Plex and Emby');
    expect(formatBytes(1024 ** 3)).toBe('1.0 GB');
    expect(sentence('no space left')).toBe('No space left.');
    expect(sentence('film.2020.mkv is gone.')).toBe('film.2020.mkv is gone.');
  });
});
