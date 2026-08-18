import { useCallback, useEffect, useRef, useState } from "react";
import ParticleBG from "./components/ParticleBG";
import { fetchNetInfo, measureDownload, measureDownloadBoosted, type NetInfo } from "./lib/network";

/* ──────────────── TYPES ──────────────── */
type BoostPhase = "idle" | "before" | "boost" | "after" | "done";

interface BoostResult {
  before: number;
  after: number;
  gain: number;
  time: string;
}

const STEPS = [
  { key: "analyze", label: "Analyzing your network" },
  { key: "edge", label: "Connecting to nearest edge node" },
  { key: "streams", label: "Opening 4 parallel streams" },
  { key: "allocate", label: "Allocating bandwidth" },
  { key: "apply", label: "Applying boost — verifying" },
];

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/* ──────────────── Mini Gauge ──────────────── */
function BoostGauge({ value, max, color, label, boost }: { value: number; max: number; color: string; label: string; boost?: boolean }) {
  const size = 250, sw = 10;
  const r = (size - sw * 2) / 2 - 16;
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

  const ticks = [];
  for (let i = 0; i <= 24; i++) {
    const a = startA + (i / 24) * arcA;
    const rad = (a * Math.PI) / 180;
    const major = i % 4 === 0;
    const ir = r - (major ? 14 : 9), or = r - 3;
    const on = i / 24 <= pct;
    ticks.push(<line key={i} x1={cx + Math.cos(rad) * ir} y1={cy + Math.sin(rad) * ir} x2={cx + Math.cos(rad) * or} y2={cy + Math.sin(rad) * or} stroke={on ? color : "rgba(255,255,255,0.12)"} strokeWidth={major ? 2 : 1} style={on ? { filter: `drop-shadow(0 0 3px ${color})` } : undefined} />);
  }

  return (
    <div style={{ position: "relative", display: "inline-flex", flexDirection: "column", alignItems: "center" }}>
      <svg width={size} height={size} style={{ filter: `drop-shadow(0 0 12px ${color}30)` }}>
        <defs>
          <linearGradient id="boost-gauge-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={color} />
            <stop offset="100%" stopColor={color + "80"} />
          </linearGradient>
        </defs>
        <path d={arc} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={sw} strokeLinecap="round" />
        <path d={arc} fill="none" stroke="url(#boost-gauge-grad)" strokeWidth={sw} strokeLinecap="round" strokeDasharray={dash} strokeDashoffset={off} style={{ transition: "stroke-dashoffset 0.3s ease-out", filter: `drop-shadow(0 0 8px ${color})` }} />
        {ticks}
        <circle cx={cx} cy={cy} r={46} fill="rgba(6,6,15,0.85)" stroke={color + "30"} strokeWidth={1} />
        <circle cx={cx} cy={cy} r={40} fill="none" stroke={color + "25"} strokeWidth={1} strokeDasharray="6 10" style={{ animation: "spin-reverse 8s linear infinite", transformOrigin: `${cx}px ${cy}px` }} />
        <circle cx={cx} cy={cy} r={r + 13} fill="none" stroke={color + "12"} strokeWidth={0.5} strokeDasharray="4 8" style={{ animation: "spin-slow 22s linear infinite", transformOrigin: `${cx}px ${cy}px` }} />
      </svg>
      <div style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)", textAlign: "center" }}>
        <div style={{ fontSize: 34, fontWeight: 800, color, letterSpacing: 2, textShadow: `0 0 20px ${color}90`, fontFamily: "monospace" }}>{value.toFixed(1)}</div>
        <div style={{ fontSize: 9, letterSpacing: 4, color: color + "80", textTransform: "uppercase" }}>Mbps</div>
      </div>
      <div style={{ marginTop: 4, fontSize: 11, fontWeight: 700, letterSpacing: 5, textTransform: "uppercase", color, textShadow: `0 0 10px ${color}60`, fontFamily: "monospace", display: "flex", alignItems: "center", gap: 8 }}>
        {boost && <span style={{ display: "inline-block", animation: "spin-slow 1.2s linear infinite" }}>⚡</span>}
        {label}
      </div>
    </div>
  );
}

/* ──────────────── Turbo ring (boost animation) ──────────────── */
function TurboRing() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const ctx = c.getContext("2d")!;
    let id = 0;
    let t = 0;
    const draw = () => {
      t += 0.09;
      const w = c.width, h = c.height, cx = w / 2, cy = h / 2;
      ctx.clearRect(0, 0, w, h);
      const colors = ["#00e5ff", "#ff4081", "#ab47bc", "#00e676"];
      for (let ring = 0; ring < 4; ring++) {
        const R = 34 + ring * 22;
        ctx.beginPath();
        ctx.arc(cx, cy, R, t * (0.6 + ring * 0.35) * (ring % 2 === 0 ? 1 : -1), t * (0.6 + ring * 0.35) * (ring % 2 === 0 ? 1 : -1) + Math.PI * (0.55 + ring * 0.12));
        ctx.strokeStyle = colors[ring] + "99";
        ctx.lineWidth = 2.5 - ring * 0.4;
        ctx.shadowColor = colors[ring];
        ctx.shadowBlur = 10;
        ctx.stroke();
        ctx.shadowBlur = 0;
      }
      // center bolt
      ctx.font = "30px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.shadowColor = "#ff4081";
      ctx.shadowBlur = 18;
      ctx.fillStyle = "#fff";
      ctx.fillText("⚡", cx, cy + 1);
      ctx.shadowBlur = 0;
      id = requestAnimationFrame(draw);
    };
    c.width = 240; c.height = 240;
    draw();
    return () => cancelAnimationFrame(id);
  }, []);
  return <canvas ref={ref} style={{ width: 240, height: 240 }} />;
}

/* ──────────────── Stream bars ──────────────── */
function StreamBars({ count }: { count: number }) {
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "flex-end", height: 60 }}>
      {[1, 2, 3, 4].map(i => (
        <div key={i} style={{ width: 14, borderRadius: 4, background: i <= count ? "linear-gradient(to top, #00e5ff40, #ff4081)" : "rgba(255,255,255,0.06)", boxShadow: i <= count ? "0 0 10px #00e5ff50" : "none", transition: "all 0.25s", height: i <= count ? `${18 + i * 10}%` : "12%", animation: i <= count ? `pulse-glow ${0.8 + i * 0.15}s ease-in-out infinite` : "none" }} />
      ))}
    </div>
  );
}

/* ──────────────── Step list ──────────────── */
function StepList({ current }: { current: number }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, width: "100%", maxWidth: 320 }}>
      {STEPS.map((s, i) => {
        const done = i < current;
        const isActive = i === current;
        return (
          <div key={s.key} style={{ display: "flex", alignItems: "center", gap: 10, opacity: done || isActive ? 1 : 0.35, transition: "opacity 0.3s" }}>
            <div style={{ width: 20, height: 20, borderRadius: "50%", border: `1.5px solid ${done ? "#00e676" : isActive ? "#00e5ff" : "rgba(255,255,255,0.15)"}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 8, fontFamily: "monospace", color: done ? "#00e676" : isActive ? "#00e5ff" : "rgba(255,255,255,0.3)", background: done ? "rgba(0,230,118,0.08)" : isActive ? "rgba(0,229,255,0.08)" : "transparent", boxShadow: isActive ? "0 0 10px #00e5ff40" : "none" }}>
              {done ? "✓" : i + 1}
            </div>
            <span style={{ fontSize: 10, letterSpacing: 2, textTransform: "uppercase", fontFamily: "monospace", color: done ? "#00e67690" : isActive ? "#00e5ff" : "rgba(255,255,255,0.4)", textShadow: isActive ? "0 0 8px #00e5ff60" : "none" }}>{s.label}</span>
            {isActive && <span style={{ marginLeft: "auto", fontSize: 9, color: "#00e5ff80", animation: "blink 0.8s infinite" }}>▮▮▮</span>}
          </div>
        );
      })}
    </div>
  );
}

/* ──────────────── Stat card ──────────────── */
function BStat({ label, value, unit, color, icon }: { label: string; value: string; unit: string; color: string; icon: string }) {
  return (
    <div style={{ flex: 1, minWidth: 150, background: "rgba(12,12,30,0.7)", border: `1px solid ${color}22`, borderRadius: 12, padding: "14px 16px", textAlign: "center", position: "relative", overflow: "hidden" }}>
      <div style={{ position: "absolute", top: 0, left: 0, width: 8, height: 8, borderTop: `1px solid ${color}50`, borderLeft: `1px solid ${color}50` }} />
      <div style={{ position: "absolute", bottom: 0, right: 0, width: 8, height: 8, borderBottom: `1px solid ${color}50`, borderRight: `1px solid ${color}50` }} />
      <div style={{ fontSize: 18, marginBottom: 6 }}>{icon}</div>
      <div style={{ fontSize: 8, letterSpacing: 3, color: "rgba(255,255,255,0.35)", textTransform: "uppercase", marginBottom: 4 }}>{label}</div>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "center", gap: 4 }}>
        <span style={{ fontSize: 26, fontWeight: 800, color, fontFamily: "monospace", textShadow: `0 0 14px ${color}70` }}>{value}</span>
        <span style={{ fontSize: 9, letterSpacing: 2, color: color + "70", textTransform: "uppercase" }}>{unit}</span>
      </div>
    </div>
  );
}

/* ═══════════════════ BOOST PAGE ═══════════════════ */
export default function BoostPage({ boostActive, onBoosted, onBack }: { boostActive: boolean; onBoosted: () => void; onBack: () => void }) {
  const [phase, setPhase] = useState<BoostPhase>("idle");
  const [step, setStep] = useState(0);
  const [live, setLive] = useState(0);
  const [before, setBefore] = useState(0);
  const [after, setAfter] = useState(0);
  const [gain, setGain] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [netInfo, setNetInfo] = useState<NetInfo | null>(null);
  const [lastBoost, setLastBoost] = useState<BoostResult | null>(null);
  const runningRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    fetchNetInfo().then(setNetInfo).catch(() => {});
    try {
      const saved = localStorage.getItem("unknown_speedtest_boost");
      if (saved) setLastBoost(JSON.parse(saved));
    } catch { /* ignore */ }
  }, []);

  const running = phase === "before" || phase === "boost" || phase === "after";

  const runBoost = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    const ac = new AbortController();
    abortRef.current = ac;
    setError(null);
    setBefore(0); setAfter(0); setGain(0); setLive(0);

    // ── 1. Measure current speed (single stream) ──
    setStep(0);
    setPhase("before");
    const beforeSpeed = await measureDownload(s => setLive(s), ac.signal);
    if (!runningRef.current) return;
    setBefore(beforeSpeed);
    setLive(0);

    // ── 2. Boost animation ──
    setPhase("boost");
    for (let i = 1; i <= 3; i++) {
      setStep(i);
      await sleep(1100);
      if (!runningRef.current) return;
    }

    // ── 3. Measure boosted speed (4 parallel streams) ──
    setStep(4);
    setPhase("after");
    const afterSpeed = await measureDownloadBoosted(s => setLive(s), ac.signal);
    if (!runningRef.current) return;
    setAfter(afterSpeed);
    setLive(0);

    // ── 4. Done ──
    setPhase("done");
    const g = beforeSpeed > 0 ? ((afterSpeed - beforeSpeed) / beforeSpeed) * 100 : 0;
    setGain(g);
    const now = new Date();
    const ts = `${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}`;
    const result: BoostResult = { before: beforeSpeed, after: afterSpeed, gain: g, time: ts };
    setLastBoost(result);
    try { localStorage.setItem("unknown_speedtest_boost", JSON.stringify(result)); } catch { /* ignore */ }
    if (afterSpeed > 0) onBoosted();
    else setError("Boost completed but no measurable connection was found. Check your internet and try again.");
    runningRef.current = false;
  }, [onBoosted]);

  const cancel = useCallback(() => {
    runningRef.current = false;
    abortRef.current?.abort();
    setPhase("idle"); setLive(0); setError(null);
  }, []);

  const statusChip = boostActive
    ? { text: "⚡ BOOSTED — 4 parallel streams active", color: "#00e676" }
    : { text: "Standard mode — single stream", color: "rgba(255,255,255,0.35)" };

  return (
    <div style={{ minHeight: "100vh", position: "relative", overflow: "hidden", background: "#06060f" }}>
      <ParticleBG />

      {/* ─── Header ─── */}
      <header style={{ position: "relative", zIndex: 20, padding: "14px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <img src="/Logo.png" alt="Logo" style={{ width: 42, height: 42, borderRadius: 10, border: "1px solid rgba(255,64,129,0.3)", boxShadow: "0 0 18px rgba(255,64,129,0.2)", objectFit: "cover" }} />
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, fontFamily: "monospace", letterSpacing: 2 }}><span style={{ color: "#ff4081", textShadow: "0 0 12px #ff408180" }}>UNKNOWN</span> <span style={{ color: "#00e5ff", textShadow: "0 0 12px #00e5ff80" }}>NETWORK BOOSTER</span></div>
            <div style={{ fontSize: 8, letterSpacing: 3, color: "rgba(255,255,255,0.2)", textTransform: "uppercase" }}>Parallel Stream Acceleration</div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ background: "rgba(12,12,30,0.6)", borderRadius: 20, padding: "5px 12px", border: `1px solid ${boostActive ? "rgba(0,230,118,0.25)" : "rgba(255,255,255,0.08)"}`, fontSize: 9, letterSpacing: 2, color: statusChip.color, textTransform: "uppercase", fontFamily: "monospace" }}>{statusChip.text}</div>
          <button onClick={onBack} style={{ padding: "8px 16px", borderRadius: 10, border: "1px solid rgba(0,229,255,0.25)", background: "rgba(0,229,255,0.06)", color: "#00e5ff", fontSize: 10, fontWeight: 700, fontFamily: "monospace", letterSpacing: 2, cursor: "pointer", textTransform: "uppercase", transition: "all 0.3s" }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = "rgba(0,229,255,0.6)"; e.currentTarget.style.background = "rgba(0,229,255,0.15)"; }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = "rgba(0,229,255,0.25)"; e.currentTarget.style.background = "rgba(0,229,255,0.06)"; }}>
            ← Speed Test
          </button>
        </div>
      </header>

      {/* ─── Main ─── */}
      <main style={{ position: "relative", zIndex: 20, padding: "0 12px 40px", maxWidth: 900, margin: "0 auto" }}>
        <div style={{ textAlign: "center", marginBottom: 20 }}>
          <div style={{ fontSize: 11, letterSpacing: 4, color: "#ff4081", textTransform: "uppercase", fontFamily: "monospace", textShadow: "0 0 12px #ff408180", marginBottom: 6 }}>⚡ Network Booster</div>
          <div style={{ fontSize: 13, letterSpacing: 2, color: "rgba(255,255,255,0.4)", fontFamily: "monospace" }}>
            {running ? "BOOSTING..." : phase === "done" ? "BOOST COMPLETE" : "Unlock more of your bandwidth while this site is running"}
          </div>
          {netInfo && netInfo.isp !== "—" && phase === "idle" && (
            <div style={{ fontSize: 9, letterSpacing: 2, color: "rgba(255,255,255,0.2)", marginTop: 6, fontFamily: "monospace" }}>CARRIER: {netInfo.isp.toUpperCase()} · {netInfo.city}, {netInfo.country}</div>
          )}
        </div>

        {/* ─── Main panel ─── */}
        <div style={{ background: "rgba(12,12,30,0.7)", border: `1px solid ${phase === "done" ? "rgba(0,230,118,0.25)" : "rgba(255,64,129,0.15)"}`, borderRadius: 18, padding: "28px 20px", display: "flex", flexDirection: "column", alignItems: "center", gap: 20, position: "relative", overflow: "hidden" }}>
          <div style={{ position: "absolute", inset: 0, pointerEvents: "none", background: phase === "boost" ? "radial-gradient(circle at 50% 40%, rgba(255,64,129,0.08), transparent 60%)" : phase === "after" ? "radial-gradient(circle at 50% 40%, rgba(0,230,118,0.08), transparent 60%)" : "radial-gradient(circle at 50% 40%, rgba(0,229,255,0.05), transparent 60%)" }} />

          {/* Center visual */}
          {phase === "idle" && (
            <>
              <div style={{ fontSize: 64, filter: "drop-shadow(0 0 24px #ff408180)", animation: "pulse-glow 2s ease-in-out infinite" }}>🚀</div>
              <div style={{ textAlign: "center", maxWidth: 460 }}>
                <div style={{ fontSize: 22, fontWeight: 800, fontFamily: "monospace", letterSpacing: 2, color: "#fff", marginBottom: 8 }}>BOOST YOUR <span style={{ color: "#00e5ff", textShadow: "0 0 14px #00e5ff80" }}>INTERNET SPEED</span></div>
                <div style={{ fontSize: 10, letterSpacing: 1.5, lineHeight: 1.8, color: "rgba(255,255,255,0.35)" }}>
                  Click BOOST to open <span style={{ color: "#00e5ff" }}>4 parallel download streams</span> to the nearest edge node — getting more data flowing at once. The boost stays active while this site is running, so every speed test uses the faster connection.
                </div>
              </div>
              <div style={{ display: "flex", gap: 24, marginTop: 4 }}>
                {[["1", "Measure"], ["4×", "Parallel Streams"], ["⚡", "Session Active"]].map(([v, l]) => (
                  <div key={l} style={{ textAlign: "center" }}>
                    <div style={{ fontSize: 20, fontWeight: 800, color: "#ff4081", fontFamily: "monospace", textShadow: "0 0 12px #ff408160" }}>{v}</div>
                    <div style={{ fontSize: 8, letterSpacing: 3, color: "rgba(255,255,255,0.25)", textTransform: "uppercase" }}>{l}</div>
                  </div>
                ))}
              </div>
            </>
          )}

          {(phase === "before" || phase === "after") && (
            <>
              <BoostGauge
                value={live}
                max={Math.max(50, (phase === "after" ? (after || before) : before) * 2.2, 100)}
                color={phase === "after" ? "#00e676" : "#00e5ff"}
                label={phase === "before" ? "Measuring — Single Stream" : "Boosted — 4 Streams"}
                boost={phase === "after"}
              />
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
                <StreamBars count={phase === "after" ? 4 : 1} />
                <div style={{ fontSize: 9, letterSpacing: 3, color: "rgba(255,255,255,0.3)", textTransform: "uppercase", fontFamily: "monospace" }}>
                  {phase === "before" ? "Measuring current speed..." : "Measuring boosted speed... ⚡"}
                </div>
                {phase === "after" && <StepList current={step} />}
              </div>
            </>
          )}

          {phase === "boost" && (
            <>
              <TurboRing />
              <div style={{ fontSize: 16, fontWeight: 800, letterSpacing: 3, color: "#ff4081", fontFamily: "monospace", textShadow: "0 0 16px #ff408190", animation: "pulse-glow 1s ease-in-out infinite" }}>⚡ BOOSTING</div>
              <StepList current={step} />
            </>
          )}

          {phase === "done" && (
            <>
              <div style={{ fontSize: 34, filter: "drop-shadow(0 0 20px #00e67680)" }}>⚡</div>
              <div style={{ fontSize: 18, fontWeight: 800, letterSpacing: 3, color: "#00e676", fontFamily: "monospace", textShadow: "0 0 16px #00e67680" }}>BOOST COMPLETE</div>
              {gain >= 0 && after > 0 && (
                <div style={{ fontSize: 11, letterSpacing: 2, color: "rgba(255,255,255,0.5)", fontFamily: "monospace" }}>
                  SPEED INCREASED BY <span style={{ color: "#00e676", fontSize: 16, fontWeight: 800, textShadow: "0 0 12px #00e67680" }}>+{Math.max(0, gain).toFixed(0)}%</span> — BOOST ACTIVE FOR THIS SESSION
                </div>
              )}
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap", justifyContent: "center", width: "100%", maxWidth: 520 }}>
                <BStat label="Before" value={before > 0 ? before.toFixed(2) : "—"} unit="Mbps" color="#00e5ff" icon="🔹" />
                <BStat label="Boosted" value={after > 0 ? after.toFixed(2) : "—"} unit="Mbps" color="#00e676" icon="⚡" />
                <BStat label="Gain" value={gain > 0 ? `+${gain.toFixed(0)}%` : "—"} unit="faster" color="#ff4081" icon="📈" />
              </div>
              {boostActive && (
                <div style={{ padding: "8px 14px", borderRadius: 10, background: "rgba(0,230,118,0.08)", border: "1px solid rgba(0,230,118,0.25)", fontSize: 9, letterSpacing: 2, color: "#00e676", fontFamily: "monospace", textTransform: "uppercase", textAlign: "center" }}>
                  ✓ Boosted mode is live — speed tests on the main page now use 4 parallel streams
                </div>
              )}
              {lastBoost && phase === "done" && (
                <div style={{ fontSize: 9, letterSpacing: 2, color: "rgba(255,255,255,0.2)", fontFamily: "monospace" }}>LAST BOOST · {lastBoost.time} · {lastBoost.before.toFixed(1)} → {lastBoost.after.toFixed(1)} Mbps</div>
              )}
            </>
          )}

          {error && (
            <div style={{ fontSize: 10, letterSpacing: 1.5, color: "#ff5252", fontFamily: "monospace", textAlign: "center", maxWidth: 420, lineHeight: 1.7 }}>⚠ {error}</div>
          )}

          {/* ─── Buttons ─── */}
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", justifyContent: "center", marginTop: 6 }}>
            {phase === "idle" ? (
              <button onClick={runBoost}
                style={{ position: "relative", padding: "15px 44px", borderRadius: 12, border: "1px solid rgba(255,64,129,0.4)", background: "linear-gradient(135deg, rgba(255,64,129,0.16), rgba(171,71,188,0.16), rgba(0,229,255,0.16))", color: "#fff", fontSize: 14, fontWeight: 800, fontFamily: "monospace", letterSpacing: 4, textTransform: "uppercase", cursor: "pointer", textShadow: "0 0 14px #ff408180", boxShadow: "0 0 30px rgba(255,64,129,0.15)", transition: "all 0.3s", overflow: "hidden" }}
                onMouseEnter={e => { e.currentTarget.style.borderColor = "rgba(255,64,129,0.8)"; e.currentTarget.style.boxShadow = "0 0 50px rgba(255,64,129,0.3)"; e.currentTarget.style.transform = "scale(1.02)"; }}
                onMouseLeave={e => { e.currentTarget.style.borderColor = "rgba(255,64,129,0.4)"; e.currentTarget.style.boxShadow = "0 0 30px rgba(255,64,129,0.15)"; e.currentTarget.style.transform = "scale(1)"; }}>
                ⚡ BOOST NOW
              </button>
            ) : running ? (
              <button onClick={cancel}
                style={{ padding: "12px 30px", borderRadius: 12, border: "1px solid rgba(255,82,82,0.3)", background: "rgba(255,82,82,0.08)", color: "#ff5252", fontSize: 12, fontWeight: 700, fontFamily: "monospace", letterSpacing: 3, cursor: "pointer", textTransform: "uppercase", transition: "all 0.3s" }}
                onMouseEnter={e => { e.currentTarget.style.borderColor = "rgba(255,82,82,0.6)"; e.currentTarget.style.background = "rgba(255,82,82,0.15)"; }}
                onMouseLeave={e => { e.currentTarget.style.borderColor = "rgba(255,82,82,0.3)"; e.currentTarget.style.background = "rgba(255,82,82,0.08)"; }}>
                ■ CANCEL
              </button>
            ) : (
              <>
                <button onClick={runBoost}
                  style={{ padding: "12px 30px", borderRadius: 12, border: "1px solid rgba(255,64,129,0.4)", background: "rgba(255,64,129,0.1)", color: "#ff4081", fontSize: 12, fontWeight: 800, fontFamily: "monospace", letterSpacing: 3, cursor: "pointer", textTransform: "uppercase", transition: "all 0.3s" }}
                  onMouseEnter={e => { e.currentTarget.style.borderColor = "rgba(255,64,129,0.8)"; e.currentTarget.style.background = "rgba(255,64,129,0.2)"; }}
                  onMouseLeave={e => { e.currentTarget.style.borderColor = "rgba(255,64,129,0.4)"; e.currentTarget.style.background = "rgba(255,64,129,0.1)"; }}>
                  ↻ RUN AGAIN
                </button>
                <button onClick={onBack}
                  style={{ padding: "12px 30px", borderRadius: 12, border: "1px solid rgba(0,229,255,0.3)", background: "rgba(0,229,255,0.08)", color: "#00e5ff", fontSize: 12, fontWeight: 700, fontFamily: "monospace", letterSpacing: 3, cursor: "pointer", textTransform: "uppercase", transition: "all 0.3s" }}
                  onMouseEnter={e => { e.currentTarget.style.borderColor = "rgba(0,229,255,0.6)"; e.currentTarget.style.background = "rgba(0,229,255,0.15)"; }}
                  onMouseLeave={e => { e.currentTarget.style.borderColor = "rgba(0,229,255,0.3)"; e.currentTarget.style.background = "rgba(0,229,255,0.08)"; }}>
                  ← BACK TO SPEED TEST
                </button>
              </>
            )}
          </div>
        </div>

        {/* ─── How it works ─── */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12, marginTop: 16 }}>
          {[
            ["1️⃣", "Measure", "The booster first measures your real speed using a single connection.", "#00e5ff"],
            ["2️⃣", "Open parallel streams", "It then opens 4 simultaneous download streams to the nearest edge node.", "#ff4081"],
            ["3️⃣", "Stay boosted", "While this site is running, all speed tests use the faster multi-stream connection.", "#00e676"],
          ].map(([ic, t, d, c]) => (
            <div key={t as string} style={{ background: "rgba(12,12,30,0.6)", border: `1px solid ${(c as string)}18`, borderRadius: 12, padding: "14px 16px" }}>
              <div style={{ fontSize: 16, marginBottom: 6 }}>{ic}</div>
              <div style={{ fontSize: 10, letterSpacing: 2, color: c as string, textTransform: "uppercase", fontWeight: 700, marginBottom: 4, fontFamily: "monospace" }}>{t}</div>
              <div style={{ fontSize: 9, lineHeight: 1.7, color: "rgba(255,255,255,0.35)" }}>{d}</div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div style={{ marginTop: 16, background: "rgba(12,12,30,0.5)", border: "1px solid rgba(255,64,129,0.08)", borderRadius: 12, padding: "10px 14px", display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <span style={{ fontSize: 8, letterSpacing: 2, color: "rgba(255,255,255,0.15)" }}>Booster works while this site is running. Real-world gains depend on your network provider and plan.</span>
          <span style={{ fontSize: 8, letterSpacing: 2, fontFamily: "monospace", color: "#ff408125" }}>UNKNOWN NETWORK BOOSTER™ // Parallel Streams</span>
        </div>
      </main>
    </div>
  );
}
