import type { Config } from '../config.js';
import { CupsPrinterDriver } from './cups.js';
import { MockPrinterDriver } from './mock.js';
import type { PrinterDriver } from './types.js';
import { WindowsPrinterDriver } from './windows.js';

/** "auto" escolhe pelo sistema: o Windows tem o próprio spool; Linux e Mac usam o CUPS. */
export function resolveDriverKind(
  kind: Config['PRINTER_DRIVER'],
  platform: NodeJS.Platform = process.platform,
): 'cups' | 'windows' | 'mock' {
  if (kind !== 'auto') return kind;
  return platform === 'win32' ? 'windows' : 'cups';
}

export function createDriver(kind: Config['PRINTER_DRIVER']): PrinterDriver {
  switch (resolveDriverKind(kind)) {
    case 'cups':
      return new CupsPrinterDriver();
    case 'windows':
      return new WindowsPrinterDriver();
    case 'mock':
      return new MockPrinterDriver();
  }
}

export type * from './types.js';
