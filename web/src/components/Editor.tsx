import { useEffect, useState } from 'react';
import {
  api,
  ENCODING_LABELS,
  LANGUAGE_LABELS,
  parseControlChars,
  type ByteEncoding,
  type RenderPreview,
  type Settings,
} from '../api';
import { SAMPLES } from '../samples';
import { LabelView, type ZoomMode } from './LabelView';
import { SettingsForm } from './SettingsForm';

const STORAGE_KEY = 'impressora.editor';

interface Props {
  settings: Settings;
  zoom: ZoomMode;
  pxPerMm: number;
  onSaved: (id: string) => void;
}

/** Cole ou escreva o código da etiqueta e veja o resultado enquanto digita. */
export function Editor({ settings, zoom, pxPerMm, onSaved }: Props) {
  const [code, setCode] = useState(() => localStorage.getItem(STORAGE_KEY) ?? SAMPLES.zpl);
  const [opts, setOpts] = useState<Settings>(settings);
  const [preview, setPreview] = useState<RenderPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [encoding, setEncoding] = useState<ByteEncoding>('utf8');

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, code);
    const timer = setTimeout(() => {
      api
        .render({ code: parseControlChars(code), encoding, ...opts })
        .then((r) => {
          setPreview(r);
          setError(null);
        })
        .catch((e: Error) => setError(e.message));
    }, 350);
    return () => clearTimeout(timer);
  }, [code, opts, encoding]);

  const save = async () => {
    setSaving(true);
    try {
      const job = await api.createJob({
        code: parseControlChars(code),
        encoding,
        source: 'editor',
        name: 'Editor',
        ...opts,
      });
      onSaved(job.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="editor">
      <div className="editor-left">
        <div className="editor-toolbar">
          <span className="muted small">Exemplos:</span>
          {(Object.keys(SAMPLES) as (keyof typeof SAMPLES)[]).map((k) => (
            <button
              key={k}
              className="button small"
              onClick={() => {
                setCode(SAMPLES[k]);
                setOpts({ ...opts, language: 'auto' });
              }}
            >
              {LANGUAGE_LABELS[k]}
            </button>
          ))}
        </div>
        <textarea
          className="code-input"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          spellCheck={false}
          aria-label="Código da etiqueta"
        />
        <p className="muted small">
          Caracteres de controle do PPLA: escreva <code>&lt;STX&gt;</code>, <code>&lt;SOH&gt;</code>{' '}
          ou <code>&lt;0x1B&gt;</code>. Os acentos dependem da codificação dos bytes: em UTF-8 sem{' '}
          <code>^CI28</code>, uma Zebra imprime os acentos errados, e a prévia mostra isso.
        </p>
        <SettingsForm value={opts} onChange={setOpts} compact />
        <label className="field">
          <span>Codificação dos bytes enviados</span>
          <select value={encoding} onChange={(e) => setEncoding(e.target.value as ByteEncoding)}>
            {(Object.keys(ENCODING_LABELS) as ByteEncoding[]).map((k) => (
              <option key={k} value={k}>
                {ENCODING_LABELS[k]}
              </option>
            ))}
          </select>
        </label>
        <button className="button primary" onClick={save} disabled={saving}>
          Imprimir (salvar no histórico)
        </button>
      </div>
      <div className="editor-right">
        {error && <p className="message error">{error}</p>}
        {preview && (
          <>
            <p className="muted small">
              Linguagem interpretada: {LANGUAGE_LABELS[preview.language]}
            </p>
            {preview.warnings.length > 0 && (
              <div className="warnings">
                <ul>
                  {preview.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
            {preview.pages.map((page, i) => (
              <LabelView
                key={i}
                src={page.png}
                {...page}
                zoom={zoom}
                pxPerMm={pxPerMm}
                caption={`${page.widthMm} × ${page.heightMm} mm · ${page.widthDots} × ${page.heightDots} pontos`}
              />
            ))}
          </>
        )}
      </div>
    </div>
  );
}
