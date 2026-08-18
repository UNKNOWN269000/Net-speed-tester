import { useEffect, useRef } from "react";

/* ════════════════════════════════════════════════════════════
   HYPER-SPACE BACKGROUND
   Multi-layer parallax starfield + drifting nebulas + shooting
   stars + synthwave perspective grid floor.
   ════════════════════════════════════════════════════════════ */

interface Star {
  x: number; y: number; r: number;
  vx: number; vy: number;
  tw: number; ph: number; layer: number;
}
interface Meteor { x: number; y: number; vx: number; vy: number; life: number; max: number }

export default function HyperBG() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = ref.current!;
    const ctx = c.getContext("2d")!;
    let w = 0, h = 0, id = 0, t = 0;
    let mx = 0.5, my = 0.5;
    const stars: Star[] = [];
    const meteors: Meteor[] = [];
    let meteorTimer = 0;

    const resize = () => { w = c.width = innerWidth; h = c.height = innerHeight; };
    resize();
    window.addEventListener("resize", resize);

    const small = window.innerWidth < 640;
    const starCount = small ? 75 : 150;
    const meteorMax = small ? 60 : 120;
    for (let i = 0; i < starCount; i++) {
      const layer = Math.random();
      stars.push({
        x: Math.random() * w, y: Math.random() * h,
        r: layer > 0.85 ? 1.6 : layer > 0.5 ? 1.1 : 0.6,
        vx: (Math.random() - 0.5) * 0.14 * (0.4 + layer),
        vy: (Math.random() - 0.5) * 0.14 * (0.4 + layer) + 0.04,
        tw: 0.5 + Math.random() * 0.6,
        ph: Math.random() * Math.PI * 2,
        layer,
      });
    }

    const addMeteor = () => {
      meteors.push({
        x: Math.random() * w * 0.9 + w * 0.05,
        y: Math.random() * h * 0.25,
        vx: -2.2 - Math.random() * 3.2,
        vy: 1.2 + Math.random() * 1.6,
        life: 0,
        max: 55 + Math.random() * 65,
      });
    };

    const draw = () => {
      t += 0.016;
      ctx.clearRect(0, 0, w, h);

      // deep space gradient
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#070718");
      g.addColorStop(0.55, "#04040c");
      g.addColorStop(1, "#020206");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      // drifting nebula blobs
      const blobs: [number, number, number, string][] = [
        [w * 0.2, h * 0.25, 340, "rgba(0,120,255,0.055)"],
        [w * 0.85, h * 0.35, 400, "rgba(171,71,188,0.055)"],
        [w * 0.55, h * 0.8, 320, "rgba(255,64,129,0.045)"],
        [w * 0.05, h * 0.7, 260, "rgba(0,229,255,0.04)"],
      ];
      for (const [bx, by, br, col] of blobs) {
        const cx = bx + Math.sin(t * 0.2) * 36;
        const cy = by + Math.cos(t * 0.15) * 26;
        const rad = ctx.createRadialGradient(cx, cy, 0, cx, cy, br);
        rad.addColorStop(0, col);
        rad.addColorStop(1, "transparent");
        ctx.fillStyle = rad;
        ctx.fillRect(cx - br, cy - br, br * 2, br * 2);
      }

      // parallax starfield
      for (const s of stars) {
        const px = (mx - 0.5) * 30 * (0.4 + s.layer);
        const py = (my - 0.5) * 20 * (0.4 + s.layer);
        const sx = (((s.x + px + s.vx * t * 12) % w) + w) % w;
        const sy = (((s.y + py + s.vy * t * 12) % h) + h) % h;
        const a = 0.3 + 0.7 * Math.abs(Math.sin(t * s.tw * 2 + s.ph));
        ctx.beginPath();
        ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(205,235,255,${a * 0.85})`;
        ctx.fill();
        if (s.r > 1.35) {
          ctx.shadowColor = "#00e5ff";
          ctx.shadowBlur = 7;
          ctx.fill();
          ctx.shadowBlur = 0;
        }
      }

      // shooting stars
      meteorTimer -= 1;
      if (meteorTimer <= 0) { addMeteor(); meteorTimer = meteorMax * 0.75 + Math.random() * meteorMax; }
      for (let i = meteors.length - 1; i >= 0; i--) {
        const m = meteors[i];
        m.x += m.vx; m.y += m.vy; m.life++;
        const fade = 1 - m.life / m.max;
        if (fade <= 0) { meteors.splice(i, 1); continue; }
        const gr = ctx.createLinearGradient(m.x, m.y, m.x - m.vx * 16, m.y - m.vy * 16);
        gr.addColorStop(0, `rgba(0,229,255,${0.75 * fade})`);
        gr.addColorStop(1, "transparent");
        ctx.strokeStyle = gr;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(m.x, m.y);
        ctx.lineTo(m.x - m.vx * 16, m.y - m.vy * 16);
        ctx.stroke();
      }

      // synthwave perspective grid floor
      const gh = h * 0.24;
      const gy = h - gh;
      ctx.save();
      const rows = 16;
      for (let i = 0; i < rows; i++) {
        const p = ((i + t * 2.4) % rows) / rows;
        const y = gy + p * gh * 1.12 - gh * 0.06;
        const fade = Math.max(0, 1 - (y - gy) / gh);
        ctx.strokeStyle = `rgba(0,229,255,${fade * 0.45})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      const cols = 18;
      for (let i = 0; i <= cols; i++) {
        const x0 = (i / cols) * w;
        const dx = x0 - w / 2;
        ctx.strokeStyle = "rgba(0,229,255,0.16)";
        ctx.beginPath();
        ctx.moveTo(x0, gy + 6);
        ctx.lineTo(w / 2 + dx * 0.17, h);
        ctx.stroke();
      }
      const fg = ctx.createLinearGradient(0, gy, 0, h);
      fg.addColorStop(0, "rgba(4,4,10,0.9)");
      fg.addColorStop(1, "transparent");
      ctx.fillStyle = fg;
      ctx.fillRect(0, gy, w, gh);
      ctx.restore();

      id = requestAnimationFrame(draw);
    };
    draw();

    const onMove = (e: PointerEvent) => {
      mx = e.clientX / innerWidth;
      my = e.clientY / innerHeight;
    };
    window.addEventListener("pointermove", onMove);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  return <canvas ref={ref} style={{ position: "fixed", inset: 0, zIndex: 0, pointerEvents: "none" }} />;
}
