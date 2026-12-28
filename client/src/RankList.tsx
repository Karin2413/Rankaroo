import { startTransition, useRef, useState, ViewTransition, type PointerEvent as ReactPointerEvent } from 'react';
import type { PlayerView } from '../../shared/protocol.ts';
import { Avatar } from './Avatar.tsx';
import { Medal } from './Medal.tsx';
import { buzz } from './ui.tsx';

/** How far a finger has to travel before a press on the handle becomes a drag. */
const DRAG_THRESHOLD = 6;

interface Drag {
  id: string;
  pointer: number;
  startY: number;
  dy: number;
  from: number;
  over: number;
  rowHeight: number;
  active: boolean;
}

/**
 * The ranking. Rows move by dragging their handle (only the handle, so scrolling never reorders
 * by accident) or with the up and down buttons, which also serve keyboards and screen readers.
 */
export function RankList({ order, players, onChange, me, disabled = false }: {
  order: string[];
  players: Map<string, PlayerView>;
  onChange: (order: string[]) => void;
  /** Your own id, so your row is marked: you rank yourself too. */
  me?: string;
  disabled?: boolean;
}) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const [said, setSaid] = useState('');
  const list = useRef<HTMLOListElement>(null);
  const n = order.length;

  const announce = (id: string, to: number) => setSaid(`${players.get(id)?.name} moved to ${to + 1} of ${n}`);

  const move = (from: number, to: number) => {
    if (disabled || to < 0 || to >= n || to === from) return;
    const next = [...order];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item!);
    buzz();
    announce(item!, to);
    // A transition, so the rows glide to their new places.
    startTransition(() => onChange(next));
  };

  const down = (e: ReactPointerEvent, id: string, index: number) => {
    if (disabled || e.button > 0) return;
    const row = (e.currentTarget as HTMLElement).closest('li')!;
    const gap = parseFloat(getComputedStyle(list.current!).rowGap) || 0;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ id, pointer: e.pointerId, startY: e.clientY, dy: 0, from: index, over: index, rowHeight: row.offsetHeight + gap, active: false });
  };
  const moveDrag = (e: ReactPointerEvent) => {
    if (!drag || e.pointerId !== drag.pointer) return;
    const dy = e.clientY - drag.startY;
    if (!drag.active && Math.abs(dy) < DRAG_THRESHOLD) return;
    const over = Math.max(0, Math.min(n - 1, drag.from + Math.round(dy / drag.rowHeight)));
    if (over !== drag.over) buzz(5);
    setDrag({ ...drag, dy, over, active: true });
  };
  const up = (e: ReactPointerEvent) => {
    if (!drag || e.pointerId !== drag.pointer) return;
    const { from, over, id, active } = drag;
    setDrag(null);
    if (!active || from === over) return;
    const next = [...order];
    next.splice(from, 1);
    next.splice(over, 0, id);
    buzz(12);
    announce(id, over);
    onChange(next); // No transition: the row is already where the finger left it.
  };

  /** While dragging, the other rows make room for the dragged one. */
  /** The place a row would get if it were dropped now. */
  const shownPlace = (index: number) => {
    if (!drag?.active) return index + 1;
    if (index === drag.from) return drag.over + 1;
    return index + 1 + Math.sign(offset(index) / drag.rowHeight);
  };
  const offset = (index: number) => {
    if (!drag?.active) return 0;
    if (index === drag.from) return drag.dy;
    if (drag.from < drag.over && index > drag.from && index <= drag.over) return -drag.rowHeight;
    if (drag.from > drag.over && index < drag.from && index >= drag.over) return drag.rowHeight;
    return 0;
  };

  return (
    <>
      <ol ref={list} className="rank-list" aria-label="Your ranking, most likely first">
        {order.map((id, i) => {
          const p = players.get(id);
          const dragging = drag?.active && drag.id === id;
          return (
            <ViewTransition key={id} update={drag ? 'none' : 'reorder'} default="none">
              <li
                className={`rank-item${dragging ? ' dragging' : drag?.active ? ' moving' : ''}`}
                style={{ transform: offset(i) ? `translateY(${offset(i)}px)${dragging ? ' scale(1.03) rotate(-1.5deg)' : ''}` : undefined }}
              >
                <Medal place={shownPlace(i)} size={36} />
                <Avatar avatar={p?.avatar ?? '0-0-0-0'} size={38} />
                <span className="rank-name">
                  <span className="sr-only">{i + 1}. </span>{p?.name ?? 'Someone'}
                  {id === me && <> <span className="you-tag">you</span></>}
                </span>
                <button type="button" className="tool" aria-label={`Move ${p?.name} up`} aria-disabled={i === 0 || disabled || undefined} onClick={() => move(i, i - 1)}>▲</button>
                <button type="button" className="tool" aria-label={`Move ${p?.name} down`} aria-disabled={i === n - 1 || disabled || undefined} onClick={() => move(i, i + 1)}>▼</button>
                <span
                  className="grip"
                  aria-hidden="true"
                  onPointerDown={(e) => down(e, id, i)}
                  onPointerMove={moveDrag}
                  onPointerUp={up}
                  onPointerCancel={() => setDrag(null)}
                >
                  <i /><i /><i />
                </span>
              </li>
            </ViewTransition>
          );
        })}
      </ol>
      <p className="sr-only" role="status">{said}</p>
    </>
  );
}
