/** Fonts for the image. All from Fontsource, SIL Open Font License; bundled, no font server. */
import '@fontsource/montserrat/600.css';
import '@fontsource/montserrat/800.css';
import '@fontsource/bebas-neue/400.css';
import '@fontsource/anton/400.css';
import '@fontsource/archivo-black/400.css';
import '@fontsource/kanit/700.css';

export type FontId = 'montserrat' | 'bebas' | 'anton' | 'archivo' | 'kanit' | 'system';

export const SYSTEM = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

export const FONTS: Record<FontId, { label: string; family: string; weight: number; upper: boolean }> = {
  montserrat: { label: 'Montserrat', family: 'Montserrat', weight: 800, upper: false },
  bebas: { label: 'Bebas Neue', family: '"Bebas Neue"', weight: 400, upper: true },
  anton: { label: 'Anton', family: 'Anton', weight: 400, upper: false },
  archivo: { label: 'Archivo Black', family: '"Archivo Black"', weight: 400, upper: false },
  kanit: { label: 'Kanit', family: 'Kanit', weight: 700, upper: false },
  system: { label: 'System', family: SYSTEM, weight: 800, upper: false },
};

export const FONT_IDS = Object.keys(FONTS) as FontId[];

export const fontCss = (id: FontId, size: number): string => `${FONTS[id].weight} ${size}px ${FONTS[id].family}, ${SYSTEM}`;

/** Small text: labels above numbers, chart labels. */
export const labelCss = (size: number): string => `600 ${size}px Montserrat, ${SYSTEM}`;

const SAMPLE = 'AaÄÖÜäöüß0123456789,.:/°';

/** Loads the fonts (and the characters of `text`) so the canvas can draw with them. */
export async function loadFonts(ids: readonly FontId[] = FONT_IDS, text = ''): Promise<void> {
  if (!document.fonts) return;
  const sample = SAMPLE + text;
  await Promise.all(
    [...ids.filter((id) => id !== 'system').map((id) => fontCss(id, 40)), labelCss(40)].map((css) =>
      document.fonts.load(css, sample).catch(() => undefined),
    ),
  );
}
