import { useEffect, useRef } from "react";

/* ════════════════════════════════════════════════════════════
   3D SCAN CORE
   Rotating 3D wireframe globe with a glowing scan ring, orbiting
   data particles and a live readout in the center. Used while the
   app is "scanning" (init / ping / download / upload / boost).
   ════════════════════════════════════════════════════════════ */

interface Scan3DProps {
  active: boolean;
  color?: string;
  value: number;
  unit?: string;
  label: string;
  sub?: string;
  size?: number;
  className?: string;
}

function hexToRgba(hex: string, a: number) {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
}

interface P3 { x: number; y: number; z: number }

export default function Scan3D({ active, color = "#00e5ff", value, unit = "", label, sub, size = 250, className }: Scan3DProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const state = useRef({ color, active, size });
  state.current = { color, active, size };

  useEffect(() => {
    const c = ref.current!;
    const ctx = c.getContext("2d")!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = size * dpr;
    c.height = size * dpr;
    let raf = 0;
    let t = 0;
    let mouseX = 0, mouseY = 0, targetMX = 0, targetMY = 0;

    const N_LON = 20;   // meridians
    const N_LAT = 10;   // latitude rings (excl. poles)

    // ring used for the scan sweep (circle in XZ plane)
    const ring: P3[] = [];
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      ring.push({ x: Math.cos(a), y: 0, z: Math.sin(a) });
    }

    const proj = (p: P3, rotY: number, rotX: number, R: number, fov: number, cx: number, cy: number) => {
      // rotate around Y
      const x1 = p.x * Math.cos(rotY) - p.z * Math.sin(rotY);
      const z1 = p.x * Math.sin(rotY) + p.z * Math.cos(rotY);
      // rotate around X
      const y2 = p.y * Math.cos(rotX) - z1 * Math.sin(rotX);
      const z2 = p.y * Math.sin(rotX) + z1 * Math.cos(rotX);
      const scale = fov / (fov + z2 * R);
      return { x: cx + x1 * R * scale, y: cy + y2 * R * scale, z: z2, scale };
    };

    const onMove = (e: PointerEvent) => {
      const rect = c.getBoundingClientRect();
      targetMX = (e.clientX - rect.left - rect.width / 2) / (rect.width / 2);
      targetMY = (e.clientY - rect.top - rect.height / 2) / (rect.height / 2);
    };
    window.addEventListener("pointermove", onMove);

    const draw = () => {
      t += 0.016;
      mouseX += (targetMX - mouseX) * 0.06;
      mouseY += (targetMY - mouseY) * 0.06;

      const { color: col, active: act, size: sz } = state.current;
      const cx = sz / 2, cy = sz / 2;
      const R = sz * 0.33;
      const fov = sz * 1.15;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, sz, sz);

      const rotY = t * (act ? 0.55 : 0.12) + mouseX * 0.55;
      const rotX = Math.sin(t * 0.22) * 0.14 + mouseY * 0.42;

      // ── outer guide rings ──
      ctx.strokeStyle = hexToRgba(col, 0.1);
      ctx.lineWidth = 1;
      for (let r = 0; r < 2; r++) {
        ctx.beginPath();
        ctx.arc(cx, cy, R + 18 + r * 8, 0, Math.PI * 2);
        ctx.stroke();
      }
      // rotating dashed ring
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * 0.4);
      ctx.strokeStyle = hexToRgba(col, 0.22);
      ctx.setLineDash([4, 7]);
      ctx.beginPath();
      ctx.arc(0, 0, R + 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // ── wireframe sphere (two passes: back dimmer) ──
      const wire = (alpha: number) => {
        ctx.strokeStyle = hexToRgba(col, alpha);
        ctx.lineWidth = 1;
        // meridians
        for (let i = 0; i < N_LON; i++) {
          const th = (i / N_LON) * Math.PI * 2;
          ctx.beginPath();
          for (let j = 0; j <= 40; j++) {
            const ph = (j / 40) * Math.PI - Math.PI / 2;
            const p: P3 = { x: Math.cos(ph) * Math.cos(th), y: Math.sin(ph), z: Math.cos(ph) * Math.sin(th) };
            const q = proj(p, rotY, rotX, R, fov, cx, cy);
            j === 0 ? ctx.moveTo(q.x, q.y) : ctx.lineTo(q.x, q.y);
          }
          ctx.stroke();
        }
        // latitudes
        for (let j = 1; j < N_LAT; j++) {
          const ph = (j / N_LAT) * Math.PI - Math.PI / 2;
          ctx.beginPath();
          for (let i = 0; i <= 48; i++) {
            const th = (i / 48) * Math.PI * 2;
            const p: P3 = { x: Math.cos(ph) * Math.cos(th), y: Math.sin(ph), z: Math.cos(ph) * Math.sin(th) };
            const q = proj(p, rotY, rotX, R, fov, cx, cy);
            i === 0 ? ctx.moveTo(q.x, q.y) : ctx.lineTo(q.x, q.y);
          }
          ctx.stroke();
        }
      };
      wire(0.12);
      wire(0.42);

      // ── scan sweep ring (rotates around the globe) ──
      const ry2 = t * 1.35 + mouseX * 0.6;
      ctx.beginPath();
      for (let i = 0; i < ring.length; i++) {
        const q = proj(ring[i], ry2, rotX, R * 1.16, fov, cx, cy);
        i === 0 ? ctx.moveTo(q.x, q.y) : ctx.lineTo(q.x, q.y);
      }
      ctx.closePath();
      const grad = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
      grad.addColorStop(0, hexToRgba(col, 0.55));
      grad.addColorStop(1, hexToRgba(col, 0.05));
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.7;
      ctx.shadowColor = col;
      ctx.shadowBlur = 12;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // ── bright equator pulse ──
      ctx.beginPath();
      for (let i = 0; i <= 48; i++) {
        const th = (i / 48) * Math.PI * 2;
        const p: P3 = { x: Math.cos(th), y: 0, z: Math.sin(th) };
        const q = proj(p, rotY + t * 0.5, rotX, R, fov, cx, cy);
        i === 0 ? ctx.moveTo(q.x, q.y) : ctx.lineTo(q.x, q.y);
      }
      ctx.strokeStyle = hexToRgba(col, 0.8);
      ctx.lineWidth = 1.5;
      ctx.shadowColor = col;
      ctx.shadowBlur = 10;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // ── orbiting data particles ──
      for (let i = 0; i < 16; i++) {
        const a = t * (0.35 + (i % 5) * 0.09) + i * 0.6;
        const b = Math.sin(t * 0.45 + i * 1.7) * 0.5;
        const p: P3 = { x: Math.cos(a), y: Math.sin(b), z: Math.sin(a) };
        const q = proj(p, rotY, rotX, R * (1.32 + 0.08 * (i % 3)), fov, cx, cy);
        const alpha = 0.3 + 0.45 * Math.abs(Math.sin(t * 1.6 + i));
        const pink = i % 4 === 0;
        ctx.beginPath();
        ctx.arc(q.x, q.y, pink ? 1.7 : 1.2, 0, Math.PI * 2);
        ctx.fillStyle = hexToRgba(pink ? "#ff4081" : col, alpha);
        ctx.shadowColor = pink ? "#ff4081" : col;
        ctx.shadowBlur = 7;
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      // ── scanning speed lines (when active) ──
      if (act) {
        ctx.strokeStyle = hexToRgba(col, 0.35);
        ctx.lineWidth = 1;
        for (let i = 0; i < 8; i++) {
          const ang = t * 1.8 + i * 0.9;
          const r0 = R * 1.5 + 6;
          const r1 = R * 1.5 + 14 + 6 * Math.sin(t * 2 + i);
          const x0 = cx + Math.cos(ang) * r0, y0 = cy + Math.sin(ang) * r0;
          const x1 = cx + Math.cos(ang) * r1, y1 = cy + Math.sin(ang) * r1;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();
        }
      }

      raf = requestAnimationFrame(draw);
    };
    draw();

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
    };
  }, [size]);

  return (
    <div className={className} style={{ position: "relative", display: "inline-flex", flexDirection: "column", alignItems: "center" }}>
      <canvas ref={ref} style={{ width: size, height: size, borderRadius: "50%", background: "radial-gradient(circle at 50% 50%, rgba(0,229,255,0.06), rgba(4,4,10,0.25) 65%, transparent 100%)" }} />
      {/* center readout */}
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", pointerEvents: "none", textAlign: "center" }}>
        {value > 0 ? (
          <>
            <div style={{ fontSize: size * 0.15, fontWeight: 800, color, fontFamily: "'Orbitron', monospace", textShadow: `0 0 ${size * 0.07}px ${hexToRgba(color, 0.9)}`, letterSpacing: 1 }}>{value.toFixed(1)}</div>
            <div style={{ fontSize: size * 0.048, letterSpacing: 4, color: hexToRgba(color, 0.85), fontFamily: "'Orbitron', monospace", textTransform: "uppercase", marginTop: 2 }}>{unit}</div>
          </>
        ) : (
          <div style={{ display: "flex", gap: size * 0.025, alignItems: "center" }}>
            {[0, 1, 2].map(i => (
              <span key={i} style={{ width: size * 0.028, height: size * 0.028, borderRadius: "50%", background: color, boxShadow: `0 0 ${size * 0.04}px ${color}`, animation: `pulse-glow ${0.8 + i * 0.25}s ease-in-out ${i * 0.22}s infinite` }} />
            ))}
          </div>
        )}
        <div style={{ fontSize: size * 0.042, letterSpacing: 3, color: "rgba(255,255,255,0.5)", fontFamily: "'Share Tech Mono', monospace", textTransform: "uppercase", marginTop: size * 0.05, animation: "blink 1.4s infinite" }}>{label}</div>
        {sub && <div style={{ fontSize: size * 0.036, color: "rgba(255,255,255,0.28)", fontFamily: "'Share Tech Mono', monospace", marginTop: 3, letterSpacing: 1 }}>{sub}</div>}
      </div>
    </div>
  );
}
