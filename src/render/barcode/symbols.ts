import type { ScanFormat } from '../model.js';
import bwipjs from 'bwip-js';

export interface MatrixSymbol {
  modules: Uint8Array;
  columns: number;
  rows: number;
}

type BwipOptions = Record<string, string | number | boolean>;

/** Gera a matriz de módulos de um código 2D (QR, DataMatrix, PDF417, Aztec...). */
export function matrixSymbol(bcid: string, text: string, options: BwipOptions = {}): MatrixSymbol {
  const result = bwipjs.raw(bcid, text, options as never)[0];
  if (!result || !('pixs' in result)) throw new Error(`Símbolo ${bcid} não gerou matriz`);
  return {
    modules: Uint8Array.from(result.pixs),
    columns: result.pixx,
    rows: result.pixy,
  };
}

/** Larguras (em módulos) de um código linear padronizado (EAN, UPC, Code 93, Codabar...). */
export function linearSymbol(bcid: string, text: string, options: BwipOptions = {}): number[] {
  const result = bwipjs.raw(bcid, text, options as never)[0];
  if (!result || !('sbs' in result)) throw new Error(`Símbolo ${bcid} não gerou barras`);
  return [...result.sbs];
}

/** Índices das barras-guia (que descem mais) em EAN/UPC, contando só as barras. */
export const GUARD_BARS: Record<string, number[]> = {
  ean13: [0, 1, 14, 15, 28, 29],
  ean8: [0, 1, 10, 11, 20, 21],
  upca: [0, 1, 2, 3, 14, 15, 26, 27, 28, 29],
  upce: [0, 1, 14, 15, 16],
};

/** Simbologia que o leitor reconhece em cada código EAN/UPC. */
export const EAN_SCAN: Record<string, ScanFormat> = {
  ean13: 'EAN13',
  ean8: 'EAN8',
  upca: 'UPCA',
  upce: 'UPCE',
};
