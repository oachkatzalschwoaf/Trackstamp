/**
 * Photos and overlay images in memory, decoded once. The original files are kept in IndexedDB
 * (persist.ts) so a reload or a restart of the app brings them back.
 */
import type { ImageLayer } from './model.ts';
import { t } from './i18n.ts';
import { newId } from './util.ts';

export type ImageKind = 'photo' | 'overlay';

export interface StoredImage {
  id: string;
  kind: ImageKind;
  blob: Blob;
  bitmap: ImageBitmap;
  w: number;
  h: number;
}

const images = new Map<string, StoredImage>();
const urls = new Map<string, string>();

/**
 * Photos are decoded with their shorter side at most 2560 px: a 48-megapixel phone photo would
 * otherwise take about 190 MB. Overlays (usually small PNGs) keep up to 4096 px on the long side.
 */
const PHOTO_SHORT_SIDE = 2560;
const OVERLAY_LONG_SIDE = 4096;

export class ImageError extends Error {}

export async function addImage(blob: Blob, kind: ImageKind, id = newId()): Promise<StoredImage> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    throw new ImageError(blob.type.includes('heic') || blob.type.includes('heif') ? t.heic : t.imageUnreadable);
  }
  const scale =
    kind === 'photo' ? PHOTO_SHORT_SIDE / Math.min(bitmap.width, bitmap.height) : OVERLAY_LONG_SIDE / Math.max(bitmap.width, bitmap.height);
  if (scale < 1) {
    const full = bitmap;
    bitmap = await createImageBitmap(full, {
      resizeWidth: Math.round(full.width * scale),
      resizeHeight: Math.round(full.height * scale),
      resizeQuality: 'high',
    });
    full.close();
  }
  const img: StoredImage = { id, kind, blob, bitmap, w: bitmap.width, h: bitmap.height };
  images.set(id, img);
  return img;
}

export const getImage = (id: string): StoredImage | undefined => images.get(id);

/** A blob: URL of the original file, for thumbnails. */
export function imageUrl(id: string): string | null {
  const img = images.get(id);
  if (!img) return null;
  let url = urls.get(id);
  if (!url) urls.set(id, (url = URL.createObjectURL(img.blob)));
  return url;
}

export function forgetImages(): void {
  for (const img of images.values()) img.bitmap.close();
  for (const url of urls.values()) URL.revokeObjectURL(url);
  images.clear();
  urls.clear();
  processed.clear();
}

/** True when the image has see-through parts (an overlay rather than a photo). */
export function hasTransparency(img: StoredImage): boolean {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img.bitmap, 0, 0, 64, 64);
  const data = ctx.getImageData(0, 0, 64, 64).data;
  for (let i = 3; i < data.length; i += 4) if (data[i]! < 250) return true;
  return false;
}

export interface Drawable {
  src: CanvasImageSource;
  w: number;
  h: number;
}

const processed = new Map<string, { key: string; out: Drawable }>();

/** The layer's image after cutting margins, removing the background colour and recolouring. */
export function processedImage(layer: ImageLayer): Drawable | null {
  const img = images.get(layer.image);
  if (!img) return null;
  if (!layer.trim && !layer.knockout && !layer.tint) return { src: img.bitmap, w: img.w, h: img.h };
  const key = `${img.id}|${layer.trim}|${layer.knockout}|${layer.tolerance}|${layer.tint}`;
  const hit = processed.get(layer.id);
  if (hit?.key === key) return hit.out;

  let canvas = document.createElement('canvas');
  canvas.width = img.w;
  canvas.height = img.h;
  let ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img.bitmap, 0, 0);
  if (layer.knockout || layer.trim) {
    const data = ctx.getImageData(0, 0, img.w, img.h);
    const px = data.data;
    if (layer.knockout) {
      const [kr, kg, kb] = [px[0]!, px[1]!, px[2]!];
      const tol = layer.tolerance;
      for (let i = 0; i < px.length; i += 4) {
        const d = Math.max(Math.abs(px[i]! - kr), Math.abs(px[i + 1]! - kg), Math.abs(px[i + 2]! - kb));
        if (d <= tol) px[i + 3] = 0;
        else if (d < tol + 40) px[i + 3] = Math.round((px[i + 3]! * (d - tol)) / 40);
      }
      ctx.putImageData(data, 0, 0);
    }
    if (layer.trim) {
      let x0 = img.w;
      let y0 = img.h;
      let x1 = -1;
      let y1 = -1;
      for (let y = 0; y < img.h; y++) {
        for (let x = 0; x < img.w; x++) {
          if (px[(y * img.w + x) * 4 + 3]! > 8) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
        }
      }
      if (x1 >= x0 && (x0 > 0 || y0 > 0 || x1 < img.w - 1 || y1 < img.h - 1)) {
        const pad = Math.round(Math.max(img.w, img.h) * 0.01);
        x0 = Math.max(0, x0 - pad);
        y0 = Math.max(0, y0 - pad);
        x1 = Math.min(img.w - 1, x1 + pad);
        y1 = Math.min(img.h - 1, y1 + pad);
        const cut = document.createElement('canvas');
        cut.width = x1 - x0 + 1;
        cut.height = y1 - y0 + 1;
        const cutCtx = cut.getContext('2d')!;
        cutCtx.drawImage(canvas, x0, y0, cut.width, cut.height, 0, 0, cut.width, cut.height);
        canvas = cut;
        ctx = cutCtx;
      }
    }
  }
  if (layer.tint) {
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = layer.tint;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'source-over';
  }
  const out = { src: canvas, w: canvas.width, h: canvas.height };
  processed.set(layer.id, { key, out });
  return out;
}
