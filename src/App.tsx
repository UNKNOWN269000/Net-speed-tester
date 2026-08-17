import { useState, useEffect, useRef, useCallback, useMemo } from "react";

/* ──────────────── TYPES ──────────────── */
type Phase = "idle" | "init" | "ping" | "download" | "upload" | "done";

interface NetInfo {
  ip: string;
  isp: string;
  city: string;
  region: string;
  country: string;
  timezone: string;
  org: string;
  lat: number;
  lon: number;
}

interface DeviceNet {
  type: string;
  effectiveType: string;
  downlink: number;
  rtt: number;
  saveData: boolean;
  online: boolean;
}

interface Result {
  dl: number;
  ul: number;
  ping: number;
  jitter: number;
  time: string;
}

/* ──────────────── DESIGN TOKENS ──────────────── */
const C = {
  cyan: "#00f0ff",
  pink: "#ff2d78",
  green: "#39ff88",
  purple: "#b44dff",
  amber: "#ffb300",
  red: "#ff3b5c",
  ink: "#020409",
};
const FONT_DISPLAY = "'Orbitron', 'Rajdhani', sans-serif";
const FONT_MONO = "'Share Tech Mono', ui-monospace, monospace";
const CUT =
  "polygon(14px 0, 100% 0, 100% calc(100% - 14px), calc(100% - 14px) 100%, 0 100%, 0 14px)";

/* ──────── REAL NETWORK INFO FETCH ──────── */
async function fetchNetInfo(): Promise<NetInfo> {
  const fallback: NetInfo = {
    ip: "—", isp: "—", city: "—", region: "—", country: "—",
    timezone: "—", org: "—", lat: 0, lon: 0,
  };
  try {
    // Try ipwho.is first (free, HTTPS, no key)
    const r = await fetch("https://ipwho.is/", { signal: AbortSignal.timeout(5000) });
    const d = await r.json();
    if (d.success !== false && d.ip) {
      return {
        ip: d.ip || "—",
        isp: d.connection?.isp || d.connection?.org || "—",
        city: d.city || "—",
        region: d.region || "—",
        country: d.country || "—",
        timezone: d.timezone?.id || "—",
        org: d.connection?.org || d.connection?.isp || "—",
        lat: d.latitude || 0,
        lon: d.longitude || 0,
      };
    }
  } catch { /* ignore */ }
  try {
    // Fallback: ipapi.co
    const r = await fetch("https://ipapi.co/json/", { signal: AbortSignal.timeout(5000) });
    const d = await r.json();
    if (d.ip) {
      return {
        ip: d.ip, isp: d.org || "—", city: d.city || "—",
        region: d.region || "—", country: d.country_name || "—",
        timezone: d.timezone || "—", org: d.org || "—",
        lat: d.latitude || 0, lon: d.longitude || 0,
      };
    }
  } catch { /* ignore */ }
  return fallback;
}

/* ──────── DEVICE NETWORK (Navigator API) ──────── */
function getDeviceNet(): DeviceNet {
  const nav = navigator as any;
  const conn = nav.connection || nav.mozConnection || nav.webkitConnection;
  return {
    type: conn?.type || "unknown",
    effectiveType: conn?.effectiveType || "unknown",
    downlink: conn?.downlink ?? -1,
    rtt: conn?.rtt ?? -1,
    saveData: conn?.saveData ?? false,
    online: navigator.onLine,
  };
}

/* ──────── REAL DOWNLOAD SPEED TEST ──────── */
async function measureDownload(
  onProgress: (speedMbps: number, progress: number) => void,
  signal: AbortSignal,
): Promise<number> {
  const sizes = [
    100000,     // 100 KB warmup
    500000,     // 500 KB
    1000000,    // 1 MB
    2000000,    // 2 MB
    5000000,    // 5 MB
    10000000,   // 10 MB
    25000000,   // 25 MB
  ];
  const speeds: number[] = [];
  let progress = 0;

  for (let i = 0; i < sizes.length; i++) {
    if (signal.aborted) break;
    const bytes = sizes[i];
    const url = `https://speed.cloudflare.com/__down?bytes=${bytes}&_=${Date.now()}`;
    try {
      const t0 = performance.now();
      const resp = await fetch(url, { cache: "no-store", mode: "cors", signal });
      if (!resp.body) {
        await resp.blob();
      } else {
        const reader = resp.body.getReader();
        while (true) {
          const { done } = await reader.read();
          if (done) break;
        }
      }
      const t1 = performance.now();
      const durationSec = (t1 - t0) / 1000;
      const bitsLoaded = bytes * 8;
      const speedMbps = bitsLoaded / durationSec / 1_000_000;
      if (i > 0 || durationSec > 0.05) {
        speeds.push(speedMbps);
      }
      progress = (i + 1) / sizes.length;
      const currentAvg = speeds.length > 0
        ? speeds.reduce((a, b) => a + b, 0) / speeds.length
        : speedMbps;
      onProgress(currentAvg, progress);
      if (durationSec > 3) break;
    } catch (e: any) {
      if (e.name === "AbortError") break;
    }
  }
  if (speeds.length === 0) return 0;
  const sorted = [...speeds].sort((a, b) => a - b);
  const idx = Math.floor(sorted.length * 0.9);
  return sorted[Math.min(idx, sorted.length - 1)];
}

/* ──────── REAL UPLOAD SPEED TEST ──────── */
async function measureUpload(
  onProgress: (speedMbps: number, progress: number) => void,
  signal: AbortSignal,
): Promise<number> {
  const sizes = [
    100000,   // 100 KB warmup
    500000,   // 500 KB
    1000000,  // 1 MB
    2000000,  // 2 MB
    5000000,  // 5 MB
  ];
  const speeds: number[] = [];
  let progress = 0;

  for (let i = 0; i < sizes.length; i++) {
    if (signal.aborted) break;
    const bytes = sizes[i];
    const payload = new Uint8Array(bytes);
    for (let j = 0; j < Math.min(bytes, 1024); j++) {
      payload[j] = Math.floor(Math.random() * 256);
    }
    const url = `https://speed.cloudflare.com/__up`;
    try {
      const t0 = performance.now();
      await fetch(url, {
        method: "POST",
        cache: "no-store",
        mode: "cors",
        body: payload.buffer,
        signal,
      });
      const t1 = performance.now();
      const durationSec = (t1 - t0) / 1000;
      const bitsLoaded = bytes * 8;
      const speedMbps = bitsLoaded / durationSec / 1_000_000;
      if (i > 0 || durationSec > 0.05) {
        speeds.push(speedMbps);
      }
      progress = (i + 1) / sizes.length;
      const currentAvg = speeds.length > 0
        ? speeds.reduce((a, b) => a + b, 0) / speeds.length
        : speedMbps;
      onProgress(currentAvg, progress);
      if (durationSec > 3) break;
    } catch (e: any) {
      if (e.name === "AbortError") break;
    }
  }
  if (speeds.length === 0) return 0;
  const sorted = [...speeds].sort((a, b) => a - b);
  const idx = Math.floor(sorted.length * 0.9);
  return sorted[Math.min(idx, sorted.length - 1)];
}

/* ═══════════ BACKGROUND FX ═══════════ */

/* ─── Deep-space background: starfield + nebula + perspective grid + data streaks ─── */
function SpaceBG() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const ctx = c.getContext("2d")!;
    let id = 0;
    let W = 0, H = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const stars: { x: number; y: number; z: number; tw: number; ph: number; col: string }[] = [];
    const streaks: { x: number; y: number; vx: number; vy: number; life: number }[] = [];
    const nebulae = [
      { fx: 0.14, fy: 0.2, r: 0.5, col: "0,150,190", a: 0.055 },
      { fx: 0.85, fy: 0.12, r: 0.45, col: "120,40,170", a: 0.05 },
      { fx: 0.75, fy: 0.75, r: 0.5, col: "200,30,90", a: 0.035 },
      { fx: 0.25, fy: 0.85, r: 0.4, col: "0,110,140", a: 0.045 },
    ];

    const resize = () => {
      W = innerWidth; H = innerHeight;
      c.width = W * dpr; c.height = H * dpr;
      c.style.width = W + "px"; c.style.height = H + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    for (let i = 0; i < 150; i++) {
      const roll = Math.random();
      stars.push({
        x: Math.random(), y: Math.random(),
        z: 0.25 + Math.random() * 0.75,
        tw: 0.5 + Math.random() * 2,
        ph: Math.random() * Math.PI * 2,
        col: roll > 0.92 ? "#8be9ff" : roll > 0.84 ? "#d7b5ff" : "#eaf7ff",
      });
    }

    let t = 0;
    const draw = () => {
      t += 0.016;
      ctx.fillStyle = "#020409";
      ctx.fillRect(0, 0, W, H);

      // Nebula glows
      for (const n of nebulae) {
        const x = n.fx * W, y = n.fy * H, r = n.r * Math.max(W, H);
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(${n.col},${n.a})`);
        g.addColorStop(1, `rgba(${n.col},0)`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      }

      // Perspective grid floor
      const horizon = H * 0.8;
      const cx = W / 2;
      ctx.lineWidth = 1;
      for (let i = -12; i <= 12; i++) {
        const alpha = Math.max(0, 0.09 - Math.abs(i) * 0.004);
        ctx.strokeStyle = `rgba(0,240,255,${alpha})`;
        ctx.beginPath();
        ctx.moveTo(cx + i * (W * 0.03), horizon);
        ctx.lineTo(cx + i * (W * 0.22), H);
        ctx.stroke();
      }
      const scroll = (t * 0.35) % 1;
      for (let i = 0; i <= 13; i++) {
        const p = ((i + scroll) / 13);
        const y = horizon + (H - horizon) * p * p;
        ctx.strokeStyle = `rgba(0,240,255,${0.02 + p * 0.09})`;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }
      // Horizon glow line
      const hg = ctx.createLinearGradient(0, horizon - 2, 0, horizon + 10);
      hg.addColorStop(0, "rgba(0,240,255,0)");
      hg.addColorStop(0.25, "rgba(0,240,255,0.14)");
      hg.addColorStop(1, "rgba(0,240,255,0)");
      ctx.fillStyle = hg;
      ctx.fillRect(0, horizon - 2, W, 14);

      // Stars
      for (const s of stars) {
        const a = 0.25 + 0.75 * Math.abs(Math.sin(t * s.tw + s.ph));
        ctx.globalAlpha = a * s.z;
        ctx.fillStyle = s.col;
        const sz = s.z * 1.7;
        ctx.fillRect(s.x * W, s.y * H, sz, sz);
      }
      ctx.globalAlpha = 1;

      // Shooting data streaks
      if (Math.random() < 0.006 && streaks.length < 3) {
        const side = Math.random();
        streaks.push({
          x: Math.random() * W, y: Math.random() * H * 0.5,
          vx: (side > 0.5 ? 1 : -1) * (3 + Math.random() * 4),
          vy: 1 + Math.random() * 2,
          life: 1,
        });
      }
      for (let i = streaks.length - 1; i >= 0; i--) {
        const s = streaks[i];
        s.x += s.vx; s.y += s.vy; s.life -= 0.02;
        if (s.life <= 0 || s.x < -80 || s.x > W + 80 || s.y > H) { streaks.splice(i, 1); continue; }
        const len = 46;
        const g = ctx.createLinearGradient(s.x, s.y, s.x - s.vx * 8, s.y - s.vy * 8);
        g.addColorStop(0, `rgba(180,250,255,${0.75 * s.life})`);
        g.addColorStop(1, "rgba(0,240,255,0)");
        ctx.strokeStyle = g;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x - s.vx * (len / 8), s.y - s.vy * (len / 8));
        ctx.stroke();
      }

      id = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(id); window.removeEventListener("resize", resize); };
  }, []);
  return <canvas ref={ref} style={{ position: "fixed", inset: 0, zIndex: 0, pointerEvents: "none" }} />;
}

/* ─── CRT post-processing: scanlines + film noise + vignette ─── */
function CRTOverlay() {
  return (
    <>
      <div style={{
        position: "fixed", inset: 0, zIndex: 60, pointerEvents: "none",
        background: "repeating-linear-gradient(0deg, rgba(255,255,255,0.035) 0 1px, transparent 1px 3px)",
        mixBlendMode: "overlay",
      }} />
      <div style={{
        position: "fixed", inset: 0, zIndex: 61, pointerEvents: "none", opacity: 0.028,
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='140' height='140' filter='url(%23n)'/%3E%3C/svg%3E")`,
        animation: "flicker 0.4s steps(4) infinite",
      }} />
      <div style={{
        position: "fixed", inset: 0, zIndex: 62, pointerEvents: "none",
        background: "radial-gradient(ellipse 130% 100% at 50% 42%, transparent 55%, rgba(0,0,0,0.55) 100%)",
      }} />
    </>
  );
}

/* ─── Viewport HUD corner brackets ─── */
function ViewportHUD() {
  const mk = (pos: React.CSSProperties, borders: React.CSSProperties): React.CSSProperties => ({
    position: "fixed", width: 46, height: 46, zIndex: 55, pointerEvents: "none",
    opacity: 0.35, ...pos, ...borders,
  });
  const b = `1px solid rgba(0,240,255,0.6)`;
  return (
    <>
      <div style={mk({ top: 10, left: 10 }, { borderTop: b, borderLeft: b })} />
      <div style={mk({ top: 10, right: 10 }, { borderTop: b, borderRight: b })} />
      <div style={mk({ bottom: 10, left: 10 }, { borderBottom: b, borderLeft: b })} />
      <div style={mk({ bottom: 10, right: 10 }, { borderBottom: b, borderRight: b })} />
      <div style={{ position: "fixed", bottom: 14, right: 66, zIndex: 55, pointerEvents: "none", fontSize: 8, letterSpacing: 3, color: "rgba(0,240,255,0.3)", fontFamily: FONT_MONO, animation: "blink 3s infinite" }}>
        SYS.NOMINAL
      </div>
    </>
  );
}

/* ═══════════ CHASSIS COMPONENTS ═══════════ */

/* ─── Angular sci-fi panel (cut-corner chassis) ─── */
function Panel({ accent = C.cyan, title, icon, right, children, pad = 16, style }: {
  accent?: string;
  title?: string;
  icon?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  pad?: number;
  style?: React.CSSProperties;
}) {
  return (
    <div style={{
      position: "relative", clipPath: CUT, padding: 1,
      background: `linear-gradient(165deg, ${accent}70, ${accent}14 32%, rgba(24,38,58,0.55) 60%, ${accent}40)`,
      ...style,
    }}>
      <div style={{
        clipPath: CUT, padding: pad, position: "relative", height: "100%",
        background: "linear-gradient(170deg, rgba(9,16,27,0.93), rgba(4,8,15,0.92))",
        backdropFilter: "blur(6px)",
      }}>
        {title !== undefined && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
            <div style={{ display: "flex", gap: 3 }}>
              {[0, 1, 2].map(i => (
                <div key={i} style={{
                  width: 6, height: 6, background: i === 0 ? accent : accent + "45",
                  clipPath: "polygon(50% 0, 100% 50%, 50% 100%, 0 50%)",
                  boxShadow: i === 0 ? `0 0 6px ${accent}` : "none",
                }} />
              ))}
            </div>
            {icon && <span style={{ fontSize: 13, filter: `drop-shadow(0 0 5px ${accent}88)` }}>{icon}</span>}
            <span style={{ fontSize: 10, letterSpacing: 3, color: "rgba(185,225,245,0.6)", textTransform: "uppercase", fontWeight: 700, fontFamily: FONT_MONO }}>{title}</span>
            <div style={{ flex: 1 }} />
            {right}
          </div>
        )}
        {/* edge tick marks */}
        <div style={{ position: "absolute", top: 0, left: "50%", transform: "translateX(-50%)", width: 30, height: 1.5, background: `linear-gradient(90deg, transparent, ${accent}77, transparent)` }} />
        <div style={{ position: "absolute", bottom: 0, left: "50%", transform: "translateX(-50%)", width: 30, height: 1.5, background: `linear-gradient(90deg, transparent, ${accent}55, transparent)` }} />
        {children}
      </div>
    </div>
  );
}

/* ─── Telemetry ticker ─── */
function TelemetryBar({ netInfo, deviceNet }: { netInfo: NetInfo | null; deviceNet: DeviceNet }) {
  const sid = useMemo(() => Math.random().toString(16).slice(2, 10).toUpperCase(), []);
  const node = useMemo(() =>
    String.fromCharCode(65 + Math.floor(Math.random() * 26)) +
    String.fromCharCode(65 + Math.floor(Math.random() * 26)), []);
  const items = [
    ["SESSION", sid],
    ["NODE", `CF-EDGE-${node}`],
    ["PROTO", "HTTPS/2"],
    ["ENC", "AES-256-GCM"],
    ["IP", netInfo?.ip || "SCANNING"],
    ["GEO", netInfo && netInfo.lat ? `${netInfo.lat.toFixed(2)} / ${netInfo.lon.toFixed(2)}` : "TRIANGULATING"],
    ["LINK", deviceNet.effectiveType !== "unknown" ? deviceNet.effectiveType.toUpperCase() : "AUTO"],
    ["STATE", deviceNet.online ? "UPLINK READY" : "OFFLINE"],
  ];
  const strip = (key: number) => (
    <div key={key} style={{ display: "flex", alignItems: "center", gap: 26, flexShrink: 0 }}>
      {items.map(([k, v], i) => (
        <span key={i} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 9, letterSpacing: 2, fontFamily: FONT_MONO, whiteSpace: "nowrap" }}>
          <span style={{ color: "rgba(0,240,255,0.45)" }}>{k}</span>
          <span style={{ color: "rgba(217,242,255,0.5)" }}>{v}</span>
          <span style={{ color: "rgba(255,45,120,0.35)", marginLeft: 12 }}>◆</span>
        </span>
      ))}
    </div>
  );
  return (
    <div style={{
      position: "relative", overflow: "hidden", borderTop: "1px solid rgba(0,240,255,0.08)",
      borderBottom: "1px solid rgba(0,240,255,0.08)", background: "rgba(4,8,15,0.6)",
      padding: "5px 0",
    }}>
      <div style={{ display: "flex", width: "max-content", animation: "marquee 38s linear infinite" }}>
        {strip(0)}{strip(1)}
      </div>
    </div>
  );
}

/* ─── Cockpit Gauge ─── */
function Gauge({ value, max, color, label, active }: { value: number; max: number; color: string; label: string; active: boolean }) {
  const size = 280, sw = 12;
  const r = (size - sw * 2) / 2 - 26;
  const circ = 2 * Math.PI * r;
  const startA = 135, arcA = 270;
  const pct = Math.min(value / max, 1);
  const dash = circ * (arcA / 360);
  const off = dash * (1 - pct);
  const cx = size / 2, cy = size / 2;
  const startRad = (startA * Math.PI) / 180;
  const endRad = ((startA + arcA) * Math.PI) / 180;
  const x1 = cx + Math.cos(startRad) * r, y1 = cy + Math.sin(startRad) * r;
  const x2 = cx + Math.cos(endRad) * r, y2 = cy + Math.sin(endRad) * r;
  const arc = `M ${x1} ${y1} A ${r} ${r} 0 1 1 ${x2} ${y2}`;
  const needleA = startA + pct * arcA;
  const needleLen = r - 20;

  const ticks = [];
  for (let i = 0; i <= 40; i++) {
    const a = startA + (i / 40) * arcA;
    const rad = (a * Math.PI) / 180;
    const major = i % 8 === 0;
    const ir = r - (major ? 15 : 9), or = r - 3;
    const on = i / 40 <= pct;
    ticks.push(
      <line key={i}
        x1={cx + Math.cos(rad) * ir} y1={cy + Math.sin(rad) * ir}
        x2={cx + Math.cos(rad) * or} y2={cy + Math.sin(rad) * or}
        stroke={on ? color : "rgba(160,210,240,0.13)"}
        strokeWidth={major ? 2.4 : 1}
        style={on ? { filter: `drop-shadow(0 0 3px ${color})` } : undefined}
      />
    );
  }
  const labs = [];
  for (let i = 0; i <= 5; i++) {
    const a = startA + (i / 5) * arcA;
    const rad = (a * Math.PI) / 180;
    const lr = r - 31;
    labs.push(
      <text key={i} x={cx + Math.cos(rad) * lr} y={cy + Math.sin(rad) * lr}
        textAnchor="middle" dominantBaseline="middle"
        fill="rgba(160,210,240,0.4)" fontSize="9" fontFamily={FONT_MONO}>
        {Math.round((i / 5) * max)}
      </text>
    );
  }

  return (
    <div style={{ position: "relative", display: "inline-flex", flexDirection: "column", alignItems: "center" }} className="boot-in">
      <svg width={size} height={size} style={{ filter: `drop-shadow(0 0 22px ${color}26)`, maxWidth: "100%", height: "auto" }}>
        <defs>
          <linearGradient id="gauge-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={color} />
            <stop offset="100%" stopColor={color + "80"} />
          </linearGradient>
          <linearGradient id="bezel-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="rgba(170,225,255,0.4)" />
            <stop offset="0.45" stopColor="rgba(45,70,100,0.12)" />
            <stop offset="1" stopColor="rgba(170,225,255,0.32)" />
          </linearGradient>
        </defs>

        {/* bezel rings */}
        <circle cx={cx} cy={cy} r={r + 29} fill="none" stroke="url(#bezel-grad)" strokeWidth={1.6} />
        <circle cx={cx} cy={cy} r={r + 23} fill="none" stroke={color + "16"} strokeWidth={1} strokeDasharray="2 7"
          style={{ animation: "spin-slow 42s linear infinite", transformOrigin: `${cx}px ${cy}px` }} />
        <circle cx={cx} cy={cy} r={r + 17} fill="none" stroke={color + "0d"} strokeWidth={5} />

        {/* base + active arcs */}
        <path d={arc} fill="none" stroke="rgba(140,190,230,0.09)" strokeWidth={sw} strokeLinecap="round" />
        <path d={arc} fill="none" stroke="url(#gauge-grad)" strokeWidth={sw} strokeLinecap="round"
          strokeDasharray={dash} strokeDashoffset={off}
          style={{ transition: "stroke-dashoffset 0.4s ease-out", filter: `drop-shadow(0 0 10px ${color})` }} />

        {ticks}{labs}

        {/* needle */}
        <g style={{
          transform: `rotate(${needleA}deg)`, transformOrigin: `${cx}px ${cy}px`,
          transition: "transform 0.45s cubic-bezier(0.2, 0.8, 0.25, 1)",
        }}>
          <line x1={cx - 16} y1={cy} x2={cx + needleLen} y2={cy} stroke={color} strokeWidth={2.4}
            style={{ filter: `drop-shadow(0 0 6px ${color})` }} />
          <polygon points={`${cx + needleLen + 4},${cy} ${cx + needleLen - 8},${cy - 4} ${cx + needleLen - 8},${cy + 4}`} fill={color} />
        </g>

        {/* hub */}
        <circle cx={cx} cy={cy} r={56} fill="rgba(3,7,13,0.92)" stroke={color + "33"} strokeWidth={1} />
        <circle cx={cx} cy={cy} r={56} fill="none" stroke={color + "14"} strokeWidth={5} />
        {active && (
          <circle cx={cx} cy={cy} r={49} fill="none" stroke={color + "22"} strokeWidth={1} strokeDasharray="4 10"
            style={{ animation: "spin-reverse 9s linear infinite", transformOrigin: `${cx}px ${cy}px` }} />
        )}
        <circle cx={cx} cy={cy} r={6} fill={color} style={{ filter: `drop-shadow(0 0 7px ${color})` }} />
      </svg>

      {/* digital readout */}
      <div style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)", textAlign: "center", paddingTop: 6 }}>
        <div style={{ fontSize: 8, letterSpacing: 3, color: "rgba(160,215,245,0.42)", fontFamily: FONT_MONO, textTransform: "uppercase", marginBottom: 3 }}>Link Speed</div>
        <div style={{ fontSize: 42, fontWeight: 800, color, letterSpacing: 1, textShadow: `0 0 26px ${color}a5`, fontFamily: FONT_DISPLAY, lineHeight: 1, transition: "color 0.3s" }}>
          {value.toFixed(1)}
        </div>
        <div style={{ fontSize: 10, letterSpacing: 5, color: color + "90", textTransform: "uppercase", fontFamily: FONT_MONO, marginTop: 3 }}>Mbps</div>
      </div>

      {/* phase label banner */}
      <div style={{
        marginTop: 2, padding: "5px 22px",
        clipPath: "polygon(12px 0, 100% 0, calc(100% - 12px) 100%, 0 100%)",
        background: `linear-gradient(90deg, transparent, ${color}24, transparent)`,
        fontSize: 12, fontWeight: 700, letterSpacing: 7, textTransform: "uppercase",
        color, textShadow: `0 0 12px ${color}80`, fontFamily: FONT_DISPLAY,
      }}>
        {label}
      </div>
    </div>
  );
}

/* ─── Live throughput wave ─── */
function Wave({ active, speed, color }: { active: boolean; speed: number; color: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const data = useRef<number[]>(new Array(100).fill(0));
  const t = useRef(0);
  useEffect(() => {
    const c = ref.current!;
    const ctx = c.getContext("2d")!;
    let id = 0;
    const draw = () => {
      const w = c.width, h = c.height;
      t.current += 0.05;
      ctx.clearRect(0, 0, w, h);

      // grid
      ctx.strokeStyle = "rgba(150,220,255,0.055)";
      ctx.lineWidth = 1;
      for (let gx = 0; gx <= 8; gx++) { ctx.beginPath(); ctx.moveTo((gx / 8) * w, 0); ctx.lineTo((gx / 8) * w, h); ctx.stroke(); }
      for (let gy = 1; gy <= 2; gy++) { ctx.beginPath(); ctx.moveTo(0, (gy / 3) * h); ctx.lineTo(w, (gy / 3) * h); ctx.stroke(); }

      if (active) {
        const n = (speed / 400) + Math.sin(t.current * 3) * 0.1 + Math.sin(t.current * 11) * 0.05;
        data.current.push(Math.max(0, Math.min(1, n)));
      } else {
        data.current.push((data.current[data.current.length - 1] || 0) * 0.93);
      }
      if (data.current.length > 100) data.current.shift();

      const gr = ctx.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, color + "38"); gr.addColorStop(1, color + "00");
      ctx.beginPath(); ctx.moveTo(0, h);
      data.current.forEach((v, i) => { const x = (i / 99) * w, y = h - v * h * 0.85; i === 0 ? ctx.lineTo(x, y) : ctx.lineTo(x, y); });
      ctx.lineTo(w, h); ctx.closePath(); ctx.fillStyle = gr; ctx.fill();

      ctx.beginPath();
      data.current.forEach((v, i) => { const x = (i / 99) * w, y = h - v * h * 0.85; i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); });
      ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.shadowColor = color; ctx.shadowBlur = 8; ctx.stroke(); ctx.shadowBlur = 0;

      // sweep line
      if (active) {
        const sx = (t.current * 90) % (w + 60) - 30;
        const sg = ctx.createLinearGradient(sx - 26, 0, sx, 0);
        sg.addColorStop(0, "rgba(255,255,255,0)");
        sg.addColorStop(1, "rgba(255,255,255,0.12)");
        ctx.fillStyle = sg;
        ctx.fillRect(sx - 26, 0, 26, h);
        const lv = data.current[data.current.length - 1];
        ctx.beginPath(); ctx.arc(w - 1, h - lv * h * 0.85, 3, 0, Math.PI * 2);
        ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 12; ctx.fill(); ctx.shadowBlur = 0;
      }
      id = requestAnimationFrame(draw);
    };
    c.width = 600; c.height = 100;
    draw();
    return () => cancelAnimationFrame(id);
  }, [active, speed, color]);
  return <canvas ref={ref} style={{ width: "100%", height: 54, display: "block" }} />;
}

/* ─── Stat cell ─── */
function Stat({ label, value, unit, color, icon, pct }: { label: string; value: string; unit: string; color: string; icon: string; pct: number }) {
  return (
    <div style={{ position: "relative", clipPath: CUT, padding: 1, background: `linear-gradient(160deg, ${color}60, ${color}10 40%, rgba(24,38,58,0.5) 65%, ${color}35)` }}>
      <div style={{ clipPath: CUT, background: "linear-gradient(170deg, rgba(9,16,27,0.93), rgba(4,8,15,0.92))", padding: "12px 14px", position: "relative" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
          <div style={{
            width: 38, height: 38, flexShrink: 0,
            clipPath: "polygon(25% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%)",
            background: `linear-gradient(160deg, ${color}35, ${color}0a)`,
            border: "none",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 17, boxShadow: `0 0 14px ${color}22`,
          }}>{icon}</div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 9, letterSpacing: 3, color: "rgba(185,225,245,0.45)", textTransform: "uppercase", fontWeight: 700, fontFamily: FONT_MONO }}>{label}</div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 5, marginTop: 1 }}>
              <span style={{ fontSize: 22, fontWeight: 800, color, textShadow: `0 0 14px ${color}80`, fontFamily: FONT_DISPLAY }}>{value}</span>
              <span style={{ fontSize: 9, letterSpacing: 2, color: color + "70", textTransform: "uppercase", fontFamily: FONT_MONO }}>{unit}</span>
            </div>
          </div>
        </div>
        {/* level bar */}
        <div style={{ marginTop: 9, height: 3, background: "rgba(140,200,240,0.07)", clipPath: "polygon(0 0, 100% 0, calc(100% - 3px) 100%, 0 100%)" }}>
          <div style={{ height: "100%", width: `${Math.min(1, Math.max(0, pct)) * 100}%`, background: `linear-gradient(90deg, ${color}55, ${color})`, boxShadow: `0 0 8px ${color}80`, transition: "width 0.4s ease-out" }} />
        </div>
      </div>
    </div>
  );
}

/* ─── Info Row ─── */
function InfoRow({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "6px 0", borderBottom: "1px solid rgba(140,200,240,0.06)", gap: 10 }}>
      <span style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 9, letterSpacing: 2, color: "rgba(185,225,245,0.38)", textTransform: "uppercase", fontWeight: 600, fontFamily: FONT_MONO, flexShrink: 0 }}>
        <span style={{ width: 4, height: 4, background: color + "66", clipPath: "polygon(50% 0, 100% 50%, 50% 100%, 0 50%)" }} />
        {label}
      </span>
      <span style={{ fontSize: 11, fontFamily: FONT_MONO, color, textShadow: `0 0 7px ${color}40`, maxWidth: 170, textAlign: "right", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{value}</span>
    </div>
  );
}

/* ─── Segmented progress bar ─── */
function SegBar({ pct, color }: { pct: number; color: string }) {
  const segs = 26;
  const filled = Math.round(pct * segs);
  return (
    <div style={{ display: "flex", gap: 3, justifyContent: "center", marginTop: 10 }}>
      {Array.from({ length: segs }).map((_, i) => (
        <div key={i} style={{
          width: 6, height: 11, transform: "skewX(-14deg)",
          background: i < filled ? color : "rgba(140,200,240,0.07)",
          boxShadow: i < filled ? `0 0 6px ${color}70` : "none",
          transition: "background 0.2s",
        }} />
      ))}
    </div>
  );
}

/* ─── Hex phase steps ─── */
function PhaseSteps({ phase }: { phase: Phase }) {
  const steps = ["init", "ping", "download", "upload", "done"];
  const labels = ["Calibrate", "Latency", "Downlink", "Uplink", "Report"];
  const ci = steps.indexOf(phase);
  const hex = "polygon(25% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%)";
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 4, marginBottom: 18, flexWrap: "wrap" }} className="boot-in">
      {steps.map((s, i) => {
        const active = i <= ci;
        const current = i === ci && phase !== "idle" && phase !== "done";
        return (
          <div key={s} style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <div style={{
              width: 30, height: 30, clipPath: hex, padding: 1.5,
              background: active ? `linear-gradient(160deg, ${C.cyan}, ${C.cyan}50)` : "rgba(140,200,240,0.12)",
              boxShadow: current ? `0 0 14px ${C.cyan}60` : "none",
              transition: "all 0.3s",
            }}>
              <div style={{
                width: "100%", height: "100%", clipPath: hex,
                background: active ? "rgba(0,50,60,0.9)" : "rgba(6,10,18,0.9)",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 9, fontWeight: 700, fontFamily: FONT_MONO,
                color: active ? C.cyan : "rgba(160,210,240,0.25)",
                animation: current ? "pulse-glow 1s ease-in-out infinite" : "none",
              }}>
                {i < ci ? "✓" : String(i + 1).padStart(2, "0")}
              </div>
            </div>
            <span style={{
              fontSize: 9, letterSpacing: 2, textTransform: "uppercase", fontFamily: FONT_MONO,
              color: active ? C.cyan + "90" : "rgba(160,210,240,0.16)",
            }}>{labels[i]}</span>
            {i < steps.length - 1 && (
              <div style={{ width: 22, height: 1, margin: "0 2px", background: i < ci ? `linear-gradient(90deg, ${C.cyan}70, ${C.cyan}30)` : "rgba(140,200,240,0.08)" }} />
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ─── Quality Badge ─── */
function QualityBadge({ dl }: { dl: number }) {
  const grade = dl > 100 ? "EXCELLENT" : dl > 50 ? "GREAT" : dl > 20 ? "GOOD" : dl > 5 ? "FAIR" : "SLOW";
  const c = dl > 100 ? C.green : dl > 50 ? C.cyan : dl > 20 ? C.amber : C.red;
  const bars = dl > 100 ? 5 : dl > 50 ? 4 : dl > 20 ? 3 : dl > 5 ? 2 : 1;
  return (
    <Panel accent={c} pad={14}>
      <div style={{ textAlign: "center" }}>
        <div style={{ fontSize: 9, letterSpacing: 3, color: "rgba(185,225,245,0.4)", textTransform: "uppercase", fontFamily: FONT_MONO, marginBottom: 6 }}>Signal Grade</div>
        <div style={{ fontSize: 20, fontWeight: 800, color: c, fontFamily: FONT_DISPLAY, letterSpacing: 3, textShadow: `0 0 20px ${c}80` }}>{grade}</div>
        <div style={{ display: "flex", justifyContent: "center", gap: 4, marginTop: 9 }}>
          {[1, 2, 3, 4, 5].map(i => (
            <div key={i} style={{
              width: 20, height: 6, transform: "skewX(-18deg)",
              background: i <= bars ? c : "rgba(140,200,240,0.08)",
              boxShadow: i <= bars ? `0 0 8px ${c}60` : "none",
            }} />
          ))}
        </div>
      </div>
    </Panel>
  );
}

/* ─── History ─── */
function History({ data, onClear }: { data: Result[]; onClear: () => void }) {
  if (!data.length) return null;
  const mx = Math.max(...data.map(d => Math.max(d.dl, d.ul)), 10);
  return (
    <Panel accent={C.purple} title={`Flight Recorder · ${data.length} logs`} icon="▤" style={{ marginTop: 16 }}
      right={
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <span style={{ fontSize: 9, color: "rgba(185,225,245,0.35)", fontFamily: FONT_MONO }}>
            <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%", background: C.cyan, marginRight: 4, boxShadow: `0 0 5px ${C.cyan}` }} />DL
          </span>
          <span style={{ fontSize: 9, color: "rgba(185,225,245,0.35)", fontFamily: FONT_MONO }}>
            <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%", background: C.pink, marginRight: 4, boxShadow: `0 0 5px ${C.pink}` }} />UL
          </span>
          <button onClick={onClear}
            style={{
              fontSize: 8, letterSpacing: 2, color: "#ff3b5c99", background: "rgba(255,59,92,0.08)",
              border: "1px solid rgba(255,59,92,0.25)", padding: "3px 10px", cursor: "pointer",
              textTransform: "uppercase", fontFamily: FONT_MONO, transition: "all 0.3s",
              clipPath: "polygon(6px 0, 100% 0, calc(100% - 6px) 100%, 0 100%)",
            }}
            onMouseEnter={e => { e.currentTarget.style.background = "rgba(255,59,92,0.22)"; e.currentTarget.style.color = C.red; }}
            onMouseLeave={e => { e.currentTarget.style.background = "rgba(255,59,92,0.08)"; e.currentTarget.style.color = "#ff3b5c99"; }}>
            ✕ Purge
          </button>
        </div>
      }>
      {/* Detail table */}
      <div style={{ overflowX: "auto", marginBottom: 14 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 10, fontFamily: FONT_MONO }}>
          <thead>
            <tr>
              {["#", "Time", "Download", "Upload", "Ping", "Jitter"].map(h => (
                <th key={h} style={{ padding: "5px 6px", textAlign: "left", fontSize: 8, letterSpacing: 2, color: "rgba(185,225,245,0.4)", textTransform: "uppercase", borderBottom: `1px solid ${C.purple}30` }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((r, i) => (
              <tr key={i} style={{ borderBottom: "1px solid rgba(140,200,240,0.04)" }}>
                <td style={{ padding: "5px 6px", color: "rgba(160,210,240,0.3)" }}>{String(i + 1).padStart(2, "0")}</td>
                <td style={{ padding: "5px 6px", color: "rgba(217,242,255,0.5)" }}>{r.time}</td>
                <td style={{ padding: "5px 6px", color: C.cyan, textShadow: `0 0 6px ${C.cyan}40` }}>{r.dl.toFixed(2)} <span style={{ fontSize: 8, color: C.cyan + "60" }}>Mbps</span></td>
                <td style={{ padding: "5px 6px", color: C.pink, textShadow: `0 0 6px ${C.pink}40` }}>{r.ul.toFixed(2)} <span style={{ fontSize: 8, color: C.pink + "60" }}>Mbps</span></td>
                <td style={{ padding: "5px 6px", color: C.green }}>{r.ping.toFixed(1)} <span style={{ fontSize: 8, color: C.green + "60" }}>ms</span></td>
                <td style={{ padding: "5px 6px", color: C.purple }}>{r.jitter.toFixed(1)} <span style={{ fontSize: 8, color: C.purple + "60" }}>ms</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* Chart */}
      <div style={{ display: "flex", alignItems: "flex-end", gap: 6, height: 84 }}>
        {data.map((r, i) => (
          <div key={i} style={{ flex: 1, display: "flex", alignItems: "flex-end", gap: 2 }}>
            <div title={`${r.dl.toFixed(1)} Mbps`} style={{ flex: 1, minHeight: 4, height: `${(r.dl / mx) * 100}%`, background: `linear-gradient(to top, ${C.cyan}30, ${C.cyan})`, boxShadow: `0 0 8px ${C.cyan}50, inset 0 1px 0 rgba(255,255,255,0.35)`, clipPath: "polygon(0 4px, 4px 0, 100% 0, 100% 100%, 0 100%)", transition: "height 0.5s ease" }} />
            <div title={`${r.ul.toFixed(1)} Mbps`} style={{ flex: 1, minHeight: 4, height: `${(r.ul / mx) * 100}%`, background: `linear-gradient(to top, ${C.pink}30, ${C.pink})`, boxShadow: `0 0 8px ${C.pink}50, inset 0 1px 0 rgba(255,255,255,0.35)`, clipPath: "polygon(0 4px, 4px 0, 100% 0, 100% 100%, 0 100%)", transition: "height 0.5s ease" }} />
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 6, marginTop: 5 }}>
        {data.map((r, i) => (<div key={i} style={{ flex: 1, textAlign: "center", fontSize: 8, color: "rgba(160,210,240,0.28)", fontFamily: FONT_MONO }}>{r.time}</div>))}
      </div>
    </Panel>
  );
}

/* ─── Ping Radar ─── */
function PingRadar({ currentPing, pings }: { currentPing: number; pings: number[] }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "14px 0" }} className="boot-in">
      <div style={{ position: "relative", width: 214, height: 214 }}>
        {/* ring set */}
        {[0, 26, 52, 78].map(inset => (
          <div key={inset} style={{ position: "absolute", borderRadius: "50%", border: `1px solid rgba(0,240,255,${inset === 0 ? 0.3 : 0.12})`, inset }} />
        ))}
        {/* crosshairs */}
        <div style={{ position: "absolute", top: "50%", left: 0, right: 0, height: 1, background: "rgba(0,240,255,0.1)" }} />
        <div style={{ position: "absolute", left: "50%", top: 0, bottom: 0, width: 1, background: "rgba(0,240,255,0.1)" }} />
        {/* rotating conic sweep */}
        <div style={{
          position: "absolute", inset: 0, borderRadius: "50%", overflow: "hidden",
          WebkitMaskImage: "radial-gradient(circle, black 62%, transparent 63%)",
          maskImage: "radial-gradient(circle, black 62%, transparent 63%)",
        }}>
          <div style={{
            position: "absolute", inset: 0, borderRadius: "50%",
            background: `conic-gradient(from 0deg, ${C.cyan}66, transparent 80deg)`,
            animation: "radar-spin 2.2s linear infinite",
          }} />
        </div>
        {/* ping blips */}
        {pings.map((p, i) => {
          const ang = i * 2.399963 + 0.7;
          const rad = 22 + Math.min(80, (p / 220) * 80);
          const x = 107 + Math.cos(ang) * rad;
          const y = 107 + Math.sin(ang) * rad;
          const c = p < 30 ? C.green : p < 80 ? C.cyan : C.amber;
          return (
            <div key={i} style={{
              position: "absolute", left: x - 3, top: y - 3, width: 6, height: 6, borderRadius: "50%",
              background: c, boxShadow: `0 0 8px ${c}`,
              animation: `pulse-glow ${1.4 + (i % 3) * 0.3}s ease-in-out infinite`,
            }} />
          );
        })}
        {/* readout */}
        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
          <div style={{ fontSize: 42, fontWeight: 800, color: C.cyan, fontFamily: FONT_DISPLAY, textShadow: `0 0 22px ${C.cyan}a0`, lineHeight: 1 }}>{currentPing.toFixed(0)}</div>
          <div style={{ fontSize: 10, letterSpacing: 5, color: C.cyan + "70", fontFamily: FONT_MONO, marginTop: 3 }}>MS</div>
        </div>
      </div>
      {/* mini ping bars */}
      <div style={{ display: "flex", gap: 3, marginTop: 12, alignItems: "flex-end", height: 32 }}>
        {pings.map((p, i) => (
          <div key={i} style={{
            width: 5, borderRadius: 2,
            background: p < 30 ? C.green : p < 80 ? C.cyan : C.amber,
            height: Math.max(4, Math.min(30, p / 3)), transition: "height 0.3s",
            boxShadow: `0 0 5px ${(p < 30 ? C.green : p < 80 ? C.cyan : C.amber) + "50"}`,
          }} />
        ))}
        {Array.from({ length: Math.max(0, 10 - pings.length) }).map((_, i) => (
          <div key={`e-${i}`} style={{ width: 5, borderRadius: 2, height: 4, background: "rgba(140,200,240,0.1)" }} />
        ))}
      </div>
      <div style={{ marginTop: 10, fontSize: 10, letterSpacing: 4, color: "rgba(185,225,245,0.4)", textTransform: "uppercase", fontFamily: FONT_MONO }}>
        Triangulating Latency » {pings.length}/10
      </div>
    </div>
  );
}

/* ─── Init Loader ─── */
function InitLoader({ label }: { label: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "24px 0" }} className="boot-in">
      <div style={{ position: "relative", width: 148, height: 148 }}>
        {[0, 1, 2].map(i => (
          <div key={i} style={{ position: "absolute", inset: 0, animation: `${i % 2 === 0 ? "spin-slow" : "spin-reverse"} ${8 - i * 2}s linear infinite` }}>
            <svg viewBox="0 0 100 100" style={{ width: "100%", height: "100%" }}>
              <polygon points="50,3 92,26 92,74 50,97 8,74 8,26" fill="none" stroke={`rgba(0,240,255,${0.14 + i * 0.09})`} strokeWidth="0.7" strokeDasharray={`${10 + i * 5} ${6 + i * 3}`} />
            </svg>
          </div>
        ))}
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{
            width: 66, height: 66, borderRadius: "50%",
            border: `1px solid rgba(0,240,255,0.3)`,
            display: "flex", alignItems: "center", justifyContent: "center",
            boxShadow: `0 0 34px rgba(0,240,255,0.2), inset 0 0 18px rgba(0,240,255,0.08)`,
            animation: "float-y 3s ease-in-out infinite",
          }}>
            <span style={{ fontSize: 24, animation: "spin-slow 3s linear infinite" }}>🛰</span>
          </div>
        </div>
      </div>
      {/* scan bar */}
      <div style={{ width: 220, height: 2, marginTop: 18, background: "rgba(140,200,240,0.08)", overflow: "hidden", position: "relative" }}>
        <div style={{ position: "absolute", top: 0, left: 0, width: 60, height: 2, background: `linear-gradient(90deg, transparent, ${C.cyan}, transparent)`, animation: "init-scan 1.2s linear infinite" }} />
      </div>
      <div style={{ marginTop: 14, fontSize: 10, letterSpacing: 3, color: C.cyan + "70", textTransform: "uppercase", fontFamily: FONT_MONO, animation: "blink 1.6s infinite", textAlign: "center", maxWidth: 280 }}>
        {label}
      </div>
    </div>
  );
}

/* ─── Holo button ─── */
function HoloButton({ color, onClick, children, subtle }: { color: string; onClick: () => void; children: React.ReactNode; subtle?: boolean }) {
  const clip = "polygon(14px 0, 100% 0, 100% calc(100% - 14px), calc(100% - 14px) 100%, 0 100%, 0 14px)";
  return (
    <div style={{ filter: `drop-shadow(0 0 ${subtle ? 10 : 22}px ${color}${subtle ? "30" : "45"})`, transition: "filter 0.3s", display: "inline-block" }}>
      <div style={{ clipPath: clip, padding: 1.5, background: `linear-gradient(120deg, ${color}aa, ${color}30 40%, ${color}70)` }}>
        <button onClick={onClick}
          style={{
            position: "relative", clipPath: clip, overflow: "hidden",
            padding: subtle ? "11px 30px" : "15px 44px",
            background: `linear-gradient(140deg, rgba(6,12,20,0.95), rgba(10,18,30,0.9)), linear-gradient(135deg, ${color}26, transparent)`,
            color, fontSize: subtle ? 12 : 14, fontWeight: 700,
            fontFamily: FONT_DISPLAY, letterSpacing: subtle ? 3 : 5,
            textTransform: "uppercase", cursor: "pointer",
            textShadow: `0 0 14px ${color}90`, border: "none",
            transition: "all 0.25s",
          }}
          onMouseEnter={e => { e.currentTarget.style.letterSpacing = subtle ? "4px" : "6px"; e.currentTarget.style.background = `linear-gradient(140deg, rgba(10,20,32,0.95), rgba(14,26,42,0.92)), linear-gradient(135deg, ${color}40, transparent)`; }}
          onMouseLeave={e => { e.currentTarget.style.letterSpacing = subtle ? "3px" : "5px"; e.currentTarget.style.background = `linear-gradient(140deg, rgba(6,12,20,0.95), rgba(10,18,30,0.9)), linear-gradient(135deg, ${color}26, transparent)`; }}>
          {!subtle && (
            <div style={{
              position: "absolute", top: 0, bottom: 0, width: 34,
              background: `linear-gradient(90deg, transparent, rgba(255,255,255,0.14), transparent)`,
              animation: "shine-sweep 3.4s ease-in-out infinite", pointerEvents: "none",
            }} />
          )}
          {children}
        </button>
      </div>
    </div>
  );
}

/* ─── Mini tag ─── */
function MiniTag({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div style={{
      display: "flex", alignItems: "center", gap: 5, background: color + "0d",
      border: `1px solid ${color}26`, padding: "3px 9px",
      clipPath: "polygon(6px 0, 100% 0, calc(100% - 6px) 100%, 0 100%)",
    }}>
      <span style={{ fontSize: 8, color: "rgba(185,225,245,0.4)", fontFamily: FONT_MONO }}>{label}</span>
      <span style={{ fontSize: 9, fontWeight: 700, fontFamily: FONT_MONO, color, textShadow: `0 0 6px ${color}60` }}>{value}</span>
    </div>
  );
}

/* ═══════════════════ MAIN APP ═══════════════════ */
export default function App() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [curSpeed, setCurSpeed] = useState(0);
  const [dlProgress, setDlProgress] = useState(0);
  const [ulProgress, setUlProgress] = useState(0);
  const [dl, setDl] = useState(0);
  const [ul, setUl] = useState(0);
  const [pingVal, setPingVal] = useState(0);
  const [jitterVal, setJitterVal] = useState(0);
  const [pingList, setPingList] = useState<number[]>([]);
  const [history, setHistory] = useState<Result[]>(() => {
    try {
      const saved = localStorage.getItem("unknown_speedtest_history");
      if (saved) return JSON.parse(saved);
    } catch { /* ignore */ }
    return [];
  });
  const [netInfo, setNetInfo] = useState<NetInfo | null>(null);
  const [deviceNet, setDeviceNet] = useState<DeviceNet>(getDeviceNet());
  const [loadingInfo, setLoadingInfo] = useState(true);
  const abortRef = useRef<AbortController | null>(null);
  const running = useRef(false);

  const isActive = phase !== "idle" && phase !== "done";

  useEffect(() => {
    try { localStorage.setItem("unknown_speedtest_history", JSON.stringify(history)); } catch { /* ignore */ }
  }, [history]);

  useEffect(() => {
    fetchNetInfo().then(info => { setNetInfo(info); setLoadingInfo(false); });
  }, []);

  useEffect(() => {
    const update = () => setDeviceNet(getDeviceNet());
    const nav = navigator as any;
    const conn = nav.connection || nav.mozConnection || nav.webkitConnection;
    if (conn) conn.addEventListener("change", update);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    const interval = setInterval(update, 2000);
    return () => {
      if (conn) conn.removeEventListener("change", update);
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
      clearInterval(interval);
    };
  }, []);

  const startTest = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    abortRef.current = new AbortController();
    const signal = abortRef.current.signal;

    setDl(0); setUl(0); setPingVal(0); setJitterVal(0); setCurSpeed(0);
    setDlProgress(0); setUlProgress(0); setPingList([]);

    // 1. Init - fetch fresh network info
    setPhase("init");
    try {
      const info = await fetchNetInfo();
      setNetInfo(info);
    } catch { /* keep existing */ }
    setDeviceNet(getDeviceNet());
    if (!running.current) return;

    // 2. Ping test
    setPhase("ping");
    const pingResults: number[] = [];
    const pingUrl = "https://speed.cloudflare.com/__down?bytes=0";
    for (let i = 0; i < 10; i++) {
      if (!running.current) return;
      try {
        const t0 = performance.now();
        await fetch(pingUrl + "&_=" + Date.now() + Math.random(), { cache: "no-store", mode: "cors", signal });
        const t1 = performance.now();
        const p = t1 - t0;
        pingResults.push(p);
        setPingList([...pingResults]);
        const sorted = [...pingResults].sort((a, b) => a - b);
        const trimmed = sorted.length > 3 ? sorted.slice(1, -1) : sorted;
        const avg = trimmed.reduce((a, b) => a + b, 0) / trimmed.length;
        setPingVal(avg);
        let j = 0;
        for (let k = 1; k < trimmed.length; k++) j += Math.abs(trimmed[k] - trimmed[k - 1]);
        setJitterVal(trimmed.length > 1 ? j / (trimmed.length - 1) : 0);
      } catch { /* skip */ }
      await new Promise(r => setTimeout(r, 150));
    }
    if (!running.current) return;

    // 3. Download test
    setPhase("download");
    const dlResult = await measureDownload((speed, prog) => {
      setCurSpeed(speed); setDl(speed); setDlProgress(prog);
    }, signal);
    setDl(dlResult); setCurSpeed(0);
    if (!running.current) return;

    // 4. Upload test
    setPhase("upload");
    const ulResult = await measureUpload((speed, prog) => {
      setCurSpeed(speed); setUl(speed); setUlProgress(prog);
    }, signal);
    setUl(ulResult); setCurSpeed(0);
    if (!running.current) return;

    // Done
    setPhase("done");
    const now = new Date();
    const ts = `${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}`;
    setHistory(h => [...h.slice(-9), { dl: dlResult, ul: ulResult, ping: pingVal, jitter: jitterVal, time: ts }]);
    running.current = false;
  }, []);

  const cancel = useCallback(() => {
    running.current = false;
    abortRef.current?.abort();
    setPhase("idle"); setCurSpeed(0);
  }, []);

  // Scanline beam while active
  const [scanY, setScanY] = useState(0);
  useEffect(() => {
    if (!isActive) return;
    let id = 0;
    const go = () => { setScanY(p => (p + 1.5) % (window.innerHeight + 4)); id = requestAnimationFrame(go); };
    id = requestAnimationFrame(go);
    return () => cancelAnimationFrame(id);
  }, [isActive]);

  const progressText =
    phase === "download" ? `DOWNLINK STREAM » ${Math.round(dlProgress * 100)}%`
    : phase === "upload" ? `UPLINK STREAM » ${Math.round(ulProgress * 100)}%`
    : phase === "ping" ? `TRIANGULATING LATENCY » ${pingList.length}/10`
    : phase === "init" ? "CALIBRATING SENSOR ARRAY…"
    : phase === "done" ? "✦ ANALYSIS COMPLETE"
    : "⟡ SYSTEM READY · AWAITING COMMAND";

  const segPct = phase === "download" ? dlProgress : phase === "upload" ? ulProgress : phase === "ping" ? pingList.length / 10 : 0;
  const segColor = phase === "upload" ? C.pink : C.cyan;

  return (
    <div style={{ minHeight: "100vh", position: "relative", overflow: "hidden", background: C.ink }}>
      <SpaceBG />
      <CRTOverlay />
      <ViewportHUD />
      {isActive && (
        <>
          <div style={{ position: "fixed", left: 0, right: 0, top: scanY - 14, height: 30, zIndex: 10, background: `linear-gradient(180deg, transparent, ${C.cyan}12, transparent)`, pointerEvents: "none" }} />
          <div style={{ position: "fixed", left: 0, right: 0, top: scanY, height: 2, zIndex: 10, background: `linear-gradient(90deg, transparent, rgba(0,240,255,0.4), transparent)`, pointerEvents: "none" }} />
        </>
      )}

      {/* ─── Header ─── */}
      <header style={{ position: "relative", zIndex: 20, padding: "16px 22px 12px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }} className="boot-in">
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ position: "relative", width: 52, height: 52 }}>
            <div style={{ position: "absolute", inset: 0, borderRadius: "50%", border: "1px dashed rgba(0,240,255,0.35)", animation: "spin-slow 14s linear infinite" }} />
            <div style={{ position: "absolute", inset: 4, borderRadius: "50%", border: `1px solid rgba(255,45,120,0.25)`, animation: "spin-reverse 20s linear infinite" }} />
            <img src="/Logo.png" alt="Logo" style={{ position: "absolute", inset: 8, width: 36, height: 36, borderRadius: 9, border: `1px solid rgba(0,240,255,0.3)`, boxShadow: `0 0 18px rgba(0,240,255,0.25)`, objectFit: "cover" }} />
          </div>
          <div>
            <div style={{ fontSize: 17, fontWeight: 800, fontFamily: FONT_DISPLAY, letterSpacing: 2, animation: "flicker 6s infinite" }}>
              <span className="glitch" data-text="UNKNOWN" style={{ color: C.cyan, textShadow: `0 0 14px ${C.cyan}90` }}>UNKNOWN</span>{" "}
              <span className="glitch" data-text="SPEED TEST" style={{ color: C.pink, textShadow: `0 0 14px ${C.pink}90` }}>SPEED TEST</span>
            </div>
            <div style={{ fontSize: 8, letterSpacing: 4, color: "rgba(185,225,245,0.35)", textTransform: "uppercase", fontFamily: FONT_MONO, marginTop: 3 }}>
              Orbital Network Diagnostics · v3.1
            </div>
          </div>
        </div>
        {/* Status pill */}
        <div style={{ clipPath: CUT, padding: 1, background: `linear-gradient(160deg, ${deviceNet.online ? C.green : C.red}66, rgba(24,38,58,0.5) 60%)` }}>
          <div style={{ clipPath: CUT, background: "rgba(5,9,16,0.92)", padding: "7px 16px", display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 7, height: 7, borderRadius: "50%", background: deviceNet.online ? C.green : C.red, boxShadow: `0 0 9px ${deviceNet.online ? C.green : C.red}`, animation: "pulse-glow 2s ease-in-out infinite" }} />
            <span style={{ fontSize: 9, letterSpacing: 3, color: "rgba(217,242,255,0.5)", textTransform: "uppercase", fontFamily: FONT_MONO }}>{deviceNet.online ? "Online" : "Offline"}</span>
            {deviceNet.effectiveType !== "unknown" && (
              <>
                <div style={{ width: 1, height: 12, background: "rgba(140,200,240,0.15)" }} />
                <span style={{ fontSize: 9, letterSpacing: 2, color: C.cyan + "90", fontFamily: FONT_MONO }}>{deviceNet.effectiveType.toUpperCase()}</span>
              </>
            )}
          </div>
        </div>
      </header>

      {/* divider */}
      <div style={{ height: 1, margin: "0 22px", background: `linear-gradient(90deg, transparent, ${C.cyan}40, ${C.pink}30, transparent)` }} />

      <TelemetryBar netInfo={netInfo} deviceNet={deviceNet} />

      {/* ─── Main ─── */}
      <main style={{ position: "relative", zIndex: 20, padding: "18px 14px 34px", maxWidth: 1240, margin: "0 auto" }}>
        <PhaseSteps phase={phase} />

        {/* Status line */}
        <div style={{ textAlign: "center", marginBottom: 16 }} className="boot-in">
          <div style={{ fontSize: 12, fontFamily: FONT_MONO, letterSpacing: 3, color: isActive ? C.cyan : "rgba(217,242,255,0.55)", textShadow: isActive ? `0 0 10px ${C.cyan}50` : "none" }}>
            {progressText}
            {isActive && <span style={{ marginLeft: 6, animation: "cursor-blink 1s infinite", color: C.cyan }}>▮</span>}
          </div>
          {(phase === "download" || phase === "upload" || phase === "ping") && (
            <SegBar pct={segPct} color={segColor} />
          )}
        </div>

        {/* ─── 3-col Grid ─── */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))", gap: 14 }}>

          {/* LEFT: connection intel */}
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }} className="boot-in">
            <Panel accent={C.cyan} title="Connection Intel" icon="🌐"
              right={loadingInfo ? <span style={{ fontSize: 9, color: C.cyan + "70", animation: "blink 1s infinite", fontFamily: FONT_MONO }}>SCANNING…</span> : undefined}>
              <InfoRow label="IP Address" value={netInfo?.ip || "detecting…"} color={C.cyan} />
              <InfoRow label="ISP" value={netInfo?.isp || "detecting…"} color={C.pink} />
              <InfoRow label="Location" value={netInfo ? `${netInfo.city}, ${netInfo.country}` : "detecting…"} color={C.green} />
              <InfoRow label="Region" value={netInfo?.region || "detecting…"} color={C.purple} />
              <InfoRow label="Timezone" value={netInfo?.timezone || "detecting…"} color={C.cyan} />
              <InfoRow label="Org" value={netInfo?.org || "detecting…"} color={C.amber} />
            </Panel>

            <Panel accent={C.purple} title="Device Link" icon="📡"
              right={<div style={{ width: 6, height: 6, borderRadius: "50%", background: deviceNet.online ? C.green : C.red, animation: "pulse-glow 2s ease-in-out infinite", boxShadow: `0 0 7px ${deviceNet.online ? C.green : C.red}` }} />}>
              <InfoRow label="Status" value={deviceNet.online ? "ONLINE ✓" : "OFFLINE ✗"} color={deviceNet.online ? C.green : C.red} />
              <InfoRow label="Type" value={deviceNet.type !== "unknown" ? deviceNet.type.toUpperCase() : "N/A"} color={C.cyan} />
              <InfoRow label="Eff. Type" value={deviceNet.effectiveType !== "unknown" ? deviceNet.effectiveType.toUpperCase() : "N/A"} color={C.purple} />
              <InfoRow label="Est. Downlink" value={deviceNet.downlink >= 0 ? `${deviceNet.downlink} Mbps` : "N/A"} color={C.cyan} />
              <InfoRow label="Est. RTT" value={deviceNet.rtt >= 0 ? `${deviceNet.rtt} ms` : "N/A"} color={C.pink} />
              <InfoRow label="Data Saver" value={deviceNet.saveData ? "ON" : "OFF"} color={deviceNet.saveData ? C.amber : C.green} />
              <div style={{ marginTop: 9, padding: "7px 9px", background: "rgba(0,240,255,0.04)", borderLeft: `2px solid ${C.cyan}40`, fontSize: 8, color: "rgba(185,225,245,0.32)", lineHeight: 1.6, fontFamily: FONT_MONO }}>
                ℹ Device telemetry via Navigator API. Some fields show N/A on Firefox/Safari.
              </div>
            </Panel>
          </div>

          {/* CENTER: Gauge + Wave + Controls */}
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }} className="boot-in">
            {phase === "init" ? (
              <InitLoader label="Detecting network · locating nearest edge node…" />
            ) : phase === "ping" ? (
              <PingRadar currentPing={pingVal} pings={pingList} />
            ) : (
              <Gauge
                value={phase === "download" || phase === "upload" ? curSpeed : 0}
                max={phase === "upload" ? Math.max(100, ul * 2 || 100) : Math.max(100, dl * 2 || 500)}
                color={phase === "upload" ? C.pink : phase === "done" ? C.green : C.cyan}
                label={phase === "download" ? "Downlink" : phase === "upload" ? "Uplink" : phase === "done" ? "Complete" : "Standby"}
                active={isActive}
              />
            )}

            {/* Wave */}
            <Panel accent={phase === "upload" ? C.pink : C.cyan} pad={12} style={{ width: "100%" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 8 }}>
                <div style={{ width: 6, height: 6, borderRadius: "50%", background: isActive ? (phase === "upload" ? C.pink : C.cyan) : "#3a4a5a", boxShadow: isActive ? `0 0 7px ${phase === "upload" ? C.pink : C.cyan}` : "none", animation: isActive ? "pulse-glow 1s ease-in-out infinite" : "none" }} />
                <span style={{ fontSize: 8, letterSpacing: 3, color: "rgba(185,225,245,0.4)", textTransform: "uppercase", fontFamily: FONT_MONO }}>Live Throughput</span>
                <span style={{ marginLeft: "auto", fontSize: 8, letterSpacing: 2, color: "rgba(185,225,245,0.25)", fontFamily: FONT_MONO }}>CH-01</span>
              </div>
              <Wave active={phase === "download" || phase === "upload"} speed={curSpeed} color={phase === "upload" ? C.pink : C.cyan} />
            </Panel>

            {/* Server info */}
            <Panel accent={C.green} pad={10} style={{ width: "100%" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 9, flexWrap: "wrap" }}>
                <span style={{ fontSize: 13, filter: `drop-shadow(0 0 5px ${C.green}66)` }}>🛰</span>
                <span style={{ fontSize: 9, letterSpacing: 2, color: "rgba(185,225,245,0.4)", textTransform: "uppercase", fontFamily: FONT_MONO }}>Edge Node:</span>
                <span style={{ fontSize: 10, fontFamily: FONT_MONO, color: C.green + "b0", textShadow: `0 0 7px ${C.green}40` }}>Cloudflare · Nearest Relay</span>
                <span style={{ marginLeft: "auto", fontSize: 8, fontFamily: FONT_MONO, color: "rgba(57,255,136,0.4)", animation: "blink 2.4s infinite" }}>● LOCKED</span>
              </div>
            </Panel>

            {/* Controls */}
            <div style={{ marginTop: 2 }}>
              {phase === "idle" || phase === "done" ? (
                <HoloButton color={C.cyan} onClick={() => { if (phase === "done") { setPhase("idle"); setCurSpeed(0); } setTimeout(startTest, 50); }}>
                  {phase === "done" ? "⟳ Re-run Diagnostic" : "▶ Initiate Scan"}
                </HoloButton>
              ) : (
                <HoloButton color={C.red} subtle onClick={cancel}>
                  ■ Abort
                </HoloButton>
              )}
            </div>
          </div>

          {/* RIGHT: Stats */}
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }} className="boot-in">
            <Stat label="Download" value={dl > 0 ? dl.toFixed(2) : "—"} unit="Mbps" color={C.cyan} icon="⬇" pct={dl / 250} />
            <Stat label="Upload" value={ul > 0 ? ul.toFixed(2) : "—"} unit="Mbps" color={C.pink} icon="⬆" pct={ul / 120} />
            <Stat label="Ping" value={pingVal > 0 ? pingVal.toFixed(1) : "—"} unit="ms" color={C.green} icon="⚡" pct={pingVal / 150} />
            <Stat label="Jitter" value={jitterVal > 0 ? jitterVal.toFixed(1) : "—"} unit="ms" color={C.purple} icon="〰" pct={jitterVal / 50} />
            {phase === "done" && <QualityBadge dl={dl} />}

            <Panel accent={C.cyan} pad={12}>
              <div style={{ fontSize: 9, letterSpacing: 3, color: "rgba(185,225,245,0.4)", textTransform: "uppercase", marginBottom: 9, fontFamily: FONT_MONO }}>📶 Live Link Telemetry</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                <MiniTag label="On" value={deviceNet.online ? "YES" : "NO"} color={deviceNet.online ? C.green : C.red} />
                <MiniTag label="Type" value={deviceNet.type !== "unknown" ? deviceNet.type : "—"} color={C.cyan} />
                <MiniTag label="Eff" value={deviceNet.effectiveType !== "unknown" ? deviceNet.effectiveType : "—"} color={C.purple} />
                {deviceNet.downlink >= 0 && <MiniTag label="DL" value={`${deviceNet.downlink}M`} color={C.cyan} />}
                {deviceNet.rtt >= 0 && <MiniTag label="RTT" value={`${deviceNet.rtt}ms`} color={C.pink} />}
              </div>
            </Panel>
          </div>
        </div>

        {/* History */}
        <div className="boot-in">
          <History data={history} onClear={() => setHistory([])} />
        </div>

        {/* Footer */}
        <Panel accent={C.purple} pad={11} style={{ marginTop: 16 }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                <div style={{ width: 5, height: 5, borderRadius: "50%", background: C.green, boxShadow: `0 0 6px ${C.green}` }} />
                <span style={{ fontSize: 8, letterSpacing: 2, color: "rgba(185,225,245,0.3)", textTransform: "uppercase", fontFamily: FONT_MONO }}>Real Measurements</span>
              </div>
              <div style={{ width: 1, height: 10, background: "rgba(140,200,240,0.12)" }} />
              <span style={{ fontSize: 8, letterSpacing: 2, color: "rgba(185,225,245,0.25)", fontFamily: FONT_MONO }}>Cloudflare Edge Network</span>
            </div>
            <span style={{ fontSize: 8, letterSpacing: 2, fontFamily: FONT_MONO, color: "rgba(0,240,255,0.22)" }}>UNKNOWN SPEED TEST™ // ORBITAL DIAGNOSTIC UPLINK</span>
          </div>
        </Panel>
      </main>
    </div>
  );
}
