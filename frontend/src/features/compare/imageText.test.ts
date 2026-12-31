import { describe, expect, it } from 'vitest';
import { repair, seenText, type SeenLine } from './imageText';

const line = (x: number, y: number, text: string, confidence = 95, height = 15): SeenLine => ({
  x0: x,
  y0: y,
  y1: y + height,
  words: text.split(' ').map((t, i) => ({ text: t, confidence, x0: x + i * 30 })),
});
/** A name with the film icon in front of it, as the reader sees it. */
const named = (y: number, icon: string, text: string): SeenLine => {
  const l = line(40, y, text);
  return { ...l, x0: 18, words: [{ text: icon, confidence: 48, x0: 18 }, ...l.words] };
};

describe('seenText', () => {
  it('puts the size of a release below its name, wherever the reader listed it', () => {
    const lines = [
      line(1004, 27, '2 GB', 95, 10),
      named(13, 'Hl', 'Film.2020.1080p.WEBRip.x265-A ( 1080P )'),
      line(40, 39, 'Posted by A in Movies', 95, 12),
      named(64, 'HH', 'Film (2020) [720p] [WEBRip] ( 720p )'),
      line(1004, 78, '1.13 GB', 95, 10),
      line(40, 90, 'Posted by B in Movies', 95, 12),
    ];
    expect(seenText(lines).split('\n')).toEqual([
      'Film.2020.1080p.WEBRip.x265-A',
      '2 GB',
      'Posted by A in Movies',
      'Film (2020) [720p] [WEBRip]',
      '1.13 GB',
      'Posted by B in Movies',
    ]);
  });

  it('keeps cells of one row together, from left to right', () => {
    expect(seenText([line(800, 11, '2.1 GB'), line(10, 10, 'Film.2020.1080p.WEB.H264-A')])).toBe('Film.2020.1080p.WEB.H264-A\t2.1 GB');
  });

  it('keeps a short first word that belongs to the title', () => {
    const lines = [line(40, 10, 'A Film 2020 1080p'), line(40, 60, 'A Film 2020 720p')];
    expect(seenText(lines)).toBe('A Film 2020 1080p\nA Film 2020 720p');
  });

  it('leaves out what it read into icons and buttons, but no size and no name', () => {
    const lines = [
      named(10, 'Hi', 'Film.2020.1080p.WEB-A'),
      line(931, 11, 'LXE', 29),
      line(1004, 25, '2.32 GB', 0, 10),
      named(60, '{ll', 'Film.2020.720p.WEB-B'),
      line(40, 110, 'Film.2020.2160p.WEB.H265-C', 18),
    ];
    expect(seenText(lines)).toBe('Film.2020.1080p.WEB-A\n2.32 GB\nFilm.2020.720p.WEB-B\nFilm.2020.2160p.WEB.H265-C');
  });

  it('leaves out specks and lines', () => {
    expect(seenText([line(40, 10, 'Film.2020.1080p.WEB-A'), line(40, 60, '—'), line(90, 80, '|')])).toBe('Film.2020.1080p.WEB-A');
  });
});

describe('repair', () => {
  it.each([
    ['Film.2020.1080p.AACS5.1.x265-A', 'Film.2020.1080p.AAC5.1.x265-A'],
    ['Film.2020.1080p.DDPS.1.x265-A', 'Film.2020.1080p.DDP5.1.x265-A'],
    ['Film.2020.1080p.DDP5.1.x265-A', 'Film.2020.1080p.DDP5.1.x265-A'],
    ['Film.2020.MULTIi.1080p.WEB-A', 'Film.2020.MULTi.1080p.WEB-A'],
    ['Film (2020) 2160p 4k WEBRIip x26S lObit', 'Film (2020) 2160p 4k WEBRip x265 10bit'],
    ['Film.2020.2160p.HDRIO+.H265-A', 'Film.2020.2160p.HDR10+.H265-A'],
  ])('reads %s right', (seen, meant) => expect(repair(seen)).toBe(meant));

  it('drops the label of the page behind a name, but not the only resolution', () => {
    expect(repair('Film.2020.2160P.WEB.H265-A ( 4K )')).toBe('Film.2020.2160P.WEB.H265-A');
    expect(repair('Film.2020.1080p.WEB.H265-A (')).toBe('Film.2020.1080p.WEB.H265-A');
    expect(repair('Film (2020) (1080p)')).toBe('Film (2020) (1080p)');
    expect(repair('Film 2020 1080p WEB x265-A | 1080P')).toBe('Film 2020 1080p WEB x265-A');
    expect(repair('Film 1080p (2020)')).toBe('Film 1080p (2020)');
    expect(repair('Film (2020) 1080p (EN)')).toBe('Film (2020) 1080p (EN)');
  });

  it('reads sizes', () => {
    expect(['2GB', '| 13.17 GB', '4.98 G8', '2,1 GB'].map(repair)).toEqual(['2 GB', '13.17 GB', '4.98 GB', '2,1 GB']);
  });
});
