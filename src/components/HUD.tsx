import { useEffect, useState, type CSSProperties, type ReactNode } from "react";

/* ════════════════════════════════════════════════════════════
   SCI-FI / HI-TECH HUD COMPONENT LIBRARY
   ════════════════════════════════════════════════════════════ */

const ORBITRON = "'Orbitron', monospace";
const TECH = "'Share Tech Mono', monospace";

/* ─── Global cinematic overlay: scanlines, scan bar, vignette, grain, viewfinder ─── */
export function SciFiOverlay() {
  const noise = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='240' height='240'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`;
  const corners = [
    { top: 8, left: 8, borderWidth: "1px 0 0 1px" },
    { top: 8, right: 8, borderWidth: "1px 1px 0 0" },
    { bottom: 8, left: 8, borderWidth: "0 0 1px 1px" },
    { bottom: 8, right: 8, borderWidth: "0 1px 1px 0" },
  ];
  return (
    <>
      {/* scanlines */}
      <div style={{ position: "fixed", inset: 0, zIndex: 4, pointerEvents: "none", background: "repeating-linear-gradient(0deg, rgba(0,0,0,0.16) 0px, rgba(0,0,0,0.16) 1px, transparent 1px, transparent 3px)" }} />
      {/* moving scan bar */}
      <div style={{ position: "fixed", left: 0, right: 0, height: 130, zIndex: 4, pointerEvents: "none", background: "linear-gradient(180deg, transparent, rgba(0,229,255,0.05), transparent)", animation: "scanline-move 8s linear infinite" }} />
      {/* vignette */}
      <div style={{ position: "fixed", inset: 0, zIndex: 4, pointerEvents: "none", background: "radial-gradient(ellipse at center, transparent 52%, rgba(2,2,8,0.62) 100%)" }} />
      {/* film grain */}
      <div style={{ position: "fixed", inset: 0, zIndex: 4, pointerEvents: "none", opacity: 0.4, mixBlendMode: "overlay", backgroundImage: noise }} />
      {/* viewfinder corners */}
      {corners.map((s, i) => (
        <div key={i} style={{ position: "fixed", width: 26, height: 26, zIndex: 6, borderColor: "rgba(0,229,255,0.3)", borderStyle: "solid", ...s }} />
      ))}
    </>
  );
}

/* ─── Bottom data ticker ─── */
const TICK = "SYS.LINK ACTIVE // UPLINK 98.4% // LATENCY NOMINAL // SECTOR 7G // EDGE NODE ONLINE // THROUGHPUT 412.8 MBPS // SIGNAL STABLE // PACKET LOSS 0.0% // BOOST READY //";
export function DataTicker({ color = "rgba(0,229,255,0.3)" }: { color?: string }) {
  const content = TICK.repeat(6);
  return (
    <div style={{ position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 6, height: 22, overflow: "hidden", background: "rgba(4,4,10,0.82)", borderTop: "1px solid rgba(0,229,255,0.1)", display: "flex", alignItems: "center", pointerEvents: "none", fontFamily: TECH, fontSize: 9, letterSpacing: 2, color }}>
      <div style={{ display: "flex", width: "max-content", animation: "ticker 30s linear infinite" }}>
        <span style={{ whiteSpace: "nowrap", paddingRight: 0 }}>{content}</span>
        <span style={{ whiteSpace: "nowrap" }}>{content}</span>
      </div>
    </div>
  );
}

/* ─── HUD frame with corner brackets + floating label ─── */
export function HudFrame({ label, color = "#00e5ff", children, style }: { label?: string; color?: string; children: ReactNode; style?: CSSProperties }) {
  const br = { position: "absolute" as const, width: 14, height: 14, borderColor: color, borderStyle: "solid" as const, borderWidth: 0 } as CSSProperties;
  return (
    <div style={{ position: "relative", ...style }}>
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
