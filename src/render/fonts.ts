import { createRequire } from 'node:module';
import { GlobalFonts } from '@napi-rs/canvas';

/**
 * As fontes internas das impressoras (ex.: CG Triumvirate da Zebra) são proprietárias.
 * Usamos fontes livres parecidas: Roboto Condensed para fontes escaláveis e
 * Roboto Mono para fontes de matriz fixa.
 */
export const SCALABLE_FAMILY = 'Etiqueta Sans';
export const FIXED_FAMILY = 'Etiqueta Mono';

/** Proporções das fontes usadas, para converter tamanhos de célula em tamanho de fonte. */
export const FONT_METRICS = {
  /** Linha de base em relação à altura da célula. */
  baselineRatio: 0.8,
  /** Avanço de um caractere da Roboto Mono, em em. */
  monoAdvance: 0.6,
};

let registered = false;

export function ensureFonts(): void {
  if (registered) return;
  const require = createRequire(import.meta.url);
  const file = (pkg: string, name: string) => require.resolve(`@fontsource/${pkg}/files/${name}`);
  GlobalFonts.registerFromPath(
    file('roboto-condensed', 'roboto-condensed-latin-700-normal.woff2'),
    SCALABLE_FAMILY,
  );
  GlobalFonts.registerFromPath(
    file('roboto-condensed', 'roboto-condensed-latin-ext-700-normal.woff2'),
    SCALABLE_FAMILY,
  );
  GlobalFonts.registerFromPath(
    file('roboto-mono', 'roboto-mono-latin-700-normal.woff2'),
    FIXED_FAMILY,
  );
  GlobalFonts.registerFromPath(
    file('roboto-mono', 'roboto-mono-latin-ext-700-normal.woff2'),
    FIXED_FAMILY,
  );
  registered = true;
}
