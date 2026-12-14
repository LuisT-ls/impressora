import { LANGUAGE_LABELS, SOURCE_LABELS, type Job } from '../api';

const time = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

interface Props {
  jobs: Job[];
  selected: string | null;
  onSelect: (id: string) => void;
}

export function JobList({ jobs, selected, onSelect }: Props) {
  if (jobs.length === 0) {
    return (
      <div className="empty-list">
        <p>Nenhuma impressão ainda.</p>
        <p className="muted">Imprima na impressora virtual, envie pela API ou use o Editor.</p>
      </div>
    );
  }
  return (
    <ul className="job-list">
      {jobs.map((job) => {
        const page = job.pages[0];
        return (
          <li key={job.id}>
            <button
              className={job.id === selected ? 'job-item active' : 'job-item'}
              onClick={() => onSelect(job.id)}
            >
              <span className="job-title">{job.name || `Impressão ${job.id.slice(-6)}`}</span>
              <span className="job-meta">
                <span className={`badge lang-${job.language}`}>
                  {LANGUAGE_LABELS[job.language].split(' ')[0]}
                </span>
                <span className="badge">{SOURCE_LABELS[job.source]}</span>
                {job.warnings.length > 0 && (
                  <span className="badge warn" title={job.warnings.join('\n')}>
                    {job.warnings.length} aviso{job.warnings.length > 1 ? 's' : ''}
                  </span>
                )}
              </span>
              <span className="job-sub">
                {time(job.createdAt)}
                {page ? ` · ${page.widthMm} × ${page.heightMm} mm` : ' · sem etiquetas'}
                {job.pages.length > 1 ? ` · ${job.pages.length} etiquetas` : ''}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
