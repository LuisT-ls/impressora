import type { ReactNode } from 'react';
import { showControlChars } from '../api';

/** Destaca os comandos (^FO, ~DG) e os caracteres de controle (<STX>) no código. */
const TOKEN = /(<(?:SOH|STX|ETX|ESC|NUL|0x[0-9a-f]{2})>)|([\^~][A-Z0-9@]{1,2})/gi;

function highlight(line: string) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const m of line.matchAll(TOKEN)) {
    const i = m.index ?? 0;
    if (i > last) parts.push(line.slice(last, i));
    parts.push(
      <span key={i} className={m[1] ? 'tok-ctrl' : 'tok-cmd'}>
        {m[1] ? m[1].slice(1, -1) : m[0]}
      </span>,
    );
    last = i + m[0].length;
  }
  if (last < line.length) parts.push(line.slice(last));
  return parts.length ? parts : ' ';
}

export function CodeView({ code }: { code: string }) {
  const lines = showControlChars(code).replace(/\r\n?/g, '\n').split('\n');
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  return (
    <pre className="code-view">
      {lines.map((line, i) => (
        <div key={i} className="code-line">
          <span className="code-ln">{i + 1}</span>
          <span>{highlight(line)}</span>
        </div>
      ))}
    </pre>
  );
}
