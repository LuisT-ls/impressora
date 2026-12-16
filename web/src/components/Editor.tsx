import { FileUp, Printer, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  api,
  barcodeSummary,
  ENCODING_LABELS,
  formatSize,
  LANGUAGE_SHORT,
  parseControlChars,
  type ByteEncoding,
  type RenderPreview,
  type Settings,
} from '../api';
import { SAMPLES } from '../samples';
import { ICON } from './icons';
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
  const gutter = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  /** PDF ou imagem vai direto para o histórico, como se tivesse saído pelo driver. */
  const openFile = async (file: File) => {
    setSaving(true);
    try {
      const job = await api.uploadFile(file, opts);
      onSaved(job.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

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

  const lineCount = code.split('\n').length;

  return (
    <div className="editor">
      <section className="editor-source">
        <div className="editor-toolbar">
          <h2>Código</h2>
          <div className="segmented" role="group" aria-label="Carregar um exemplo">
            <span className="segmented-label">Exemplo</span>
            {(Object.keys(SAMPLES) as (keyof typeof SAMPLES)[]).map((k) => (
              <button
                key={k}
                onClick={() => {
                  setCode(SAMPLES[k]);
                  setOpts({ ...opts, language: 'auto' });
                }}
              >
                {LANGUAGE_SHORT[k]}
              </button>
            ))}
          </div>
        </div>
        <div className="code-editor">
          <div className="code-gutter" ref={gutter} aria-hidden="true">
            {Array.from({ length: lineCount }, (_, i) => (
              <span key={i}>{i + 1}</span>
            ))}
          </div>
          <textarea
            className="code-input"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onScroll={(e) => {
              if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop;
            }}
            spellCheck={false}
            wrap="off"
            aria-label="Código da etiqueta"
          />
        </div>
        <p className="hint">
          Caracteres de controle do PPLA: escreva <kbd>&lt;STX&gt;</kbd>, <kbd>&lt;SOH&gt;</kbd> ou{' '}
          <kbd>&lt;0x1B&gt;</kbd>. Os acentos dependem da codificação dos bytes: em UTF-8 sem{' '}
          <code>^CI28</code>, uma Zebra imprime os acentos errados, e a prévia mostra isso.
        </p>
        <div className="editor-options">
          <SettingsForm value={opts} onChange={setOpts} />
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
        </div>
        <div className="editor-submit">
          <button className="button primary" onClick={save} disabled={saving}>
            <Printer {...ICON} />
            Imprimir
          </button>
          <button
            className="button"
            onClick={() => fileInput.current?.click()}
            disabled={saving}
            title="Rótulo que sai pelo driver: PDF do rótulo personalizado ou PNG do editor de rótulos"
          >
            <FileUp {...ICON} />
            Abrir PDF ou imagem
          </button>
          <input
            ref={fileInput}
            type="file"
            hidden
            accept=".pdf,.png,.jpg,.jpeg,.bmp,application/pdf,image/png,image/jpeg,image/bmp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void openFile(file);
            }}
          />
          <span className="hint">
            Salva no histórico, como uma impressão recebida. No PDF e na imagem, largura e altura
            são as da etiqueta no rolo
          </span>
        </div>
      </section>

      <section className="editor-preview" aria-live="polite">
        {error && <p className="message error">{error}</p>}
        {preview && preview.warnings.length > 0 && (
          <div className="warnings">
            <TriangleAlert {...ICON} />
            <ul>
              {preview.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </div>
        )}
        {preview?.pages.map((page, i) => (
          <LabelView
            key={i}
            src={page.png}
            {...page}
            zoom={zoom}
            pxPerMm={pxPerMm}
            margins={page.marginsMm}
            tall
            caption={
              <>
                <span>{LANGUAGE_SHORT[preview.language]}</span>
                <span>{formatSize(page.widthMm, page.heightMm)}</span>
                <span>
                  {page.widthDots} × {page.heightDots} pontos
                </span>
                <span>{opts.dpi} dpi</span>
                {page.copies > 1 && <span>{page.copies} cópias</span>}
                {(() => {
                  const b = barcodeSummary(
                    page.barcodes,
                    preview.language === 'pdf' || preview.language === 'imagem',
                  );
                  return (
                    b && (
                      <span className={b.ok ? 'barcode-ok' : 'barcode-fail'} title={b.title}>
                        {b.text}
                      </span>
                    )
                  );
                })()}
              </>
            }
          />
        ))}
        {preview && preview.pages.length === 0 && (
          <p className="muted empty-pages">Nenhuma etiqueta foi gerada com esse código.</p>
        )}
      </section>
    </div>
  );
}
