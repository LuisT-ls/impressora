import { showControlChars } from '../api';

export function CodeView({ code }: { code: string }) {
  const lines = showControlChars(code).replace(/\r\n?/g, '\n').split('\n');
  return (
    <pre className="code-view">
      {lines.map((line, i) => (
        <div key={i} className="code-line">
          <span className="code-ln">{i + 1}</span>
          <span>{line || ' '}</span>
        </div>
      ))}
    </pre>
  );
}
