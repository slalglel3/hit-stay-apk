import { useEffect, useRef } from 'react';
import { Crown, Sparkles, Trophy } from 'lucide-react';
import type { RoundVfxBanner } from '../hooks/useChipFlights';

interface VictoryVfxLayerProps {
  banner: RoundVfxBanner | null;
  confettiTriggerSeq: number;
}

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  rot: number;
  vrot: number;
  color: string;
  alpha: number;
  wobblePhase: number;
  wobbleSpeed: number;
}

const CONFETTI_COLORS = [
  '#F7E199',
  '#D4AF37',
  '#C99A1F',
  '#FFF5D6',
  '#E5C158',
  '#FFE6A3',
  '#D8B86A',
];

const PARTICLE_COUNT = 80;
const CONFETTI_DURATION_MS = 3400;

export function VictoryVfxLayer({
  banner,
  confettiTriggerSeq,
}: VictoryVfxLayerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (confettiTriggerSeq <= 0) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const particles: ConfettiParticle[] = Array.from({ length: PARTICLE_COUNT }).map(() => {
      const fromLeft = Math.random() < 0.5;
      const originX = width * (0.2 + Math.random() * 0.6);
      const originY = -12 - Math.random() * 140;
      const spread = (fromLeft ? 1 : -1) * (20 + Math.random() * 110);
      return {
        x: originX,
        y: originY,
        vx: spread,
        vy: 140 + Math.random() * 210,
        w: 5 + Math.random() * 6,
        h: 9 + Math.random() * 8,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 9,
        color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
        alpha: 0.95,
        wobblePhase: Math.random() * Math.PI * 2,
        wobbleSpeed: 3 + Math.random() * 4,
      };
    });

    const startTime = performance.now();
    let prevTime = startTime;

    const render = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      prevTime = now;
      const elapsed = now - startTime;
      const lifeRatio = elapsed / CONFETTI_DURATION_MS;

      ctx.clearRect(0, 0, width, height);

      let aliveCount = 0;
      for (const p of particles) {
        p.vy += 170 * dt;
        p.vx *= 1 - 0.7 * dt;
        p.vy *= 1 - 0.35 * dt;
        p.wobblePhase += p.wobbleSpeed * dt;
        p.x += (p.vx + Math.sin(p.wobblePhase) * 28) * dt;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;

        const fadeOut = lifeRatio > 0.65 ? Math.max(0, 1 - (lifeRatio - 0.65) / 0.35) : 1;
        const alpha = p.alpha * fadeOut;

        if (alpha > 0.02 && p.y < height + 40) {
          aliveCount++;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.scale(Math.cos(p.wobblePhase), 1);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          ctx.restore();
        }
      }

      if (aliveCount > 0 && elapsed < CONFETTI_DURATION_MS + 120) {
        rafRef.current = requestAnimationFrame(render);
      } else {
        ctx.clearRect(0, 0, width, height);
        canvas.width = 0;
        canvas.height = 0;
        rafRef.current = null;
      }
    };

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    rafRef.current = requestAnimationFrame(render);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      canvas.width = 0;
      canvas.height = 0;
    };
  }, [confettiTriggerSeq]);

  return (
    <div className="victory-vfx-layer" aria-hidden="true">
      <canvas ref={canvasRef} className="confetti-canvas" />

      {banner && (
        <div className={`vfx-banner kind-${banner.kind}`}>
          <div className="vfx-banner-title">
            <span
              className="icon-box"
              style={{ width: '16px', height: '16px', minWidth: '16px', minHeight: '16px' }}
            >
              {banner.kind === 'champion' ? (
                <Trophy size={15} />
              ) : banner.kind === 'human_win' ? (
                <Crown size={15} />
              ) : (
                <Sparkles size={14} />
              )}
            </span>
            <span className="tnum">{banner.title}</span>
          </div>
          {banner.subtitle && (
            <span className="vfx-banner-sub tnum">{banner.subtitle}</span>
          )}
        </div>
      )}
    </div>
  );
}
