import { useEffect, useRef, useState } from 'react';

export type ZoomMode = 'fit' | 'real' | 'pixels';

interface Props {
  src: string;
  widthDots: number;
  heightDots: number;
  widthMm: number;
  heightMm: number;
  zoom: ZoomMode;
  /** Pixels de tela por milímetro no modo "tamanho real" (calibrável). */
  pxPerMm: number;
  caption?: string;
}

const RULER = 22;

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
  for (let mm = 0; mm <= lengthMm + 0.001; mm += step) {
    const pos = mm * scale;
    const major = mm % 10 === 0;
    const mid = mm % 5 === 0;
    const len = major ? 12 : mid ? 8 : 4;
    ticks.push(
      vertical ? (
        <line key={mm} x1={RULER - len} x2={RULER} y1={pos} y2={pos} />
      ) : (
        <line key={mm} y1={RULER - len} y2={RULER} x1={pos} x2={pos} />
      ),
    );
    if (major && mm > 0 && scale * 10 > 18) {
      ticks.push(
        vertical ? (
          <text key={`t${mm}`} x={2} y={pos - 2} className="ruler-label">
            {mm}
          </text>
        ) : (
          <text key={`t${mm}`} x={pos + 2} y={9} className="ruler-label">
            {mm}
          </text>
        ),
      );
    }
  }
  const size = lengthMm * scale;
  return (
    <svg
      className="ruler"
      width={vertical ? RULER : size}
      height={vertical ? size : RULER}
      aria-hidden="true"
    >
      {ticks}
    </svg>
  );
}

/** Mostra a etiqueta como papel, com réguas em milímetros. */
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
    const fitW = (available.w - RULER - 48) / props.widthMm;
    const fitH = (Math.max(available.h, 260) - RULER - 48) / props.heightMm;
    pxPerMm = Math.max(0.5, Math.min(fitW, fitH));
  }
  const w = props.widthMm * pxPerMm;
  const h = props.heightMm * pxPerMm;

  return (
    <div className="label-stage" ref={box}>
      <div
        className="label-grid"
        style={{ gridTemplateColumns: `${RULER}px ${w}px`, gridTemplateRows: `${RULER}px ${h}px` }}
      >
        <div className="ruler-corner">mm</div>
        <Ruler lengthMm={props.widthMm} scale={pxPerMm} />
        <Ruler lengthMm={props.heightMm} scale={pxPerMm} vertical />
        <img
          className="label-paper"
          src={props.src}
          width={w}
          height={h}
          alt={props.caption ?? 'Pré-visualização da etiqueta'}
          style={{ imageRendering: pxPerMm >= dotsPerMm ? 'pixelated' : 'auto' }}
          draggable={false}
        />
      </div>
      {props.caption && <p className="label-caption">{props.caption}</p>}
    </div>
  );
}
