import { useEffect, useState } from 'react';
import { api, LANGUAGE_LABELS, SOURCE_LABELS, type Job, type Printer, type Settings } from '../api';
import { CodeView } from './CodeView';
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
  const [message, setMessage] = useState<string | null>(null);
  const [printers, setPrinters] = useState<Printer[] | null>(null);
  const [printer, setPrinter] = useState('');
  // Força o navegador a buscar o PNG novo depois de renderizar de novo.
  const version = `${job.settings.dpi}-${job.settings.language}-${job.settings.widthMm}-${job.settings.heightMm}-${job.language}`;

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
      setMessage(ok);
    } catch (error) {
      setMessage((error as Error).message);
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
      .catch((e: Error) => setMessage(`Não foi possível listar as impressoras: ${e.message}`));

  const changed = JSON.stringify(draft) !== JSON.stringify(job.settings);

  return (
    <div className="job-detail">
      <header className="detail-header">
        <div>
          <h2>{job.name || `Impressão ${job.id.slice(-6)}`}</h2>
          <p className="muted">
            {LANGUAGE_LABELS[job.language]} · {job.settings.dpi} dpi · {job.bytes} bytes ·{' '}
            {SOURCE_LABELS[job.source]}
            {job.client ? ` (${job.client})` : ''} ·{' '}
            {new Date(job.createdAt).toLocaleString('pt-BR')}
          </p>
        </div>
        <div className="actions">
          {job.links.pages[0] && (
            <a className="button" href={job.links.pages[0]} download={`${job.id}.png`}>
              Baixar PNG
            </a>
          )}
          <a className="button" href={job.links.raw}>
            Baixar código
          </a>
          <button
            className="button danger"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await api.remove(job.id);
                onDeleted();
              }, 'Apagada')
            }
          >
            Apagar
          </button>
        </div>
      </header>

      {job.warnings.length > 0 && (
        <div className="warnings" role="status">
          <strong>Avisos da interpretação</strong>
          <ul>
            {job.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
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
            caption={`${job.pages.length > 1 ? `Etiqueta ${i + 1} de ${job.pages.length} · ` : ''}${page.widthMm} × ${page.heightMm} mm · ${page.widthDots} × ${page.heightDots} pontos${page.copies > 1 ? ` · ${page.copies} cópias` : ''}`}
          />
        ))}
        {job.pages.length === 0 && (
          <p className="muted">Nenhuma etiqueta foi gerada com esses dados.</p>
        )}
      </div>

      <section className="panel">
        <h3>Ver com outra configuração</h3>
        <p className="muted small">
          O tamanho definido no próprio código (^PW/^LL, q/Q) tem prioridade sobre o tamanho padrão.
        </p>
        <SettingsForm value={draft} onChange={setDraft} compact />
        <button
          className="button primary"
          disabled={!changed || busy}
          onClick={() => run(() => api.rerender(job.id, draft), 'Renderizada de novo')}
        >
          Renderizar de novo
        </button>
      </section>

      <section className="panel">
        <h3>Imprimir de verdade</h3>
        <p className="muted small">
          Envia os bytes originais, sem conversão, para uma impressora instalada (ex.: a Argox no
          CUPS).
        </p>
        {printers === null ? (
          <button className="button" onClick={loadPrinters}>
            Listar impressoras
          </button>
        ) : printers.length === 0 ? (
          <p className="muted">Nenhuma impressora encontrada no CUPS.</p>
        ) : (
          <div className="inline-form">
            <select value={printer} onChange={(e) => setPrinter(e.target.value)}>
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
              Enviar
            </button>
          </div>
        )}
      </section>

      {message && <p className="message">{message}</p>}

      <section className="panel">
        <h3>Código recebido</h3>
        {code === null ? <p className="muted">Carregando…</p> : <CodeView code={code} />}
      </section>
    </div>
  );
}
