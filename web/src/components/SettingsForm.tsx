import { LANGUAGE_LABELS, type LanguageSetting, type Settings } from '../api';

const DPIS = [152, 203, 300, 600] as const;

interface Props {
  value: Settings;
  onChange: (s: Settings) => void;
}

/** Linguagem, resolução e tamanho padrão da etiqueta. */
export function SettingsForm({ value, onChange }: Props) {
  return (
    <div className="settings-form">
      <label className="field">
        <span>Linguagem</span>
        <select
          value={value.language}
          onChange={(e) => onChange({ ...value, language: e.target.value as LanguageSetting })}
        >
          {Object.entries(LANGUAGE_LABELS).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Resolução</span>
        <select
          value={value.dpi}
          onChange={(e) => onChange({ ...value, dpi: Number(e.target.value) as Settings['dpi'] })}
        >
          {DPIS.map((d) => (
            <option key={d} value={d}>
              {d} dpi, {Math.round(d / 25.4)} pontos/mm
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Largura</span>
        <span className="unit-input">
          <input
            type="number"
            min={5}
            max={500}
            step={0.5}
            value={value.widthMm}
            onChange={(e) =>
              onChange({ ...value, widthMm: Number(e.target.value) || value.widthMm })
            }
          />
          <span className="unit">mm</span>
        </span>
      </label>
      <label className="field">
        <span>Altura</span>
        <span className="unit-input">
          <input
            type="number"
            min={5}
            max={2000}
            step={0.5}
            value={value.heightMm}
            onChange={(e) =>
              onChange({ ...value, heightMm: Number(e.target.value) || value.heightMm })
            }
          />
          <span className="unit">mm</span>
        </span>
      </label>
    </div>
  );
}
