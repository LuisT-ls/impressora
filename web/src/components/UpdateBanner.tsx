import { CircleArrowUp, X } from 'lucide-react';
import type { VersionInfo } from '../api';
import { ICON } from './icons';

interface Props {
  info: VersionInfo;
  onDismiss: () => void;
}

/** Aviso de versão nova, com o guia de atualização do sistema e o que mudou. */
export function UpdateBanner({ info, onDismiss }: Props) {
  return (
    <div className="update-banner" role="status">
      <CircleArrowUp {...ICON} />
      <p>
        Há uma versão nova da impressora virtual: <strong>{info.latest}</strong> (a sua é a{' '}
        {info.current}).
      </p>
      <a className="button" href={info.updateGuide} target="_blank" rel="noreferrer">
        Como atualizar
      </a>
      {info.releaseUrl && (
        <a className="button ghost" href={info.releaseUrl} target="_blank" rel="noreferrer">
          O que mudou
        </a>
      )}
      <button
        className="button icon ghost"
        aria-label="Fechar o aviso de versão nova"
        title="Não avisar mais desta versão"
        onClick={onDismiss}
      >
        <X {...ICON} />
      </button>
    </div>
  );
}
