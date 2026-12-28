import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { connection } from './net.ts';

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** A short tap of the motor, where the device has one. */
export const buzz = (ms = 8) => navigator.vibrate?.(ms);

/** Re-renders on an interval and returns server time. */
export function useServerNow(every = 250) {
  const [now, setNow] = useState(connection.now);
  useEffect(() => {
    const t = setInterval(() => setNow(connection.now()), every);
    return () => clearInterval(t);
  }, [every]);
  return now;
}

export const formatTime = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Countdown to a server deadline. Speaks at 10 seconds and at zero, not every second. */
export function Countdown({ deadline, big = false }: { deadline: number; big?: boolean }) {
  const now = useServerNow();
  const left = deadline - now;
  const seconds = Math.max(0, Math.ceil(left / 1000));
  const [said, setSaid] = useState('');
  useEffect(() => {
    if (seconds === 10) setSaid('10 seconds left');
    if (seconds === 0) setSaid('Time’s up');
  }, [seconds]);
  return (
    <>
      <span className={`timer num${big ? ' timer-big' : ''}${seconds <= 10 ? ' low' : ''}`} role="timer" aria-label={`${seconds} seconds left`}>
        {formatTime(left)}
      </span>
      <span className="sr-only" role="status">{said}</span>
    </>
  );
}

/** Native modal dialog: traps focus, closes on Escape, hands focus back on close. */
export function Dialog({ open, onClose, title, children, labelledBy }: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  labelledBy?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const d = ref.current!;
    if (open && !d.open) {
      returnTo.current = document.activeElement as HTMLElement | null;
      d.showModal();
    } else if (!open && d.open) {
      d.close();
    }
  }, [open]);
  const id = labelledBy ?? `dialog-${title.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onClose={() => {
        onClose();
        returnTo.current?.focus();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      {open && (
        <div className="dialog-body">
          <div className="dialog-head">
            <h2 id={id} className="display h2">{title}</h2>
            <button type="button" className="tool close" onClick={onClose} aria-label="Close">×</button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

/** Moves focus to the screen's heading when the screen changes, for keyboard and screen reader users. */
export function useScreenFocus(ref: RefObject<HTMLElement | null>, title: string) {
  useEffect(() => {
    document.title = `${title} · Rank your friends`;
    // Not on first load: the browser handles that, and stealing focus there is jarring.
    if (document.body.dataset.loaded) ref.current?.focus({ preventScroll: true });
    document.body.dataset.loaded = '1';
  }, [ref, title]);
}

/** Inline error text linked to the element that caused it. */
export function ErrorText({ id, children }: { id: string; children: ReactNode }) {
  return <p id={id} className="error" role="alert">{children}</p>;
}

export function Confetti() {
  const [pieces] = useState(() =>
    Array.from({ length: reducedMotion() ? 0 : 90 }, (_, i) => ({
      left: Math.random() * 100,
      color: ['#FF1A1A', '#FFD400', '#3DBE4B', '#8FD3FF', '#fff'][i % 5],
      delay: Math.random() * 900,
      fall: 2200 + Math.random() * 1600,
      drift: (Math.random() - 0.5) * 160,
      spin: (Math.random() - 0.5) * 1400,
    })),
  );
  const [done, setDone] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDone(true), 4800);
    return () => clearTimeout(t);
  }, []);
  if (done || !pieces.length) return null;
  return (
    <div className="confetti" aria-hidden="true">
      {pieces.map((p, i) => (
        <i
          key={i}
          style={{
            left: `${p.left}%`, background: p.color,
            ['--delay' as string]: `${p.delay}ms`, ['--fall' as string]: `${p.fall}ms`,
            ['--drift' as string]: `${p.drift}px`, ['--spin' as string]: `${p.spin}deg`,
          }}
        />
      ))}
    </div>
  );
}
