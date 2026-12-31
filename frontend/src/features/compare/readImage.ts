/**
 * Reads the text in a picture, inside the browser: the picture is never uploaded. The reader
 * (Tesseract, about 7 MB) is served by Schema itself and only loaded for the first picture.
 */
import coreUrl from 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url';
import workerUrl from 'tesseract.js/dist/worker.min.js?url';
import dataUrl from '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url';
import type { PSM, Worker } from 'tesseract.js';
import { seenText, type SeenLine } from './imageText';

/** Text on a screen is about 14 px high; the reader wants it three times that. */
const ZOOM = 3;
const MAX_PIXELS = 24_000_000;
const SPARSE_TEXT = '11' as PSM.SPARSE_TEXT;

export const isImage = (file: { type: string }) => file.type.startsWith('image/');

/** Larger, grey, dark text on white, full contrast. */
async function prepare(image: Blob): Promise<{ canvas: HTMLCanvasElement; zoom: number }> {
  const bitmap = await createImageBitmap(image);
  const zoom = Math.min(ZOOM, Math.sqrt(MAX_PIXELS / (bitmap.width * bitmap.height)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * zoom);
  canvas.height = Math.round(bitmap.height * zoom);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('This browser can’t read pictures.');
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = pixels.data;
  let sum = 0;
  let low = 255;
  let high = 0;
  for (let i = 0; i < px.length; i += 4) {
    const grey = Math.round(0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]);
    px[i] = grey;
    sum += grey;
    if (grey < low) low = grey;
    if (grey > high) high = grey;
  }
  const dark = sum / (px.length / 4) < 128;
  const range = Math.max(1, high - low);
  for (let i = 0; i < px.length; i += 4) {
    const level = ((px[i] - low) * 255) / range;
    px[i] = px[i + 1] = px[i + 2] = dark ? 255 - level : level;
  }
  ctx.putImageData(pixels, 0, 0);
  return { canvas, zoom };
}

let reader: Promise<Worker> | null = null;

function getReader(): Promise<Worker> {
  reader ??= (async () => {
    const { createWorker } = await import('tesseract.js');
    const worker = await createWorker('eng', 1, {
      workerPath: workerUrl,
      corePath: coreUrl,
      langPath: dataUrl.slice(0, dataUrl.lastIndexOf('/')),
      workerBlobURL: false, // the page only runs scripts from Schema itself
      cacheMethod: 'none', // the browser's own cache keeps it
    });
    await worker.setParameters({ tessedit_pageseg_mode: SPARSE_TEXT, user_defined_dpi: '200' });
    return worker;
  })();
  reader.catch(() => {
    reader = null; // try again with the next picture
  });
  return reader;
}

/** The list in the picture as text ("name", then its size on the next line). */
export async function readImage(image: Blob): Promise<string> {
  const [{ canvas, zoom }, worker] = await Promise.all([prepare(image), getReader()]);
  const { data } = await worker.recognize(canvas, {}, { text: false, blocks: true });
  const lines: SeenLine[] = (data.blocks ?? [])
    .flatMap((b) => b.paragraphs)
    .flatMap((p) => p.lines)
    .map((l) => ({
      words: l.words.map((w) => ({ text: w.text, confidence: w.confidence, x0: w.bbox.x0 / zoom })),
      x0: l.bbox.x0 / zoom,
      y0: l.bbox.y0 / zoom,
      y1: l.bbox.y1 / zoom,
    }));
  return seenText(lines);
}
