import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { NetInfo } from "../lib/network";

/* ════════════════════════════════════════════════════════════
   SCI-FI / HI-TECH HUD COMPONENT LIBRARY
   ════════════════════════════════════════════════════════════ */

const ORBITRON = "'Orbitron', monospace";
const TECH = "'Share Tech Mono', monospace";

/* ─── Global cinematic overlay: scanlines, scan bar, vignette, grain, hex grid, viewfinder ─── */
export function SciFiOverlay() {
  const noise = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='240' height='240'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`;
  const corners: CSSProperties[] = [
    { top: 8, left: 8, borderWidth: "2px 0 0 2px", width: 34, height: 34 },
    { top: 8, right: 8, borderWidth: "2px 2px 0 0", width: 34, height: 34 },
    { bottom: 8, left: 8, borderWidth: "0 0 2px 2px", width: 34, height: 34 },
    { bottom: 8, right: 8, borderWidth: "0 2px 2px 0", width: 34, height: 34 },
    { top: 16, left: 16, borderWidth: "1px 0 0 1px", width: 16, height: 16 },
    { top: 16, right: 16, borderWidth: "1px 1px 0 0", width: 16, height: 16 },
    { bottom: 16, left: 16, borderWidth: "0 0 1px 1px", width: 16, height: 16 },
    { bottom: 16, right: 16, borderWidth: "0 1px 1px 0", width: 16, height: 16 },
  ];
  return (
    <>
      {/* scanlines */}
      <div style={{ position: "fixed", inset: 0, zIndex: 4, pointerEvents: "none", background: "repeating-linear-gradient(0deg, rgba(0,0,0,0.16) 0px, rgba(0,0,0,0.16) 1px, transparent 1px, transparent 3px)" }} />
      {/* moving scan bar */}
      <div style={{ position: "fixed", left: 0, right: 0, height: 130, zIndex: 4, pointerEvents: "none", background: "linear-gradient(180deg, transparent, rgba(0,229,255,0.05), transparent)", animation: "scanline-move 8s linear infinite" }} />
      {/* vignette */}
      <div style={{ position: "fixed", inset: 0, zIndex: 4, pointerEvents: "none", background: "radial-gradient(ellipse at center, transparent 52%, rgba(2,2,8,0.62) 100%)" }} />
      {/* hex grid overlay */}
      <div className="hex-overlay" />
      {/* film grain */}
      <div style={{ position: "fixed", inset: 0, zIndex: 4, pointerEvents: "none", opacity: 0.4, mixBlendMode: "overlay", backgroundImage: noise }} />
      {/* viewfinder corners (double brackets) */}
      {corners.map((s, i) => (
        <div key={i} style={{ position: "fixed", borderColor: i < 4 ? "rgba(0,229,255,0.4)" : "rgba(0,229,255,0.18)", borderStyle: "solid", ...s } as CSSProperties} />
      ))}
    </>
  );
}

/* ─── Bottom data ticker ─── */
const TICK = "SYS.LINK ACTIVE // UPLINK 98.4% // LATENCY NOMINAL // SECTOR 7G // EDGE NODE ONLINE // THROUGHPUT 412.8 MBPS // SIGNAL STABLE // PACKET LOSS 0.0% // BOOST READY //";
export function DataTicker({ color = "rgba(0,229,255,0.3)" }: { color?: string }) {
  const content = TICK.repeat(6);
  return (
    <div className="data-ticker" style={{ position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 6, height: 22, overflow: "hidden", background: "rgba(4,4,10,0.82)", borderTop: "1px solid rgba(0,229,255,0.1)", display: "flex", alignItems: "center", pointerEvents: "none", fontFamily: TECH, fontSize: 9, letterSpacing: 2, color }}>
      <div style={{ display: "flex", width: "max-content", animation: "ticker 30s linear infinite" }}>
        <span style={{ whiteSpace: "nowrap", paddingRight: 0 }}>{content}</span>
        <span style={{ whiteSpace: "nowrap" }}>{content}</span>
      </div>
    </div>
  );
}

/* ─── Mouse-following HUD reticle ─── */
export function HudReticle() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const move = (e: PointerEvent) => {
      el.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
    };
    window.addEventListener("pointermove", move);
    return () => window.removeEventListener("pointermove", move);
  }, []);
  return (
    <div ref={ref} style={{ position: "fixed", left: 0, top: 0, zIndex: 8, pointerEvents: "none", opacity: 0.45, transform: "translate(-200px,-200px)" }}>
      <div style={{ position: "relative", width: 0, height: 0 }}>
        <div style={{ position: "absolute", left: -1, top: -1, width: 2, height: 2, borderRadius: "50%", background: "#00e5ff", boxShadow: "0 0 6px #00e5ff" }} />
        <div style={{ position: "absolute", left: -0.5, top: -16, width: 1, height: 9, background: "rgba(0,229,255,0.8)" }} />
        <div style={{ position: "absolute", left: -0.5, top: 7, width: 1, height: 9, background: "rgba(0,229,255,0.8)" }} />
        <div style={{ position: "absolute", left: -16, top: -0.5, width: 9, height: 1, background: "rgba(0,229,255,0.8)" }} />
        <div style={{ position: "absolute", left: 7, top: -0.5, width: 9, height: 1, background: "rgba(0,229,255,0.8)" }} />
        <div style={{ position: "absolute", left: -5, top: -5, width: 10, height: 10, borderRadius: "50%", border: "1px solid rgba(0,229,255,0.35)" }} />
      </div>
    </div>
  );
}

/* ─── Right-edge vertical telemetry rail ─── */
export function HudSideRail({ netInfo, online }: { netInfo?: NetInfo | null; online?: boolean }) {
  const [t, setT] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setT(x => (x + 1) % 10000), 1000);
    return () => clearInterval(id);
  }, []);
  const lat = netInfo && netInfo.lat ? netInfo.lat.toFixed(4) : "--.----";
  const lon = netInfo && netInfo.lon ? netInfo.lon.toFixed(4) : "--.----";
  const row = (l: string, v: string, c = "rgba(0,229,255,0.7)") => (
    <div style={{ textAlign: "center", marginBottom: 14 }}>
      <div style={{ fontSize: 7, letterSpacing: 2, color: "rgba(255,255,255,0.25)" }}>{l}</div>
      <div style={{ fontSize: 9, color: c, marginTop: 2, textShadow: `0 0 6px ${c}` }}>{v}</div>
    </div>
  );
  return (
    <div className="side-rail" style={{ position: "fixed", right: 0, top: 84, bottom: 30, zIndex: 5, width: 64, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "space-between", padding: "8px 0", background: "linear-gradient(180deg, rgba(8,8,20,0.35), rgba(8,8,20,0.15), rgba(8,8,20,0.35))", borderLeft: "1px solid rgba(0,229,255,0.07)", pointerEvents: "none", fontFamily: TECH }}>
      <div style={{ writingMode: "vertical-rl", letterSpacing: 4, fontSize: 8, color: "rgba(0,229,255,0.4)", textTransform: "uppercase", animation: "blink 3s infinite" }}>
        ◈ SYS.LINK // Telemetry
      </div>
      <div>
        {row("LAT", lat)}
        {row("LON", lon)}
        {row("ALT", "0.0M", "rgba(255,64,129,0.7)")}
        {row("PKT", String(t).padStart(4, "0"), "rgba(171,71,188,0.75)")}
        {row("LINK", online ? "UP" : "DN", online ? "rgba(0,230,118,0.8)" : "rgba(255,82,82,0.8)")}
        {row("SIG", online ? "88%" : "0%", "rgba(0,230,118,0.8)")}
      </div>
      <div style={{ writingMode: "vertical-rl", letterSpacing: 2, fontSize: 8, color: "rgba(255,255,255,0.3)" }}>
        <Clock /> · NODE-07
      </div>
    </div>
  );
}

/* ─── Cinematic boot sequence overlay ─── */
export function BootSequence({ onDone }: { onDone: () => void }) {
  const [lines, setLines] = useState<string[]>([]);
  const [fade, setFade] = useState(false);
  const full = [
    "> INITIALIZING UNKNOWN SYS.LINK v2.0 ...............",
    "> CALIBRATING NETWORK SENSORS ................ OK",
    "> ESTABLISHING EDGE UPLINK ................... OK",
    "> LOADING BOOST MODULE ...................... READY",
    "> DECRYPTING SIGNAL PROTOCOLS ................ OK",
    "> ACCESS GRANTED — WELCOME, OPERATOR",
  ];
  useEffect(() => {
    let li = 0, ci = 0;
    let done = false;
    const id = window.setInterval(() => {
      if (done) return;
      if (li >= full.length) {
        done = true;
        clearInterval(id);
        setTimeout(() => setFade(true), 500);
        setTimeout(onDone, 1150);
        return;
      }
      const line = full[li];
      ci++;
      if (ci >= line.length) {
        setLines(l => [...l, line]);
        li++; ci = 0;
      } else {
        setLines(l => [...l.slice(0, -1), line.slice(0, ci)]);
      }
    }, 26);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div onClick={onDone} style={{ position: "fixed", inset: 0, zIndex: 100, background: "#030308", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", opacity: fade ? 0 : 1, transition: "opacity 0.6s" }}>
      <div className="boot-term" style={{ fontFamily: TECH, fontSize: 13, color: "#00e5ff", textShadow: "0 0 10px rgba(0,229,255,0.6)", lineHeight: 1.9, minWidth: "min(420px, 86vw)", maxWidth: "92vw", letterSpacing: 0.5 }}>
        {lines.map((l, i) => (
          <div key={i} style={{ whiteSpace: "pre" }}>{l}</div>
        ))}
        <div style={{ color: "#00e5ff", animation: "blink 0.8s infinite" }}>▌</div>
        <div style={{ marginTop: 16, fontSize: 8, letterSpacing: 3, color: "rgba(255,255,255,0.2)", animation: "blink 2s infinite" }}>CLICK TO SKIP</div>
      </div>
    </div>
  );
}

/* ─── HUD frame with corner brackets + floating label + energy sheen ─── */
export function HudFrame({ label, color = "#00e5ff", children, style, className }: { label?: string; color?: string; children: ReactNode; style?: CSSProperties; className?: string }) {
  const br = { position: "absolute" as const, width: 14, height: 14, borderColor: color, borderStyle: "solid" as const, borderWidth: 0 } as CSSProperties;
  return (
    <div className={className} style={{ position: "relative", ...style }}>
      <div style={{ ...br, top: 0, left: 0, borderTopWidth: 1, borderLeftWidth: 1 }} />
      <div style={{ ...br, top: 0, right: 0, borderTopWidth: 1, borderRightWidth: 1 }} />
      <div style={{ ...br, bottom: 0, left: 0, borderBottomWidth: 1, borderLeftWidth: 1 }} />
      <div style={{ ...br, bottom: 0, right: 0, borderBottomWidth: 1, borderRightWidth: 1 }} />
      {label && (
        <div style={{ position: "absolute", top: -7, left: 14, background: "#070714", padding: "0 7px", fontSize: 8, letterSpacing: 3, color, fontFamily: ORBITRON, textTransform: "uppercase", textShadow: `0 0 8px ${color}70`, whiteSpace: "nowrap", zIndex: 2 }}>
          {label}
        </div>
      )}
      {children}
    </div>
  );
}

/* ─── Energy panel: animated sheen + top hairline (use className="hud-panel") ─── */
export function HudPanel({ children, style, className = "" }: { children: ReactNode; style?: CSSProperties; className?: string }) {
  return (
    <div className={`hud-panel ${className}`.trim()} style={style}>
      {children}
    </div>
  );
}

/* ─── Glitch text ─── */
export function GlitchText({ text, color = "#00e5ff", size = 16, weight = 700, letterSpacing = 3, style }: { text: string; color?: string; size?: number; weight?: number; letterSpacing?: number; style?: CSSProperties }) {
  const base: CSSProperties = { fontFamily: ORBITRON, fontWeight: weight, letterSpacing, fontSize: size, color, ...style };
  return (
    <span style={{ position: "relative", display: "inline-block", ...base }}>
      <span aria-hidden style={{ position: "absolute", left: 0, top: 0, color: "#ff4081", opacity: 0.75, ...base, animation: "glitch-a 2.4s infinite steps(1)" }}>{text}</span>
      <span aria-hidden style={{ position: "absolute", left: 0, top: 0, color: "#ab47bc", opacity: 0.55, ...base, animation: "glitch-b 3.1s infinite steps(1)" }}>{text}</span>
      {text}
    </span>
  );
}

/* ─── Typewriter text with caret ─── */
export function Typewriter({ text, speed = 18, delay = 0 }: { text: string; speed?: number; delay?: number }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(0);
    let i = 0;
    let id = 0;
    const to = window.setTimeout(() => {
      id = window.setInterval(() => {
        i++;
        setN(i);
        if (i >= text.length) clearInterval(id);
      }, speed);
    }, delay);
    return () => { clearTimeout(to); clearInterval(id); };
  }, [text, speed, delay]);
  return <span>{text.slice(0, n)}<span style={{ opacity: 0.7, animation: "blink 0.8s infinite" }}>▌</span></span>;
}

/* ─── Equalizer bars ─── */
export function EqualizerBars({ active, color = "#00e5ff", bars = 8, height = 44 }: { active: boolean; color?: string; bars?: number; height?: number }) {
  return (
    <div className="eq-bars" style={{ display: "flex", alignItems: "flex-end", gap: 3, height, flexShrink: 0 }}>
      {Array.from({ length: bars }).map((_, i) => (
        <div key={i} style={{
          width: 3, height: "100%", borderRadius: 2,
          background: active ? color : "rgba(255,255,255,0.1)",
          boxShadow: active ? `0 0 7px ${color}` : "none",
          transformOrigin: "bottom",
          animation: active ? `eq ${0.45 + (i % 5) * 0.13}s ease-in-out ${i * 0.07}s infinite alternate` : "none",
        }} />
      ))}
    </div>
  );
}

/* ─── Sci-fi button with sheen sweep ─── */
const VARIANTS: Record<string, { bc: string; tc: string; bg: string; glow: string }> = {
  cyan: { bc: "rgba(0,229,255,0.4)", tc: "#9ff5ff", bg: "linear-gradient(135deg, rgba(0,229,255,0.14), rgba(171,71,188,0.12))", glow: "rgba(0,229,255,0.22)" },
  pink: { bc: "rgba(255,64,129,0.45)", tc: "#ffc2d6", bg: "linear-gradient(135deg, rgba(255,64,129,0.16), rgba(171,71,188,0.16))", glow: "rgba(255,64,129,0.25)" },
  green: { bc: "rgba(0,230,118,0.4)", tc: "#a8ffd4", bg: "linear-gradient(135deg, rgba(0,230,118,0.12), rgba(0,229,255,0.1))", glow: "rgba(0,230,118,0.22)" },
  red: { bc: "rgba(255,82,82,0.4)", tc: "#ff9e9e", bg: "rgba(255,82,82,0.1)", glow: "rgba(255,82,82,0.22)" },
};

export function SciButton({ children, onClick, variant = "cyan", size = "md", disabled = false, style }: { children: ReactNode; onClick?: () => void; variant?: "cyan" | "pink" | "green" | "red"; size?: "sm" | "md" | "lg"; disabled?: boolean; style?: CSSProperties }) {
  const v = VARIANTS[variant];
  const pad = size === "lg" ? "15px 46px" : size === "sm" ? "8px 18px" : "12px 30px";
  const fs = size === "lg" ? 14 : size === "sm" ? 9 : 11;
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="sci-btn"
      style={{
        padding: pad, borderRadius: 10, border: `1px solid ${v.bc}`, background: v.bg, color: v.tc,
        fontSize: fs, fontFamily: ORBITRON, fontWeight: 700, letterSpacing: 3, textTransform: "uppercase",
        cursor: disabled ? "not-allowed" : "pointer", textShadow: `0 0 12px ${v.glow}`, boxShadow: `0 0 22px ${v.glow}`,
        transition: "all .3s", opacity: disabled ? 0.4 : 1, ...style,
      }}
      onMouseEnter={e => { if (!disabled) { e.currentTarget.style.boxShadow = `0 0 40px ${v.glow}`; e.currentTarget.style.transform = "scale(1.03)"; } }}
      onMouseLeave={e => { if (!disabled) { e.currentTarget.style.boxShadow = `0 0 22px ${v.glow}`; e.currentTarget.style.transform = "scale(1)"; } }}
    >
      {children}
    </button>
  );
}

/* ─── Live clock readout ─── */
export function Clock() {
  const [t, setT] = useState("");
  useEffect(() => {
    const f = () => {
      const d = new Date();
      setT(`${d.getHours().toString().padStart(2, "0")}:${d.getMinutes().toString().padStart(2, "0")}:${d.getSeconds().toString().padStart(2, "0")}`);
    };
    f();
    const id = setInterval(f, 1000);
    return () => clearInterval(id);
  }, []);
  return <span style={{ fontFamily: TECH, fontSize: 11, letterSpacing: 2, color: "rgba(0,229,255,0.85)", textShadow: "0 0 8px rgba(0,229,255,0.4)" }}>{t}</span>;
}

/* ─── Section title with ▸ marker + trailing gradient line ─── */
export function SectionTitle({ icon, children, color = "#00e5ff", right }: { icon?: string; children: ReactNode; color?: string; right?: ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
      <span style={{ color, fontSize: 10, fontFamily: TECH, animation: "blink 1.6s infinite" }}>▸</span>
      <span style={{ fontSize: 10, letterSpacing: 3, color: "rgba(255,255,255,0.55)", textTransform: "uppercase", fontWeight: 600, fontFamily: ORBITRON }}>
        {icon && <span style={{ marginRight: 6 }}>{icon}</span>}{children}
      </span>
      <div style={{ flex: 1, height: 1, background: `linear-gradient(90deg, ${color}30, transparent)` }} />
      {right}
    </div>
  );
}

/* ─── Signal bars ─── */
export function SignalBars({ level = 4, color = "#00e676" }: { level?: number; color?: string }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 2, height: 12 }}>
      {[1, 2, 3, 4].map(i => (
        <div key={i} style={{ width: 3, height: 3 + i * 2.4, borderRadius: 1, background: i <= level ? color : "rgba(255,255,255,0.12)", boxShadow: i <= level ? `0 0 6px ${color}` : "none" }} />
      ))}
    </div>
  );
}

/* ─── HUD chip (small status capsule) ─── */
export function HudChip({ children, color = "#00e5ff", glow = true }: { children: ReactNode; color?: string; glow?: boolean }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, background: "rgba(12,12,30,0.6)", borderRadius: 20, padding: "5px 12px", border: `1px solid ${color}22`, fontFamily: TECH, fontSize: 9, letterSpacing: 2, color, textTransform: "uppercase", textShadow: glow ? `0 0 8px ${color}60` : "none", boxShadow: glow ? `0 0 14px ${color}15` : "none" }}>
      {children}
    </div>
  );
}

/* ─── Count-up number hook ─── */
export function useCountUp(target: number, duration = 650, decimals = 2): string {
  const [val, setVal] = useState(0);
  useEffect(() => {
    const from = val;
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setVal(from + (target - from) * eased);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, duration]);
  return val.toFixed(decimals);
}

/* ─── Responsive "is mobile" hook (matchMedia based) ─── */
export function useIsMobile(breakpoint = 640): boolean {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" && window.innerWidth <= breakpoint
  );
  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${breakpoint}px)`);
    const fn = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mq.addEventListener("change", fn);
    setIsMobile(mq.matches);
    return () => mq.removeEventListener("change", fn);
  }, [breakpoint]);
  return isMobile;
}
