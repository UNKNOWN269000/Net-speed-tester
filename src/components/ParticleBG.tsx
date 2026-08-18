import { useEffect, useRef } from "react";

/* ─── Particle BG (shared by both pages) ─── */
export default function ParticleBG() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const ctx = c.getContext("2d")!;
    let id = 0;
    const ps: { x: number; y: number; vx: number; vy: number; s: number; c: string }[] = [];
    const colors = ["#00e5ff", "#ab47bc", "#ff4081", "#00e676"];
    const resize = () => { c.width = innerWidth; c.height = innerHeight; };
    resize();
    window.addEventListener("resize", resize);
    for (let i = 0; i < 50; i++) {
      ps.push({
        x: Math.random() * c.width, y: Math.random() * c.height,
        vx: (Math.random() - 0.5) * 0.4, vy: (Math.random() - 0.5) * 0.4,
        s: Math.random() * 2 + 0.5, c: colors[Math.floor(Math.random() * colors.length)],
      });
    }
    const draw = () => {
      ctx.fillStyle = "rgba(6,6,15,0.18)"; ctx.fillRect(0, 0, c.width, c.height);
      ctx.strokeStyle = "rgba(0,229,255,0.025)"; ctx.lineWidth = 0.5;
      for (let x = 0; x < c.width; x += 60) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, c.height); ctx.stroke(); }
      for (let y = 0; y < c.height; y += 60) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(c.width, y); ctx.stroke(); }
      ps.forEach((p, i) => {
        p.x += p.vx; p.y += p.vy;
        if (p.x < 0) p.x = c.width; if (p.x > c.width) p.x = 0;
        if (p.y < 0) p.y = c.height; if (p.y > c.height) p.y = 0;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, Math.PI * 2);
        ctx.fillStyle = p.c + "90"; ctx.fill();
        for (let j = i + 1; j < ps.length; j++) {
          const dx = p.x - ps[j].x, dy = p.y - ps[j].y;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d < 120) {
            ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(ps[j].x, ps[j].y);
            ctx.strokeStyle = p.c + Math.floor((1 - d / 120) * 25).toString(16).padStart(2, "0");
            ctx.lineWidth = 0.4; ctx.stroke();
          }
        }
      });
      id = requestAnimationFrame(draw);
    };
    ctx.fillStyle = "#06060f"; ctx.fillRect(0, 0, c.width, c.height);
    draw();
    return () => { cancelAnimationFrame(id); window.removeEventListener("resize", resize); };
  }, []);
  return <canvas ref={ref} style={{ position: "fixed", inset: 0, zIndex: 0, opacity: 0.6, pointerEvents: "none" }} />;
}
