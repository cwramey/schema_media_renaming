/**
 * What the text reader saw in a picture of a list → the text a copied list would have been
 * (one release per line, its size below it), ready for POST /releases/rank.
 */

export interface SeenWord {
  text: string;
  /** 0..100 */
  confidence: number;
  x0: number;
}

/** One stretch of text in the picture, in pixels of the picture. */
export interface SeenLine {
  words: SeenWord[];
  x0: number;
  y0: number;
  y1: number;
}

/** An icon in front of the names reads as "Hl" or "HH": short, unsure, and always in the same place. */
const ICON_CONFIDENCE = 80;
const ICON_SLACK = 4;

/** "Hl", or three characters that aren't a word: "{ll". */
const looksLikeIcon = (w: SeenWord) => /^(?:\S{1,2}|(?![\p{L}\p{N}]{3}$)\S{3})$/u.test(w.text);

function dropIcons(lines: readonly SeenLine[]): SeenLine[] {
  const firsts = lines.filter((l) => l.words.length > 1 && looksLikeIcon(l.words[0])).map((l) => l.words[0]);
  const isIcon = (word: SeenWord) => {
    if (!looksLikeIcon(word)) return false;
    const same = firsts.filter((w) => Math.abs(w.x0 - word.x0) <= ICON_SLACK);
    const sure = same.reduce((n, w) => n + w.confidence, 0) / Math.max(1, same.length);
    return same.length > 1 && sure < ICON_CONFIDENCE;
  };
  return lines.map((l) => (l.words.length > 1 && isIcon(l.words[0]) ? { ...l, words: l.words.slice(1), x0: l.words[1].x0 } : l));
}

/** The buttons at the end of a row read as "LXE" or ")[2]": a few characters, and a guess at that. */
const GUESS = 60;
function isScribble({ words }: SeenLine): boolean {
  const text = words.map((w) => w.text).join(' ');
  const sure = words.reduce((n, w) => n + w.confidence, 0) / Math.max(1, words.length);
  return text.length <= 6 && sure < GUESS && !SIZE_ONLY.test(text);
}

/** Lines that share most of their height are cells of one row; everything else goes from top to bottom. */
function rows(lines: readonly SeenLine[]): SeenLine[][] {
  const middle = (l: SeenLine) => (l.y0 + l.y1) / 2;
  const out: SeenLine[][] = [];
  for (const line of [...lines].sort((a, b) => middle(a) - middle(b))) {
    const row = out[out.length - 1];
    const first = row?.[0];
    const shared = first ? Math.min(first.y1, line.y1) - Math.max(first.y0, line.y0) : 0;
    if (first && shared > 0.6 * Math.min(first.y1 - first.y0, line.y1 - line.y0)) row.push(line);
    else out.push([line]);
  }
  return out.map((row) => row.sort((a, b) => a.x0 - b.x0));
}

const REPAIRS: readonly [RegExp, string][] = [
  [/\b(AAC|DDP|DD|AC3|EAC3|DTS|FLAC|MA|TrueHD)([ .]?)S(?=\d\.\d)/gi, '$1$2'], // AACS5.1
  [/\b(AAC|DDP|DD|AC3|EAC3|DTS|FLAC|MA|TrueHD)([ .]?)S(?=\.[01]\b)/gi, '$1$25'], // DDPS.1
  [/\bWEBR[Il1]{1,2}[Il1]?p\b/gi, 'WEBRip'],
  [/\bMULT[Il1]{1,2}\b/gi, 'MULTi'],
  [/\bHDR[Il1][0O]/g, 'HDR10'],
  [/\b([xh]\.?)26S\b/gi, '$1265'],
  [/\b[Il1][0O]([ -]?bits?)\b/gi, '10$1'],
];

const RESOLUTION = /\b(?:\d{3,4}p|[248]k)\b/i;
/** The page's own label behind a name, with its outline read as brackets: "( 1080P )", "(4K", "|". */
const PILL = /\s*[(|]\s*(?:\d{3,4}\s?p|\dk?)?\s*[)|]?$/i;
const SIZE_ONLY = /^\W*(\d{1,4}(?:[.,]\d{1,3})?)\s?(?:G[B8ES]|6B|CB)\W*$/;

export function repair(text: string): string {
  const size = SIZE_ONLY.exec(text);
  if (size) return `${size[1]} GB`;
  let out = text.trim();
  for (const [from, to] of REPAIRS) out = out.replace(from, to);
  const bare = out.replace(PILL, '');
  // "Film (2020) (1080p)": the label stays when it is all there is about the resolution.
  return RESOLUTION.test(bare) ? bare : out;
}

/** Rows of a picture as text: cells of a row in one line, separated by tabs. */
export function seenText(lines: readonly SeenLine[]): string {
  return rows(dropIcons(lines.filter((l) => !isScribble(l))))
    .map((row) =>
      row
        .map((l) => repair(l.words.map((w) => w.text).join(' ')))
        .filter((t) => /[\p{L}\p{N}]{2}/u.test(t) || / GB$/.test(t))
        .join('\t'),
    )
    .filter(Boolean)
    .join('\n');
}
