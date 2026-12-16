import { Grid3x3, Maximize2, Ruler, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, formatSize, subscribe, type Job, type Settings, type VersionInfo } from './api';
import { Editor } from './components/Editor';
import { ICON } from './components/icons';
import { JobDetail } from './components/JobDetail';
import { JobList } from './components/JobList';
import { LabelView, type ZoomMode } from './components/LabelView';
import { SettingsForm } from './components/SettingsForm';
import { UpdateBanner } from './components/UpdateBanner';

const CSS_PX_PER_MM = 96 / 25.4;
const CALIBRATION_KEY = 'impressora.calibracao';
/** Versão nova cujo aviso a pessoa fechou (não avisa de novo dela). */
const HIDDEN_VERSION_KEY = 'impressora.versaoIgnorada';
/** Cartão de crédito ISO/IEC 7810 ID-1: a régua que todo mundo tem na carteira. */
const CARD_MM = { w: 85.6, h: 53.98, r: 3.18 };

const ZOOMS = [
  ['fit', 'Ajustar', Maximize2],
  ['real', 'Tamanho real', Ruler],
  ['pixels', '1 ponto = 1 pixel', Grid3x3],
] as const;

function Logo() {
  return (
    <svg className="logo" viewBox="0 0 20 20" aria-hidden="true">
      <rect x="2.75" y="3.75" width="14.5" height="12.5" rx="2" fill="none" />
      <path d="M6 7v6M8.5 7v6M10 7v6M12.5 7v6M14 7v6" />
    </svg>
  );
}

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
  const [version, setVersion] = useState<VersionInfo | null>(null);
  const [hiddenVersion, setHiddenVersion] = useState(() =>
    localStorage.getItem(HIDDEN_VERSION_KEY),
  );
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

  useEffect(() => {
    api.version().then(setVersion, () => {});
  }, []);
  const showUpdate = version?.newer === true && version.latest !== hiddenVersion;
  const hideUpdate = () => {
    if (!version?.latest) return;
    localStorage.setItem(HIDDEN_VERSION_KEY, version.latest);
    setHiddenVersion(version.latest);
  };

  const saveSettings = async (s: Settings) => {
    setSettings(s);
    setSettings(await api.saveSettings(s));
  };

  const job = jobs.find((j) => j.id === selected) ?? null;
  const pxPerMm = CSS_PX_PER_MM * calibration;
  const port = rawPort ?? 9100;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <Logo />
          <h1>Impressora Virtual</h1>
        </div>

        <nav className="tabs" aria-label="Seções">
          <button
            className={tab === 'jobs' ? 'tab active' : 'tab'}
            aria-current={tab === 'jobs' ? 'page' : undefined}
            onClick={() => setTab('jobs')}
          >
            Impressões
            <span className="count">{jobs.length}</span>
          </button>
          <button
            className={tab === 'editor' ? 'tab active' : 'tab'}
            aria-current={tab === 'editor' ? 'page' : undefined}
            onClick={() => setTab('editor')}
          >
            Editor
          </button>
        </nav>

        <p className={online ? 'status on' : 'status'} role="status">
          <span className="led" aria-hidden="true" />
          {online ? (
            <>
              <span>Recebendo na porta {port}</span>
              {settings && (
                <span className="status-extra">
                  {settings.dpi} dpi · {formatSize(settings.widthMm, settings.heightMm)}
                </span>
              )}
            </>
          ) : (
            <span>Sem conexão com o servidor</span>
          )}
        </p>

        <div className="toolbar">
          <div className="segmented" role="group" aria-label="Escala da etiqueta">
            {ZOOMS.map(([k, label, Icon]) => (
              <button
                key={k}
                className={zoom === k ? 'active' : ''}
                aria-pressed={zoom === k}
                title={label}
                onClick={() => setZoom(k)}
              >
                <Icon {...ICON} />
                <span className="segmented-text">{label}</span>
              </button>
            ))}
          </div>
          <button
            className={showSettings ? 'button icon active' : 'button icon'}
            aria-expanded={showSettings}
            aria-label="Configurar a impressora virtual"
            title="Configurar"
            onClick={() => setShowSettings((v) => !v)}
          >
            <SlidersHorizontal {...ICON} />
          </button>
        </div>
      </header>

      {(showUpdate || (showSettings && settings)) && (
        <div className="sheets">
          {showUpdate && <UpdateBanner info={version} onDismiss={hideUpdate} />}
          {showSettings && settings && (
            <section className="settings-sheet" aria-label="Configuração">
              <div className="sheet-block">
                <h3>Impressora virtual</h3>
                <p className="hint">
                  Vale para o que chega pela porta {port} e pela API sem opções. O tamanho definido
                  no código tem prioridade.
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
              <div className="sheet-block">
                <h3>Calibrar o tamanho real</h3>
                <p className="hint">
                  Encoste um cartão de crédito na tela e ajuste até o contorno ter o mesmo tamanho.
                </p>
                <div
                  className="card-outline"
                  style={{
                    width: CARD_MM.w * pxPerMm,
                    height: CARD_MM.h * pxPerMm,
                    borderRadius: CARD_MM.r * pxPerMm,
                  }}
                >
                  <span>85,6 × 54 mm</span>
                </div>
                <div className="range">
                  <input
                    type="range"
                    min={0.6}
                    max={1.6}
                    step={0.005}
                    value={calibration}
                    onChange={(e) => setCalibration(Number(e.target.value))}
                    aria-label="Fator de calibração"
                  />
                  <span className="meta">{calibration.toFixed(3).replace('.', ',')}×</span>
                </div>
              </div>
              <button
                className="button icon ghost sheet-close"
                aria-label="Fechar"
                onClick={() => setShowSettings(false)}
              >
                <X {...ICON} />
              </button>
            </section>
          )}
        </div>
      )}

      {tab === 'jobs' ? (
        <main className="layout">
          <aside className="sidebar" aria-label="Histórico">
            <div className="sidebar-header">
              <h2>Histórico</h2>
              {jobs.length > 0 && (
                <button
                  className="button ghost small"
                  onClick={() => {
                    if (confirm('Apagar todas as impressões?')) void api.clear();
                  }}
                >
                  <Trash2 {...ICON} />
                  Limpar
                </button>
              )}
            </div>
            <JobList jobs={jobs} selected={selected} onSelect={setSelected} />
          </aside>
          <section className="content">
            {job ? (
              <JobDetail
                key={job.id}
                job={job}
                zoom={zoom}
                pxPerMm={pxPerMm}
                onDeleted={() => setSelected(null)}
              />
            ) : (
              <div className="welcome">
                <header>
                  <h2>Pronto para receber impressões</h2>
                  <p className="hint">
                    Cada etiqueta enviada sai aqui, no tamanho e na resolução da impressora.
                  </p>
                </header>
                {settings && (
                  <LabelView
                    widthMm={settings.widthMm}
                    heightMm={settings.heightMm}
                    widthDots={Math.round((settings.widthMm * settings.dpi) / 25.4)}
                    heightDots={Math.round((settings.heightMm * settings.dpi) / 25.4)}
                    zoom={zoom}
                    pxPerMm={pxPerMm}
                    caption={
                      <>
                        <span>Aguardando</span>
                        <span>{formatSize(settings.widthMm, settings.heightMm)}</span>
                        <span>{settings.dpi} dpi</span>
                      </>
                    }
                  />
                )}
                <dl className="routes">
                  <div>
                    <dt>Impressora do sistema, para qualquer programa</dt>
                    <dd>Etiquetas-Virtual</dd>
                  </div>
                  <div>
                    <dt>Porta TCP, bytes crus</dt>
                    <dd>{port}</dd>
                  </div>
                  <div>
                    <dt>API</dt>
                    <dd>POST /api/jobs</dd>
                  </div>
                  <div>
                    <dt>IA, pelo MCP</dt>
                    <dd>imprimir_etiqueta</dd>
                  </div>
                  <div>
                    <dt>Código escrito à mão</dt>
                    <dd>
                      <button className="link" onClick={() => setTab('editor')}>
                        Abrir o Editor
                      </button>
                    </dd>
                  </div>
                </dl>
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
