import { TriangleAlert } from 'lucide-react';
import {
  formatSize,
  jobTitle,
  LANGUAGE_SHORT,
  renderVersion,
  SOURCE_LABELS,
  type Job,
} from '../api';

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

function time(iso: string) {
  const d = new Date(iso);
  const clock = d.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  if (sameDay(d, new Date())) return clock;
  return `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${clock.slice(0, 5)}`;
}

interface Props {
  jobs: Job[];
  selected: string | null;
  onSelect: (id: string) => void;
}

export function JobList({ jobs, selected, onSelect }: Props) {
  if (jobs.length === 0) {
    return (
      <div className="list-empty">
        <p>Nenhuma impressão ainda</p>
        <p className="muted">Cada etiqueta recebida aparece aqui, a mais recente em cima.</p>
      </div>
    );
  }
  return (
    <ul className="job-list">
      {jobs.map((job) => {
        const page = job.pages[0];
        const thumb = job.links.pages[0];
        return (
          <li key={job.id}>
            <button
              className={job.id === selected ? 'job-row active' : 'job-row'}
              aria-current={job.id === selected ? 'true' : undefined}
              onClick={() => onSelect(job.id)}
            >
              <span className="thumb" aria-hidden="true">
                {thumb && <img src={`${thumb}?v=${renderVersion(job)}`} alt="" loading="lazy" />}
              </span>
              <span className="job-text">
                <span className="job-line">
                  <span className="job-title">{jobTitle(job)}</span>
                  <span className="job-time">{time(job.createdAt)}</span>
                </span>
                <span className="job-line job-meta">
                  <span>
                    {LANGUAGE_SHORT[job.language]}
                    {page ? ` · ${formatSize(page.widthMm, page.heightMm)}` : ' · sem etiqueta'}
                    {job.pages.length > 1 ? ` · ${job.pages.length} etiquetas` : ''}
                  </span>
                  <span className="job-source">
                    {job.warnings.length > 0 && (
                      <span className="job-warn" title={job.warnings.join('\n')}>
                        <TriangleAlert size={12} strokeWidth={1.75} aria-hidden="true" />
                        {job.warnings.length}
                      </span>
                    )}
                    {SOURCE_LABELS[job.source]}
                  </span>
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
