import type { CommandLanguage } from './model.js';

/** Descobre a linguagem pelo conteúdo. Retorna null se não reconhecer. */
export function detectLanguage(data: string): CommandLanguage | null {
  if (/\^XA/i.test(data) || /~DG/i.test(data)) return 'zpl';
  if (data.includes('\u0002L') || /(^|[\r\n])[1-4][0-9A-Za-z][0-9A-O]{2}.{3}\d{8}/.test(data)) {
    return 'ppla';
  }
  if (
    /(^|\n)\s*N\s*\r?\n/.test(data) ||
    /(^|\n)\s*[AB]\d+,\d+,[0-3],/.test(data) ||
    /(^|\n)\s*q\d+/.test(data)
  ) {
    return 'pplb';
  }
  return null;
}
