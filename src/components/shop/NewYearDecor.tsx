import { useEffect, useRef } from "react";

/** New Year season switch: set to false to remove the flowers, confetti, crackers, party hat and greeting. */
export const NEW_YEAR_SEASON = true;

export const NEW_YEAR_GREETING = "Happy New Year 2027!";

type Piece = {
  x: number;
  y: number;
  size: number;
  speed: number;
  phase: number;
  color: string;
  flower: boolean;
};

type Spark = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number; // 1 = just burst, 0 = gone
  color: string;
};

const COLORS = ["#d4a62a", "#f2c94c", "#c2185b", "#7b1e3a", "#2e8b8b", "#8e5bd0"];

const PETALS = ["#e8628f", "#f48fb1", "#f6a5c0", "#f2c94c"];

/** Five-petal blossom centred on the current origin. */
function paintFlower(ctx: CanvasRenderingContext2D, size: number, color: string) {
  ctx.fillStyle = color;
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.ellipse(0, -size / 2, size / 3.2, size / 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate((Math.PI * 2) / 5);
  }
  ctx.fillStyle = "#ffe08a";
  ctx.beginPath();
  ctx.arc(0, 0, size / 4, 0, Math.PI * 2);
  ctx.fill();
}

/** One cracker burst: a ring of sparks flying outwards. */
function makeBurst(x: number, y: number): Spark[] {
  const color = COLORS[Math.floor(Math.random() * COLORS.length)]!;
  return Array.from({ length: 44 }, (_, i) => {
    const angle = (i / 44) * Math.PI * 2;
    const speed = (i % 2 ? 90 : 140) + Math.random() * 25; // inner and outer ring
    return { x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 1, color };
  });
}

/** Falling flowers and coloured paper, with cracker bursts near the top of the page. */
export function Confetti() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let width = 0;
    let height = 0;
    let pieces: Piece[] = [];

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      // fewer pieces on phones, more on wide screens
      const count = Math.min(90, Math.round(width / 20) + 15);
      pieces = Array.from({ length: count }, (_, i) => {
        const flower = i % 8 === 0;
        return {
          x: Math.random() * width,
          y: Math.random() * height,
          size: flower ? 7 + Math.random() * 4 : 5 + Math.random() * 5,
          speed: 30 + Math.random() * 50,
          phase: Math.random() * Math.PI * 2,
          color: flower ? PETALS[(i / 8) % PETALS.length]! : COLORS[i % COLORS.length]!,
          flower,
        };
      });
    };

    let frame = 0;
    let sparks: Spark[] = [];
    let nextBurst = performance.now() + 500;
    let last = performance.now();
    const draw = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      ctx.clearRect(0, 0, width, height);
      for (const p of pieces) {
        p.y += p.speed * dt;
        p.x += Math.sin(now / 900 + p.phase) * 20 * dt;
        if (p.y > height + p.size) {
          p.y = -p.size;
          p.x = Math.random() * width;
        }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(now / 1200 + p.phase);
        if (p.flower) {
          ctx.globalAlpha = 0.55; // mild, so the flowers don't cover the content
          paintFlower(ctx, p.size, p.color);
        } else {
          ctx.scale(1, Math.cos(now / 300 + p.phase)); // flutter
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size / 1.5);
        }
        ctx.restore(); // also resets the flower transparency
      }

      if (now >= nextBurst) {
        // bursts go to a random side so the middle of the page stays readable
        const side = Math.random() < 0.5 ? 0.08 : 0.72;
        sparks.push(
          ...makeBurst(width * (side + Math.random() * 0.2), height * (0.12 + Math.random() * 0.3)),
        );
        nextBurst = now + 900 + Math.random() * 1100;
      }
      sparks = sparks.filter((k) => k.life > 0);
      ctx.lineWidth = 2;
      ctx.lineCap = "round";
      for (const k of sparks) {
        k.x += k.vx * dt;
        k.y += k.vy * dt;
        k.vx *= 1 - 1.6 * dt; // slows down as it spreads
        k.vy = k.vy * (1 - 1.6 * dt) + 45 * dt; // and droops
        k.life -= 0.7 * dt;
        ctx.globalAlpha = Math.max(k.life, 0);
        ctx.strokeStyle = ctx.fillStyle = k.color;
        ctx.beginPath();
        ctx.moveTo(k.x, k.y);
        ctx.lineTo(k.x - k.vx * 0.12, k.y - k.vy * 0.12);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(k.x, k.y, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      frame = requestAnimationFrame(draw);
    };

    resize();
    window.addEventListener("resize", resize);
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
    };
  }, []);

  if (!NEW_YEAR_SEASON) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[997] h-full w-full"
    />
  );
}

/** Party hat on the top-left of a logo. The parent needs `relative`. */
export function PartyHat({ className = "" }: { className?: string }) {
  if (!NEW_YEAR_SEASON) return null;

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 64 52"
      className={`pointer-events-none absolute -left-2.5 -top-2.5 w-8 -rotate-[24deg] drop-shadow ${className}`}
    >
      <path d="M14 46L32 8l18 38z" fill="#7b1e3a" />
      <path d="M23 27l20 5 4 8-28-8zM16 42l3-7 27 9z" fill="#f2c94c" />
      <circle cx="32" cy="8" r="6.5" fill="#f2c94c" />
    </svg>
  );
}
