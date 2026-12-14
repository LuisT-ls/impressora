import { Download, FileCode, Printer, RefreshCw, Trash2, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  api,
  formatSize,
  jobTitle,
  LANGUAGE_LABELS,
  renderVersion,
  SOURCE_LABELS,
  type Job,
  type Printer as PrinterInfo,
  type Settings,
} from '../api';
import { CodeView } from './CodeView';
import { ICON } from './icons';
import { LabelView, type ZoomMode } from './LabelView';
import { SettingsForm } from './SettingsForm';

interface Props {
  job: Job;
  zoom: ZoomMode;
  pxPerMm: number;
  onDeleted: () => void;
}

export function JobDetail({ job, zoom, pxPerMm, onDeleted }: Props) {
  const [code, setCode] = useState<string | null>(null);
  const [draft, setDraft] = useState<Settings>(job.settings);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [printers, setPrinters] = useState<PrinterInfo[] | null>(null);
  const [printer, setPrinter] = useState('');
  const version = renderVersion(job);

  // O componente é recriado a cada impressão selecionada (key = id), então só busca o código.
  useEffect(() => {
    api
      .job(job.id)
      .then((r) => setCode(r.code))
      .catch(() => setCode(''));
  }, [job.id]);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await fn();
      setMessage({ text: ok });
    } catch (error) {
      setMessage({ text: (error as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  };

  const loadPrinters = () =>
    api
      .printers()
      .then((r) => {
        setPrinters(r.printers);
        setPrinter(r.printers.find((p) => p.isDefault)?.name ?? r.printers[0]?.name ?? '');
      })
      .catch((e: Error) =>
        setMessage({ text: `Não foi possível listar as impressoras: ${e.message}`, error: true }),
      );

  const changed = JSON.stringify(draft) !== JSON.stringify(job.settings);
  const total = job.pages.length;

  return (
    <article className="job-detail">
      <header className="detail-header">
        <div className="detail-heading">
          <h2>{jobTitle(job)}</h2>
          <p className="meta">
            <span>{LANGUAGE_LABELS[job.language]}</span>
            <span>{job.bytes.toLocaleString('pt-BR')} bytes</span>
            <span>
              {SOURCE_LABELS[job.source]}
              {job.client ? ` ${job.client}` : ''}
            </span>
            <span>{new Date(job.createdAt).toLocaleString('pt-BR')}</span>
          </p>
        </div>
        <div className="actions">
          {job.links.pages[0] && (
            <a className="button" href={job.links.pages[0]} download={`${job.id}.png`}>
              <Download {...ICON} />
              PNG
            </a>
          )}
          <a className="button" href={job.links.raw}>
            <FileCode {...ICON} />
            Código
          </a>
          <button
            className="button ghost danger"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await api.remove(job.id);
                onDeleted();
              }, 'Apagada')
            }
          >
            <Trash2 {...ICON} />
            Apagar
          </button>
        </div>
      </header>

      {job.warnings.length > 0 && (
        <div className="warnings" role="status">
          <TriangleAlert {...ICON} />
          <div>
            <p>
              {job.warnings.length === 1
                ? '1 comando não foi interpretado'
                : `${job.warnings.length} comandos não foram interpretados`}
            </p>
            <ul>
              {job.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <div className="pages">
        {job.pages.map((page, i) => (
          <LabelView
            key={`${i}-${version}`}
            src={`${job.links.pages[i]}?v=${version}`}
            {...page}
            zoom={zoom}
            pxPerMm={pxPerMm}
            alt={`Etiqueta ${i + 1} de ${jobTitle(job)}`}
            caption={
              <>
                {total > 1 && (
                  <span>
                    Etiqueta {i + 1} de {total}
                  </span>
                )}
                <span>{formatSize(page.widthMm, page.heightMm)}</span>
                <span>
                  {page.widthDots} × {page.heightDots} pontos
                </span>
                <span>{job.settings.dpi} dpi</span>
                {page.copies > 1 && <span>{page.copies} cópias</span>}
              </>
            }
          />
        ))}
        {total === 0 && (
          <p className="muted empty-pages">Nenhuma etiqueta foi gerada com esses dados.</p>
        )}
      </div>

      {message && (
        <p className={message.error ? 'message error' : 'message'} role="status">
          {message.text}
        </p>
      )}

      <div className="panels">
        <section className="panel">
          <h3>Ver com outra configuração</h3>
          <p className="hint">
            O tamanho definido no próprio código (^PW e ^LL, q e Q) tem prioridade sobre o tamanho
            padrão.
          </p>
          <SettingsForm value={draft} onChange={setDraft} />
          <div className="panel-actions">
            <button
              className="button"
              disabled={!changed || busy}
              onClick={() => run(() => api.rerender(job.id, draft), 'Renderizada de novo')}
            >
              <RefreshCw {...ICON} />
              Renderizar de novo
            </button>
          </div>
        </section>

        <section className="panel">
          <h3>Imprimir de verdade</h3>
          <p className="hint">
            Envia os bytes originais, sem conversão, para uma impressora instalada, como a Argox no
            CUPS.
          </p>
          {printers === null ? (
            <div className="panel-actions">
              <button className="button" onClick={loadPrinters}>
                <Printer {...ICON} />
                Listar impressoras
              </button>
            </div>
          ) : printers.length === 0 ? (
            <p className="muted">Nenhuma impressora encontrada no CUPS.</p>
          ) : (
            <div className="inline-form">
              <select
                value={printer}
                onChange={(e) => setPrinter(e.target.value)}
                aria-label="Impressora"
              >
                {printers.map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.name} ({p.status})
                  </option>
                ))}
              </select>
              <button
                className="button"
                disabled={!printer || busy}
                onClick={() => run(() => api.forward(job.id, printer), `Enviada para ${printer}`)}
              >
                <Printer {...ICON} />
                Enviar
              </button>
            </div>
          )}
        </section>
      </div>

      <section className="panel code-panel">
        <div className="panel-head">
          <h3>Código recebido</h3>
          <span className="meta">{job.bytes.toLocaleString('pt-BR')} bytes</span>
        </div>
        {code === null ? <p className="muted">Carregando…</p> : <CodeView code={code} />}
      </section>
    </article>
  );
}
