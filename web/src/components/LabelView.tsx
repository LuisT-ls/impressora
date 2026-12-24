import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Sides } from '../api';

export type ZoomMode = 'fit' | 'real' | 'pixels';

interface Props {
  /** Sem imagem, mostra a etiqueta em branco esperando a impressão. */
  src?: string;
  widthDots: number;
  heightDots: number;
  widthMm: number;
  heightMm: number;
  zoom: ZoomMode;
  /** Pixels de tela por milímetro no modo "tamanho real" (calibrável). */
  pxPerMm: number;
  caption?: ReactNode;
  alt?: string;
  /** Ocupa mais altura (no Editor a prévia é a coluna inteira). */
  tall?: boolean;
  /** Papel em branco até cada borda, em mm; null se a etiqueta saiu em branco. */
  margins?: Sides | null;
  /** Camada por cima do papel (ex.: itens que podem ser arrastados), com pixels por ponto. */
  overlay?: (pxPerDot: number) => ReactNode;
}

const mm = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

function MarginsRow({ margins }: { margins: Sides | null }) {
  if (margins === null) {
    return <div className="caption-row caption-quiet">Nada impresso dentro da etiqueta</div>;
  }
  const sides: [keyof Sides, string][] = [
    ['top', 'em cima'],
    ['right', 'à direita'],
    ['bottom', 'embaixo'],
    ['left', 'à esquerda'],
  ];
  return (
    <div className="caption-row caption-quiet">
      <span className="caption-label">Margem livre:</span>
      {sides.map(([k, name]) => (
        <span key={k}>
          {mm.format(margins[k])} mm {name}
        </span>
      ))}
    </div>
  );
}

const RULER = 24;
const SLOT = 24;
const SAFETY = 8;

function Ruler({
  lengthMm,
  scale,
  vertical,
}: {
  lengthMm: number;
  scale: number;
  vertical?: boolean;
}) {
  const ticks = [];
  const step = scale < 1.5 ? 5 : 1;
  const labelEvery = scale * 10 > 22 ? 10 : 20;
  for (let mm = 0; mm <= lengthMm + 0.001; mm += step) {
    const pos = Math.round(mm * scale) + 0.5;
    const major = mm % 10 === 0;
    const len = major ? 10 : mm % 5 === 0 ? 6 : 3;
    ticks.push(
      vertical ? (
        <line key={mm} x1={RULER - len} x2={RULER} y1={pos} y2={pos} />
      ) : (
        <line key={mm} y1={0} y2={len} x1={pos} x2={pos} />
      ),
    );
    if (major && mm > 0 && mm % labelEvery === 0) {
      ticks.push(
        vertical ? (
          <text key={`t${mm}`} x={RULER - 13} y={pos + 3} textAnchor="end">
            {mm}
          </text>
        ) : (
          <text key={`t${mm}`} x={pos} y={RULER - 4} textAnchor="middle">
            {mm}
          </text>
        ),
      );
    }
  }
  const size = Math.ceil(lengthMm * scale) + 1;
  return (
    <svg
      className={vertical ? 'ruler ruler-v' : 'ruler ruler-h'}
      width={vertical ? RULER : size}
      height={vertical ? size : RULER}
      aria-hidden="true"
    >
      {ticks}
    </svg>
  );
}

/**
 * A etiqueta saindo da impressora: o papel no liner, abaixo da barra de corte,
 * com réguas em milímetros a partir do canto de origem.
 */
export function LabelView(props: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState({ w: 600, h: 400 });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      if (entry) setAvailable({ w: entry.contentRect.width, h: entry.contentRect.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const dotsPerMm = props.widthDots / props.widthMm;
  let pxPerMm: number;
  if (props.zoom === 'real') pxPerMm = props.pxPerMm;
  else if (props.zoom === 'pixels') pxPerMm = dotsPerMm;
  else {
    // O liner (2 mm de cada lado) entra na conta para a etiqueta caber inteira.
    const fitW = (available.w - RULER - SAFETY) / (props.widthMm + 4);
    const fitH = (available.h - RULER - SLOT - SAFETY) / (props.heightMm + 4);
    pxPerMm = Math.max(0.5, Math.min(fitW, fitH));
  }
  const w = Math.round(props.widthMm * pxPerMm);
  const h = Math.round(props.heightMm * pxPerMm);
  const liner = Math.round(Math.min(16, Math.max(6, 2 * pxPerMm)));
  const corner = Math.max(2, Math.min(8, pxPerMm));

  return (
    <figure className={`stage stage-${props.zoom}${props.tall ? ' stage-tall' : ''}`}>
      <div className="stage-scroll" ref={box}>
        <div
          className="feed"
          style={{
            gridTemplateColumns: `${RULER}px ${liner}px ${w}px ${liner}px`,
            gridTemplateRows: `${SLOT}px ${liner}px ${h}px ${liner}px ${RULER}px`,
          }}
        >
          <div className="slot" aria-hidden="true" />
          <div className="liner" style={{ borderRadius: corner + 2 }} aria-hidden="true" />
          {props.src ? (
            <img
              className="paper"
              src={props.src}
              width={w}
              height={h}
              alt={props.alt ?? 'Pré-visualização da etiqueta'}
              style={{
                imageRendering: pxPerMm >= dotsPerMm ? 'pixelated' : 'auto',
                borderRadius: corner,
              }}
              draggable={false}
            />
          ) : (
            <div className="paper paper-blank" style={{ borderRadius: corner }} />
          )}
          {props.overlay && (
            <div className="paper-overlay" style={{ width: w, height: h }}>
              {props.overlay(w / props.widthDots)}
            </div>
          )}
          <div className="ruler-v-cell">
            <Ruler lengthMm={props.heightMm} scale={pxPerMm} vertical />
          </div>
          <div className="ruler-h-cell">
            <Ruler lengthMm={props.widthMm} scale={pxPerMm} />
          </div>
          <span className="ruler-unit">mm</span>
        </div>
      </div>
      {(props.caption || props.margins !== undefined) && (
        <figcaption className="stage-caption">
          {props.caption && <div className="caption-row">{props.caption}</div>}
          {props.margins !== undefined && <MarginsRow margins={props.margins} />}
        </figcaption>
      )}
    </figure>
  );
}
