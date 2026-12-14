import { useCallback, useEffect, useRef, useState } from 'react';
import { api, subscribe, type Job, type Settings } from './api';
import { Editor } from './components/Editor';
import { JobDetail } from './components/JobDetail';
import { JobList } from './components/JobList';
import type { ZoomMode } from './components/LabelView';
import { SettingsForm } from './components/SettingsForm';

const CSS_PX_PER_MM = 96 / 25.4;
const CALIBRATION_KEY = 'impressora.calibracao';

export function App() {
  const [tab, setTab] = useState<'jobs' | 'editor'>('jobs');
  const [jobs, setJobs] = useState<Job[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [rawPort, setRawPort] = useState<number | null>(null);
  const [online, setOnline] = useState(false);
  const [zoom, setZoom] = useState<ZoomMode>('fit');
  const [calibration, setCalibration] = useState(
    () => Number(localStorage.getItem(CALIBRATION_KEY)) || 1,
  );
  const [showSettings, setShowSettings] = useState(false);
  const [follow, setFollow] = useState(true);
  const followRef = useRef(follow);
  useEffect(() => {
    followRef.current = follow;
  }, [follow]);

  const load = useCallback(() => {
    api.jobs().then((list) => {
      setJobs(list);
      setSelected((cur) => cur ?? list[0]?.id ?? null);
    });
    api.settings().then(setSettings);
    api.health().then((h) => setRawPort(h.rawPort));
  }, []);

  useEffect(() => {
    load();
    return subscribe({
      added: (job) => {
        setJobs((cur) => [job, ...cur.filter((j) => j.id !== job.id)]);
        if (followRef.current) {
          setSelected(job.id);
          setTab('jobs');
        }
      },
      updated: (job) => setJobs((cur) => cur.map((j) => (j.id === job.id ? job : j))),
      removed: (id) => setJobs((cur) => cur.filter((j) => j.id !== id)),
      cleared: () => setJobs([]),
      connection: (ok) => {
        setOnline(ok);
        if (ok) load();
      },
    });
  }, [load]);

  useEffect(() => localStorage.setItem(CALIBRATION_KEY, String(calibration)), [calibration]);

  const saveSettings = async (s: Settings) => {
    setSettings(s);
    setSettings(await api.saveSettings(s));
  };

  const job = jobs.find((j) => j.id === selected) ?? null;
  const pxPerMm = CSS_PX_PER_MM * calibration;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo" aria-hidden="true" />
          <div>
            <h1>Impressora Virtual de Etiquetas</h1>
            <p className="muted small">
              <span className={online ? 'dot on' : 'dot'} />
              {online ? 'Conectado' : 'Sem conexão com o servidor'}
              {rawPort ? ` · recebendo na porta ${rawPort}` : ''}
              {settings
                ? ` · ${settings.dpi} dpi · padrão ${settings.widthMm} × ${settings.heightMm} mm`
                : ''}
            </p>
          </div>
        </div>
        <nav className="tabs">
          <button className={tab === 'jobs' ? 'tab active' : 'tab'} onClick={() => setTab('jobs')}>
            Impressões ({jobs.length})
          </button>
          <button
            className={tab === 'editor' ? 'tab active' : 'tab'}
            onClick={() => setTab('editor')}
          >
            Editor
          </button>
        </nav>
        <div className="zoom">
          <span className="muted small">Visualização</span>
          <div className="segmented">
            {(
              [
                ['fit', 'Ajustar'],
                ['real', 'Tamanho real'],
                ['pixels', '1 ponto = 1 pixel'],
              ] as const
            ).map(([k, label]) => (
              <button key={k} className={zoom === k ? 'active' : ''} onClick={() => setZoom(k)}>
                {label}
              </button>
            ))}
          </div>
          <button className="button small" onClick={() => setShowSettings((v) => !v)}>
            Configurar
          </button>
        </div>
      </header>

      {showSettings && settings && (
        <section className="settings-drawer">
          <div>
            <h3>Impressora virtual</h3>
            <p className="muted small">
              Vale para o que chega pela porta {rawPort ?? 9100} e pela API sem opções. O tamanho
              definido no código tem prioridade.
            </p>
            <SettingsForm value={settings} onChange={saveSettings} />
            <label className="check">
              <input
                type="checkbox"
                checked={follow}
                onChange={(e) => setFollow(e.target.checked)}
              />
              Abrir automaticamente cada nova impressão
            </label>
          </div>
          <div>
            <h3>Calibrar o tamanho real</h3>
            <p className="muted small">
              Encoste um cartão de crédito (85,6 mm) na tela e ajuste até a barra ter a mesma
              largura.
            </p>
            <div className="calibration-bar" style={{ width: 85.6 * pxPerMm }} />
            <input
              type="range"
              min={0.6}
              max={1.6}
              step={0.005}
              value={calibration}
              onChange={(e) => setCalibration(Number(e.target.value))}
              aria-label="Fator de calibração"
            />
            <span className="muted small"> fator {calibration.toFixed(3)}</span>
          </div>
        </section>
      )}

      {tab === 'jobs' ? (
        <main className="layout">
          <aside className="sidebar">
            <div className="sidebar-header">
              <strong>Histórico</strong>
              {jobs.length > 0 && (
                <button
                  className="button small"
                  onClick={() => {
                    if (confirm('Apagar todas as impressões?')) void api.clear();
                  }}
                >
                  Limpar
                </button>
              )}
            </div>
            <JobList jobs={jobs} selected={selected} onSelect={setSelected} />
          </aside>
          <section className="content">
            {job ? (
              <JobDetail
                job={job}
                zoom={zoom}
                pxPerMm={pxPerMm}
                onDeleted={() => setSelected(null)}
              />
            ) : (
              <div className="welcome">
                <h2>Pronto para receber impressões</h2>
                <p>Envie uma etiqueta de qualquer um destes jeitos:</p>
                <ul>
                  <li>
                    Imprima na fila <strong>Etiquetas-Virtual</strong> do CUPS (ou do
                    Wine/OneHealth).
                  </li>
                  <li>
                    Mande os bytes para a porta TCP <code>{rawPort ?? 9100}</code>.
                  </li>
                  <li>
                    Use a API: <code>POST /api/jobs</code> com{' '}
                    <code>{'{"code": "^XA...^XZ"}'}</code>.
                  </li>
                  <li>
                    Peça para a IA usar a ferramenta <code>imprimir_etiqueta</code> (MCP).
                  </li>
                  <li>Ou escreva o código na aba Editor.</li>
                </ul>
              </div>
            )}
          </section>
        </main>
      ) : (
        settings && (
          <Editor
            settings={settings}
            zoom={zoom}
            pxPerMm={pxPerMm}
            onSaved={(id) => {
              setSelected(id);
              setTab('jobs');
            }}
          />
        )
      )}
    </div>
  );
}
