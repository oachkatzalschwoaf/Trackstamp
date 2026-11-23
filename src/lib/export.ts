/** The finished image as a file: rendered at full size, then shared or saved. */
import type { Activity } from './activity.ts';
import { FONTS, loadFonts, type FontId } from './fonts.ts';
import { canvasSize, docAspect, type Doc } from './model.ts';
import { t } from './i18n.ts';
import { renderDoc } from './render.ts';
import { slug } from './util.ts';

export interface ExportResult {
  blob: Blob;
  name: string;
  width: number;
  height: number;
}

/** JPEG needs an opaque image: only with the background drawn. */
export const usesJpeg = (doc: Doc): boolean => doc.output.jpeg && doc.output.background;

export async function exportImage(doc: Doc, activity: Activity | null): Promise<ExportResult> {
  const [width, height] = canvasSize(docAspect(doc), doc.output.size);
  const fonts = new Set<FontId>(['montserrat']);
  let text = '';
  for (const l of doc.layers) {
    if (l.type === 'stats' || l.type === 'text') fonts.add(l.font);
    if (l.type === 'text') text += l.text;
    if (l.type === 'stats') text += l.fields.map((f) => f.label + f.value).join('');
  }
  await loadFonts([...fonts].filter((f) => f in FONTS), text);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error(t.noCanvas);
  const jpeg = usesJpeg(doc);
  renderDoc(ctx, width, height, doc, activity, { background: doc.output.background, preview: false });
  if (jpeg) {
    // transparent parts (gaps, empty cells) would turn black
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = doc.background.transparent ? '#ffffff' : doc.background.color;
    ctx.fillRect(0, 0, width, height);
  }
  const type = jpeg ? 'image/jpeg' : 'image/png';
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(t.exportFailed))), type, 0.92),
  );
  return { blob, name: fileName(doc, activity, jpeg ? 'jpg' : 'png'), width, height };
}

function fileName(doc: Doc, activity: Activity | null, ext: string): string {
  const title = doc.layers.find((l) => l.type === 'text' && l.text.trim());
  const base = slug((title?.type === 'text' ? title.text : '') || activity?.name || '') || 'trackstamp';
  const day = activity?.start ? new Date(activity.start).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
  return `${base}-${day}${doc.output.background ? '' : '-overlay'}.${ext}`;
}

export const canShareFiles = (): boolean => {
  try {
    return !!navigator.canShare?.({ files: [new File([''], 'x.png', { type: 'image/png' })] });
  } catch {
    return false;
  }
};

/** Share sheet on phones (straight to Instagram, WhatsApp …); returns false when not possible. */
export async function shareFile(result: ExportResult): Promise<boolean> {
  const file = new File([result.blob], result.name, { type: result.blob.type });
  if (!navigator.canShare?.({ files: [file] })) return false;
  try {
    await navigator.share({ files: [file] });
  } catch (e) {
    if ((e as Error).name !== 'AbortError') throw e;
  }
  return true;
}

export function downloadFile(result: ExportResult): void {
  const url = URL.createObjectURL(result.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = result.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
