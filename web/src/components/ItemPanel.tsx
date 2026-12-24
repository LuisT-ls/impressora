import { Code } from 'lucide-react';
import { useState } from 'react';
import { KIND_LABELS } from '../api';
import { fieldLimits, readField, writeField, type EditorItem, type FieldRef } from '../move';
import { ICON } from './icons';

interface Props {
  item: EditorItem;
  code: string;
  /** Troca um campo do item; devolve false se o valor não vale. */
  onField: (index: number, value: string) => boolean;
  /** Põe o item na posição escrita no código. */
  onPlace: (axis: 'x' | 'y', value: number) => boolean;
  onOpen: () => void;
}

/** Caixa de texto que aceita um rascunho inválido enquanto a pessoa digita. */
function Input({
  label,
  value,
  numeric,
  min,
  max,
  wide,
  onCommit,
}: {
  label: string;
  value: string;
  numeric: boolean;
  min?: number;
  max?: number;
  wide?: boolean;
  onCommit: (value: string) => boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? value;
  const invalid = draft !== null && draft !== value;
  return (
    <label className={wide ? 'field item-field-wide' : 'field'}>
      <span>{label}</span>
      <input
        type={numeric ? 'number' : 'text'}
        inputMode={numeric ? 'numeric' : undefined}
        min={min}
        max={max}
        value={shown}
        aria-invalid={invalid || undefined}
        title={invalid && numeric ? `Use um número de ${min} a ${max}` : undefined}
        onChange={(e) => {
          const v = e.target.value;
          setDraft(onCommit(v) || v === value ? null : v);
        }}
        onBlur={() => setDraft(null)}
        spellCheck={false}
      />
    </label>
  );
}

const fieldInput = (f: FieldRef) => f.type !== 'text';

/** Texto, tamanho e posição do item escolhido na prévia, para trocar sem mexer no código. */
export function ItemPanel({ item, code, onField, onPlace, onOpen }: Props) {
  const fields = item.source.fields ?? [];
  const x = item.source.coords.find((c) => c.axis === 'x');
  const y = item.source.coords.find((c) => c.axis === 'y');
  // No PPLA a posição é linha (de baixo para cima) e coluna.
  const ppla = item.source.coords.some((c) => c.digits);
  return (
    <section className="item-panel" aria-label="Item escolhido">
      <header>
        <h3>{KIND_LABELS[item.kind] ?? 'Item'}</h3>
        <button
          className="button ghost small"
          onClick={onOpen}
          title="Selecionar o comando no código"
        >
          <Code {...ICON} />
          Ver no código
        </button>
      </header>
      <div className="item-fields">
        {fields.map((f, i) =>
          f.type === 'text' ? (
            <Input
              key={`${f.key}-${i}`}
              label={f.label}
              value={readField(code, f)}
              numeric={false}
              wide
              onCommit={(v) => onField(i, v)}
            />
          ) : null,
        )}
        {[x, y].map(
          (c) =>
            c && (
              <Input
                key={c.axis}
                label={
                  ppla
                    ? c.axis === 'x'
                      ? 'Coluna'
                      : 'Linha (de baixo)'
                    : `Posição ${c.axis.toUpperCase()}`
                }
                value={String(c.value)}
                numeric
                min={0}
                max={c.digits ? 10 ** c.digits - 1 : 32000}
                onCommit={(v) => /^\d+$/.test(v) && onPlace(c.axis, Number(v))}
              />
            ),
        )}
        {fields.map((f, i) => {
          if (!fieldInput(f)) return null;
          const { min, max } = fieldLimits(f);
          return (
            <Input
              key={`${f.key}-${i}`}
              label={f.label}
              value={readField(code, f)}
              numeric
              min={min}
              max={max}
              onCommit={(v) => writeField(f, v) !== null && onField(i, v)}
            />
          );
        })}
      </div>
    </section>
  );
}
