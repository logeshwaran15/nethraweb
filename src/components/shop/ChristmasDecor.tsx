import { useEffect, useRef } from "react";

/** Christmas season switch: set to false to remove the snowfall and the Santa cap. */
export const CHRISTMAS_SEASON = true;

type Flake = {
  x: number;
  y: number;
  depth: number; // 0 = far away, 1 = close to the viewer
  phase: number;
};

const SHADOW = "rgba(190,90,125,0.35)"; // faint rose edge so white shows on light pink

function makeSprite(paint: (ctx: CanvasRenderingContext2D) => void) {
  const sprite = document.createElement("canvas");
  sprite.width = sprite.height = 64;
  const ctx = sprite.getContext("2d")!;
  ctx.shadowColor = SHADOW;
  ctx.shadowBlur = 6;
  paint(ctx);
  return sprite;
}

/** Soft white dot. */
const makeDotSprite = () =>
  makeSprite((ctx) => {
    const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 24);
    glow.addColorStop(0, "#fff");
    glow.addColorStop(0.7, "#fff");
    glow.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(32, 32, 24, 0, Math.PI * 2);
    ctx.fill();
  });

/** White six-armed snow crystal. */
const makeCrystalSprite = () =>
  makeSprite((ctx) => {
    ctx.translate(32, 32);
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    for (let arm = 0; arm < 6; arm++) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -27);
      ctx.moveTo(-8, -24);
      ctx.lineTo(0, -16);
      ctx.lineTo(8, -24);
      ctx.stroke();
      ctx.rotate(Math.PI / 3);
    }
  });

export function Snowfall() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    // tints the page pink (see styles.css) so white snow can be seen
    const root = document.documentElement;
    root.classList.add("christmas");
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return () => root.classList.remove("christmas");
    }

    const dot = makeDotSprite();
    const crystal = makeCrystalSprite();
    let width = 0;
    let height = 0;
    let flakes: Flake[] = [];

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      // fewer flakes on phones, more on wide screens
      const count = Math.min(220, Math.round(width / 8) + 40);
      flakes = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        depth: Math.random() ** 2, // mostly distant flakes, a few near ones
        phase: Math.random() * Math.PI * 2,
      }));
    };

    let frame = 0;
    let last = performance.now();
    const draw = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const wind = Math.sin(now / 7000) * 18;
      ctx.clearRect(0, 0, width, height);
      for (const f of flakes) {
        const isCrystal = f.depth > 0.8; // the nearest flakes show their shape
        const size = isCrystal ? 16 + (f.depth - 0.8) * 90 : 5 + f.depth * 10;
        f.y += (25 + f.depth * 65) * dt;
        f.x += (wind * (0.4 + f.depth) + Math.sin(now / 900 + f.phase) * 14) * dt;
        if (f.y > height + size) {
          f.y = -size;
          f.x = Math.random() * width;
        }
        f.x = (f.x + width) % width;
        ctx.globalAlpha = 0.75 + f.depth * 0.25;
        ctx.save();
        ctx.translate(f.x, f.y);
        if (isCrystal) ctx.rotate(now / 3000 + f.phase);
        ctx.drawImage(isCrystal ? crystal : dot, -size / 2, -size / 2, size, size);
        ctx.restore();
      }
      frame = requestAnimationFrame(draw);
    };

    resize();
    window.addEventListener("resize", resize);
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      root.classList.remove("christmas");
    };
  }, []);

  if (!CHRISTMAS_SEASON) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[997] h-full w-full"
    />
  );
}

/** Sits on the top-left of a logo. The parent needs `relative`. */
export function SantaCap({ className = "" }: { className?: string }) {
  if (!CHRISTMAS_SEASON) return null;

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 64 52"
      className={`pointer-events-none absolute -left-2.5 -top-2.5 w-8 -rotate-[18deg] drop-shadow ${className}`}
    >
      <path d="M10 40C12 20 26 6 40 8c10 1 16 9 17 22l-7-2c-1-6-3-9-6-10 3 7 6 14 8 22z" fill="#c8102e" />
      <rect x="5" y="37" width="52" height="11" rx="5.5" fill="#fff" stroke="#d9d9d9" />
      <circle cx="55" cy="32" r="6.5" fill="#fff" stroke="#d9d9d9" />
    </svg>
  );
}
