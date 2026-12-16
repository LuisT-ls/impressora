/**
 * Respostas às perguntas de status que programas de etiqueta fazem à impressora pela porta 9100
 * (ex.: "está pronta?"). Sem resposta, o programa espera alguns segundos ou mostra erro.
 *
 * - ZPL `~HS`: três linhas de status (papel, pausa, cabeça, fita...), tudo em ordem.
 * - ZPL `~HI`: identificação (modelo, firmware, pontos por mm, memória).
 * - PPLA `<SOH>A`: status em 8 letras Y/N, tudo N (sem erro, sem trabalho pendente).
 */

export interface PrinterState {
  dpi: number;
  /** Altura da etiqueta em pontos (o ~HS informa o comprimento da etiqueta). */
  heightDots: number;
}

const STX = '\x02';
const ETX = '\x03';

/** Perguntas reconhecidas. Todas têm no máximo 3 caracteres. */
const QUERY = /~H[SI]|\x01A/gi;
const MAX_QUERY = 3;

/** Nome do modelo informado no ~HI. */
export const MODEL = 'IMPRESSORA-VIRTUAL';
export const FIRMWARE = 'V1.0.0';

function zplLine(text: string): string {
  return `${STX}${text}${ETX}\r\n`;
}

/** Resposta de uma pergunta reconhecida. */
export function statusReply(query: string, state: PrinterState): string {
  const q = query.toUpperCase();
  if (q === '~HS') {
    const length = String(Math.min(9999, Math.max(0, state.heightDots))).padStart(4, '0');
    return (
      // Comunicação, sem papel, pausa, comprimento, formatos no buffer, buffer cheio, modo
      // diagnóstico, formato parcial, não usado, RAM corrompida, temperatura baixa e alta.
      zplLine(`030,0,0,${length},000,0,0,0,000,0,0,0`) +
      // Funções, não usado, cabeça aberta, sem fita, transferência térmica, modo de impressão
      // (destacar), largura, etiqueta esperando, etiquetas restantes, formato imprimindo, imagens.
      zplLine('000,0,0,0,0,2,6,0,00000000,1,000') +
      // Senha e RAM estática.
      zplLine('1234,0')
    );
  }
  if (q === '~HI') {
    const dotsPerMm = Math.round(state.dpi / 25.4);
    return zplLine(`${MODEL},${FIRMWARE},${dotsPerMm},8192KB`);
  }
  // <SOH>A: ocupado, sem papel, sem fita, lote, imprimindo, pausada, etiqueta exposta, reservado.
  return 'NNNNNNNN\r';
}

/**
 * Acompanha os dados de uma conexão e devolve as respostas assim que uma pergunta chega,
 * mesmo que ela venha partida entre dois pacotes.
 */
export function createStatusResponder(state: () => PrinterState): (chunk: Buffer) => string[] {
  let tail = '';
  return (chunk) => {
    const text = tail + chunk.toString('latin1');
    const replies: string[] = [];
    let end = 0;
    for (const m of text.matchAll(QUERY)) {
      replies.push(statusReply(m[0], state()));
      end = m.index + m[0].length;
    }
    tail = text.slice(Math.max(end, text.length - (MAX_QUERY - 1)));
    return replies;
  };
}

/** A conexão só trouxe perguntas de status (nenhuma etiqueta para mostrar). */
export function onlyStatusQueries(data: Buffer): boolean {
  const rest = data
    .toString('latin1')
    .replace(QUERY, '')
    .replace(/[\s\x00-\x1f]/g, '');
  return rest.length === 0 && data.length > 0;
}
