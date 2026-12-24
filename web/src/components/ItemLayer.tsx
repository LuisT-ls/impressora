import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { movedValue, type EditorItem } from '../move';

interface Props {
  items: EditorItem[];
  /** Pixels de tela por ponto da etiqueta. */
  scale: number;
  /** A imagem da etiqueta, para o item "andar" junto com o ponteiro. */
  src: string;
  widthDots: number;
  heightDots: number;
  selected: number | null;
  onSelect: (item: EditorItem) => void;
  /** Move o item dx, dy pontos. Devolve false se o código não mudou. */
  onMove: (item: EditorItem, dx: number, dy: number) => boolean;
  /** Abre o comando do item no código. */
  onOpen: (item: EditorItem) => void;
  onUndo: () => void;
}

interface Drag {
  start: number;
  px: number;
  py: number;
  dx: number;
  dy: number;
}

const KIND_LABELS: Record<string, string> = {
  text: 'Texto',
  box: 'Caixa',
  ellipse: 'Elipse',
  diagonal: 'Linha diagonal',
  line: 'Linha',
  bitmap: 'Imagem',
  linear: 'Código de barras',
  matrix: 'Código 2D',
};

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** Posição escrita no código depois de mover, para mostrar enquanto arrasta. */
function positionText(item: EditorItem, dx: number, dy: number): string {
  const x = item.source.coords.find((c) => c.axis === 'x');
  const y = item.source.coords.find((c) => c.axis === 'y');
  return [x && `x ${movedValue(x, dx)}`, y && `y ${movedValue(y, dy)}`].filter(Boolean).join(' · ');
}

/**
 * Camada por cima da prévia: cada item da etiqueta pode ser escolhido, arrastado ou
 * movido com as setas, e o código é reescrito com a posição nova.
 */
export function ItemLayer(props: Props) {
  const { items, scale, selected } = props;
  const [drag, setDrag] = useState<Drag | null>(null);

  // Os menores por cima, para um texto dentro de uma moldura continuar alcançável.
  const ordered = [...items].sort((a, b) => b.width * b.height - a.width * a.height);
  const current = items.find((i) => i.source.start === selected) ?? null;

  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      props.onUndo();
      return;
    }
    if (!current) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      props.onOpen(current);
      return;
    }
    const arrow = ARROWS[e.key];
    if (!arrow) return;
    e.preventDefault();
    const step = e.shiftKey ? 10 : 1;
    props.onMove(current, arrow[0] * step, arrow[1] * step);
  };

  return (
    <div
      className="item-layer"
      tabIndex={0}
      onKeyDown={onKeyDown}
      aria-label="Itens da etiqueta: arraste para mover, setas movem 1 ponto"
    >
      {ordered.map((item) => {
        const key = item.source.start;
        const movable = item.source.coords.length > 0;
        const dragging = drag?.start === key ? drag : null;
        // Já andou (ou está andando): mostra o pedaço da imagem antiga no lugar novo.
        const ghost = dragging !== null || item.shift.x !== 0 || item.shift.y !== 0;
        const pointerMove = (e: PointerEvent) => {
          if (!dragging) return;
          const dx = Math.round((e.clientX - dragging.px) / scale);
          const dy = Math.round((e.clientY - dragging.py) / scale);
          if (dx !== dragging.dx || dy !== dragging.dy) setDrag({ ...dragging, dx, dy });
        };
        const pointerUp = () => {
          if (!dragging) return;
          // O código e a posição do item mudam juntos; a imagem nova chega depois.
          if (dragging.dx !== 0 || dragging.dy !== 0) props.onMove(item, dragging.dx, dragging.dy);
          setDrag(null);
        };
        const classes = ['item-box'];
        if (key === selected) classes.push('selected');
        if (!movable) classes.push('fixed');
        if (dragging) classes.push('dragging');
        else if (ghost) classes.push('moved');
        return (
          <div
            key={key}
            className={classes.join(' ')}
            title={`${KIND_LABELS[item.kind] ?? 'Item'}${movable ? ': arraste para mover; clique duas vezes para editar no código' : ': clique duas vezes para editar no código'}`}
            style={{
              left: item.x * scale,
              top: item.y * scale,
              width: Math.max(4, item.width * scale),
              height: Math.max(4, item.height * scale),
              transform: dragging
                ? `translate(${dragging.dx * scale}px, ${dragging.dy * scale}px)`
                : undefined,
              backgroundImage: ghost ? `url(${props.src})` : undefined,
              backgroundPosition: ghost
                ? `${-(item.x - item.shift.x) * scale}px ${-(item.y - item.shift.y) * scale}px`
                : undefined,
              backgroundSize: ghost
                ? `${props.widthDots * scale}px ${props.heightDots * scale}px`
                : undefined,
            }}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.preventDefault();
              (e.currentTarget.parentElement as HTMLElement).focus();
              props.onSelect(item);
              if (!movable) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              setDrag({ start: key, px: e.clientX, py: e.clientY, dx: 0, dy: 0 });
            }}
            onPointerMove={pointerMove}
            onPointerUp={pointerUp}
            onPointerCancel={() => setDrag(null)}
            onDoubleClick={() => props.onOpen(item)}
          >
            {dragging && (dragging.dx !== 0 || dragging.dy !== 0) && (
              <span className="item-badge">{positionText(item, dragging.dx, dragging.dy)}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
