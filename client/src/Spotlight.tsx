import { useLayoutEffect, useState } from 'react';

interface Beam {
  /** Where the beam lands, in viewport pixels. */
  x: number;
  y: number;
  /** Half the width of the pool of light. */
  w: number;
  /** Where the beam starts at the top edge. */
  source: number;
}

/**
 * The stage: flat navy, a floor, and one hard-edged beam of light that lands on whatever the
 * current screen marks with `data-spotlight` ("left", "right" or "center" says where the light
 * comes from). Decorative only.
 */
export function Spotlight({ screen }: { screen: string }) {
  const [size, setSize] = useState({ w: innerWidth, h: innerHeight });
  const [beam, setBeam] = useState<Beam | null>(null);

  useLayoutEffect(() => {
    const measure = () => {
      setSize({ w: innerWidth, h: innerHeight });
      const target = document.querySelector<HTMLElement>('[data-spotlight]');
      if (!target) return setBeam(null);
      const r = target.getBoundingClientRect();
      const side = target.dataset.spotlight;
      const x = r.left + r.width / 2;
      const w = Math.min(innerWidth * 0.48, r.width / 2 + 22);
      const tilt = side === 'left' ? -0.32 : side === 'right' ? 0.32 : 0;
      setBeam({ x, y: r.bottom + 6, w, source: x + tilt * innerWidth });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    const target = document.querySelector('[data-spotlight]');
    if (target) observer.observe(target);
    addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      removeEventListener('resize', measure);
    };
  }, [screen]);

  const { w, h } = size;
  const floor = beam ? Math.min(h - 40, Math.max(beam.y + 60, h * 0.78)) : h - 70;
  return (
    <div className="stage" aria-hidden="true">
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none">
        <rect width={w} height={h} fill="var(--stage)" />
        <ellipse cx={w / 2} cy={floor + h * 0.55} rx={w * 1.6} ry={h * 0.55} fill="var(--stage-floor)" />
        {beam && (
          <path
            fill="var(--beam)"
            d={`M${beam.source - 16} -20H${beam.source + 16}L${beam.x + beam.w} ${beam.y}A${beam.w} 26 0 0 1 ${beam.x - beam.w} ${beam.y}Z`}
          />
        )}
      </svg>
    </div>
  );
}
