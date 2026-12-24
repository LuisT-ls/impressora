import { FileUp, Printer, TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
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
import {
  byteOffsets,
  moveItem,
  placeItem,
  setField,
  toEditorItems,
  type EditorItem,
} from '../move';
import { SAMPLES } from '../samples';
import { ICON } from './icons';
import { ItemLayer } from './ItemLayer';
import { ItemPanel } from './ItemPanel';
import { LabelView, type ZoomMode } from './LabelView';
import { SettingsForm } from './SettingsForm';

const STORAGE_KEY = 'impressora.editor';
/** Mesmos valores do CSS do editor de código. */
const LINE_HEIGHT = 20;
const CODE_PADDING = 12;
/** Quantas mudanças feitas pela prévia dá para desfazer. */
const UNDO_LIMIT = 100;

interface Props {
  settings: Settings;
  zoom: ZoomMode;
  pxPerMm: number;
  onSaved: (id: string) => void;
}

interface Layout {
  code: string;
  pages: EditorItem[][];
}

/** Cole ou escreva o código da etiqueta e veja o resultado enquanto digita. */
export function Editor({ settings, zoom, pxPerMm, onSaved }: Props) {
  const [code, setCode] = useState(() => localStorage.getItem(STORAGE_KEY) ?? SAMPLES.zpl);
  const [opts, setOpts] = useState<Settings>(settings);
  const [preview, setPreview] = useState<RenderPreview | null>(null);
  /**
   * Itens de cada página com as posições no código. Valem para `code`: ao mover um item pela
   * prévia, o código e as posições mudam juntos, sem esperar a imagem nova.
   */
  const [layout, setLayout] = useState<Layout | null>(null);
  const codeRef = useRef(code);
  useEffect(() => {
    codeRef.current = code;
  }, [code]);
  /** Item escolhido na prévia (onde o comando começa no código). */
  const [selected, setSelected] = useState<number | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  /** Como estavam o código e os itens antes de cada mudança feita pela prévia. */
  const undo = useRef<Layout[]>([]);
  const textarea = useRef<HTMLTextAreaElement>(null);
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
          if (codeRef.current === code) {
            const map = byteOffsets(code, encoding);
            setLayout({ code, pages: r.pages.map((p) => toEditorItems(p.items, map)) });
          }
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

  // Só dá para mexer na prévia se as posições dos itens são do código que está no editor.
  const pages = layout?.code === code ? layout.pages : null;
  const selectedItem = pages?.flat().find((i) => i.source.start === selected);
  /** Linhas do código (de, até) do item escolhido, para destacar. */
  const selectedLines = useMemo(
    () =>
      selectedItem
        ? ([
            lineOf(code, selectedItem.source.start),
            lineOf(code, Math.max(selectedItem.source.start, selectedItem.source.end - 1)),
          ] as const)
        : null,
    [code, selectedItem],
  );

  const changeCode = (next: string) => {
    undo.current = [];
    setCode(next);
  };

  /** Mostra no código o comando do item escolhido. */
  const select = (item: EditorItem) => {
    setSelected(item.source.start);
    const el = textarea.current;
    if (!el) return;
    const line = lineOf(code, item.source.start);
    const top = line * LINE_HEIGHT;
    if (top < el.scrollTop || top + LINE_HEIGHT > el.scrollTop + el.clientHeight - CODE_PADDING) {
      el.scrollTop = Math.max(0, top - el.clientHeight / 3);
    }
  };

  /** Aplica uma troca feita pela prévia: código e posições dos itens mudam juntos. */
  const change = (
    item: EditorItem,
    edit: (items: EditorItem[]) => { code: string; items: EditorItem[] } | null,
  ): boolean => {
    const page = pages?.findIndex((p) => p.includes(item)) ?? -1;
    if (!pages || page < 0) return false;
    const changed = edit(pages[page]!);
    if (!changed) return false;
    undo.current = [...undo.current.slice(-UNDO_LIMIT + 1), { code, pages }];
    setLayout({ code: changed.code, pages: pages.map((p, i) => (i === page ? changed.items : p)) });
    setCode(changed.code);
    return true;
  };

  const move = (item: EditorItem, dx: number, dy: number) =>
    change(item, (items) => moveItem(code, items, item, dx, dy));

  /** Abre o comando no código, selecionado, para editar o texto, o tamanho etc. */
  const open = (item: EditorItem) => {
    const el = textarea.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(item.source.start, item.source.end);
  };

  const undoMove = () => {
    const previous = undo.current.pop();
    if (!previous) return;
    setLayout(previous);
    setCode(previous.code);
  };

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
                  changeCode(SAMPLES[k]);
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
              <span
                key={i}
                className={
                  selectedLines && i >= selectedLines[0] && i <= selectedLines[1]
                    ? 'active'
                    : undefined
                }
              >
                {i + 1}
              </span>
            ))}
          </div>
          {selectedLines && (
            <div
              className="code-highlight"
              aria-hidden="true"
              style={{
                top: CODE_PADDING + selectedLines[0] * LINE_HEIGHT - scrollTop,
                height: (selectedLines[1] - selectedLines[0] + 1) * LINE_HEIGHT,
              }}
            />
          )}
          <textarea
            ref={textarea}
            className="code-input"
            value={code}
            onChange={(e) => changeCode(e.target.value)}
            onScroll={(e) => {
              if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop;
              setScrollTop(e.currentTarget.scrollTop);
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

      <section
        className={selectedItem ? 'editor-preview with-item-panel' : 'editor-preview'}
        aria-live="polite"
      >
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
            overlay={
              pages?.[i]?.length
                ? (scale) => (
                    <ItemLayer
                      items={pages[i]!}
                      scale={scale}
                      src={page.png}
                      widthDots={page.widthDots}
                      heightDots={page.heightDots}
                      selected={selected}
                      onSelect={select}
                      onMove={move}
                      onOpen={open}
                      onUndo={undoMove}
                    />
                  )
                : undefined
            }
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
        {selectedItem && (
          <ItemPanel
            key={selectedItem.source.start}
            item={selectedItem}
            code={code}
            onField={(index, value) =>
              change(selectedItem, (items) => setField(code, items, selectedItem, index, value))
            }
            onPlace={(axis, value) =>
              change(selectedItem, (items) => placeItem(code, items, selectedItem, axis, value))
            }
            onOpen={() => open(selectedItem)}
          />
        )}
        {preview && preview.pages.some((p) => p.items.length > 0) && (
          <p className="hint preview-hint">
            Clique num item da etiqueta para trocar o texto, o tamanho ou a posição, ou arraste para
            mover: o código se atualiza sozinho. Com um item escolhido, as setas movem 1 ponto (com
            Shift, 10) e Ctrl+Z desfaz. Clique duas vezes para ir ao comando no código.
          </p>
        )}
        {preview && preview.pages.length === 0 && (
          <p className="muted empty-pages">Nenhuma etiqueta foi gerada com esse código.</p>
        )}
      </section>
    </div>
  );
}

/** Número da linha (a partir de 0) de uma posição no texto. */
function lineOf(text: string, index: number): number {
  let line = 0;
  for (let i = 0; i < index && i < text.length; i++) if (text[i] === '\n') line++;
  return line;
}
