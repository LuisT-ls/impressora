import type { Config } from '../config.js';
import { CupsPrinterDriver } from './cups.js';
import { MockPrinterDriver } from './mock.js';
import type { PrinterDriver } from './types.js';

export function createDriver(kind: Config['PRINTER_DRIVER']): PrinterDriver {
  switch (kind) {
    case 'cups':
      return new CupsPrinterDriver();
    case 'mock':
      return new MockPrinterDriver();
  }
}

export type * from './types.js';
