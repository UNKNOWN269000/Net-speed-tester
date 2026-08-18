import { useCallback, useEffect, useRef, useState } from "react";
import HyperBG from "./components/HyperBG";
import Scan3D from "./components/Scan3D";
import { HudFrame, GlitchText, SciButton, Clock, HudChip, useIsMobile } from "./components/HUD";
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
            <span style={{ fontSize: 9, letterSpacing: 2, textTransform: "uppercase", fontFamily: "'Orbitron', monospace", color: done ? "#00e67690" : isActive ? "#00e5ff" : "rgba(255,255,255,0.4)", textShadow: isActive ? "0 0 8px #00e5ff60" : "none" }}>[{s.label}]</span>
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
      <div style={{ fontSize: 8, letterSpacing: 3, color: "rgba(255,255,255,0.35)", textTransform: "uppercase", marginBottom: 4, fontFamily: "'Orbitron', monospace" }}>{label}</div>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "center", gap: 4 }}>
        <span style={{ fontSize: 26, fontWeight: 800, color, fontFamily: "'Orbitron', monospace", textShadow: `0 0 14px ${color}70` }}>{value}</span>
        <span style={{ fontSize: 9, letterSpacing: 2, color: color + "70", textTransform: "uppercase", fontFamily: "'Share Tech Mono', monospace" }}>{unit}</span>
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
  const isMobile = useIsMobile(640);
  const scanSize = isMobile ? 180 : 250;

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
    ? { text: isMobile ? "⚡ BOOSTED" : "⚡ BOOSTED — 4 parallel streams active", color: "#00e676" }
    : { text: isMobile ? "STANDARD MODE" : "Standard mode — single stream", color: "rgba(255,255,255,0.35)" };

  return (
    <div style={{ minHeight: "100vh", position: "relative", overflow: "hidden", background: "#04040a" }}>
      <HyperBG />

      {/* ─── Header ─── */}
      <header style={{ position: "relative", zIndex: 20, padding: isMobile ? "10px 12px" : "12px 22px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, borderBottom: "1px solid rgba(255,64,129,0.1)", background: "linear-gradient(180deg, rgba(14,6,18,0.6), transparent)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 8 : 12 }}>
          <div style={{ position: "relative" }}>
            <img src="/Logo.png" alt="Logo" style={{ width: isMobile ? 34 : 42, height: isMobile ? 34 : 42, borderRadius: 10, border: "1px solid rgba(255,64,129,0.35)", boxShadow: "0 0 18px rgba(255,64,129,0.25)", objectFit: "cover", filter: "saturate(1.3) hue-rotate(-10deg)" }} />
            <div style={{ position: "absolute", inset: -3, borderRadius: 12, border: "1px solid rgba(255,64,129,0.25)", animation: "pulse-glow 2.4s ease-in-out infinite", pointerEvents: "none" }} />
          </div>
          <div>
            <div style={{ fontSize: isMobile ? 11 : 15, fontWeight: 800, fontFamily: "'Orbitron', monospace", letterSpacing: isMobile ? 1.5 : 3, animation: "flicker 7s infinite" }}>
              <span style={{ color: "#ff4081", textShadow: "0 0 14px #ff408190" }}>UNKNOWN</span>
              <span style={{ color: "rgba(255,255,255,0.25)", margin: "0 5px" }}>/</span>
              <span style={{ color: "#00e5ff", textShadow: "0 0 14px #00e5ff90" }}>BOOSTER</span>
              <span style={{ color: "#ff9100", marginLeft: isMobile ? 5 : 8, fontSize: isMobile ? 8 : 10, animation: "blink 1.4s infinite" }}>▲</span>
            </div>
            {!isMobile && <div style={{ fontSize: 8, letterSpacing: 4, color: "rgba(255,255,255,0.3)", fontFamily: "'Share Tech Mono', monospace", textTransform: "uppercase", marginTop: 2 }}>Parallel Stream Acceleration // MK.II</div>}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <HudChip color={boostActive ? "#00e676" : "rgba(255,255,255,0.4)"}>
            {statusChip.text}
          </HudChip>
          <HudChip color="#ab47bc"><Clock /></HudChip>
          <SciButton variant="cyan" size="sm" onClick={onBack}>← Speed Test</SciButton>
        </div>
      </header>

      {/* ─── Main ─── */}
      <main style={{ position: "relative", zIndex: 20, padding: isMobile ? "0 8px 44px" : "0 12px 40px", maxWidth: 900, margin: "0 auto" }}>
        <div style={{ textAlign: "center", marginBottom: 20 }}>
          <div style={{ fontSize: 11, letterSpacing: 4, color: "#ff4081", textTransform: "uppercase", fontFamily: "'Orbitron', monospace", textShadow: "0 0 12px #ff408180", marginBottom: 8 }}>
            <GlitchText text="⚡ NETWORK BOOSTER" color="#ff4081" size={11} letterSpacing={4} />
          </div>
          <div style={{ fontSize: 13, letterSpacing: 3, color: "rgba(255,255,255,0.45)", fontFamily: "'Orbitron', monospace" }}>
            {running ? <GlitchText text="BOOSTING..." color="#ff4081" size={13} letterSpacing={3} /> : phase === "done" ? <GlitchText text="BOOST COMPLETE" color="#00e676" size={13} letterSpacing={3} /> : "Unlock more of your bandwidth while this site is running"}
          </div>
          {netInfo && netInfo.isp !== "—" && phase === "idle" && (
            <div style={{ fontSize: 9, letterSpacing: 2, color: "rgba(255,255,255,0.25)", marginTop: 8, fontFamily: "'Share Tech Mono', monospace" }}>&gt; CARRIER DETECTED: {netInfo.isp.toUpperCase()} // {netInfo.city.toUpperCase()}, {netInfo.country.toUpperCase()}</div>
          )}
        </div>

        {/* ─── Main panel ─── */}
        <HudFrame label={phase === "done" ? "Sequence Complete" : phase === "boost" ? "Overdrive Engaged" : "Boost Sequence // Ready"} color={phase === "done" ? "#00e676" : phase === "boost" ? "#ff4081" : "#00e5ff"} className="hud-panel" style={{ background: "rgba(10,8,22,0.8)", border: `1px solid ${phase === "done" ? "rgba(0,230,118,0.2)" : "rgba(255,64,129,0.14)"}`, borderRadius: 18, padding: "30px 20px 24px", display: "flex", flexDirection: "column", alignItems: "center", gap: 20, position: "relative", overflow: "hidden" }}>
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
                    <div style={{ fontSize: 20, fontWeight: 800, color: "#ff4081", fontFamily: "'Orbitron', monospace", textShadow: "0 0 12px #ff408160" }}>{v}</div>
                    <div style={{ fontSize: 8, letterSpacing: 3, color: "rgba(255,255,255,0.25)", textTransform: "uppercase", fontFamily: "'Share Tech Mono', monospace" }}>{l}</div>
                  </div>
                ))}
              </div>
            </>
          )}

          {(phase === "before" || phase === "after") && (
            <>
              <Scan3D
                active
                size={scanSize}
                color={phase === "after" ? "#00e676" : "#00e5ff"}
                value={live}
                unit="Mbps"
                label={phase === "before" ? "Measuring" : "Boosted"}
                sub={phase === "after" ? "4 parallel streams" : "single stream"}
              />
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
                <StreamBars count={phase === "after" ? 4 : 1} />
                <div style={{ fontSize: 9, letterSpacing: 3, color: "rgba(255,255,255,0.3)", textTransform: "uppercase", fontFamily: "'Share Tech Mono', monospace" }}>
                  {phase === "before" ? "Measuring current speed..." : "Measuring boosted speed... ⚡"}
                </div>
                {phase === "after" && <StepList current={step} />}
              </div>
            </>
          )}

          {phase === "boost" && (
            <>
              <div style={{ animation: "hue-shift 6s linear infinite" }}>
                <Scan3D active size={scanSize} color="#ff4081" value={0} label="Overdrive" sub="opening parallel streams" />
              </div>
              <div style={{ fontSize: 16, fontWeight: 800, letterSpacing: 4, color: "#ff4081", fontFamily: "'Orbitron', monospace", textShadow: "0 0 16px #ff408190", animation: "pulse-glow 1s ease-in-out infinite" }}>⚡ BOOSTING</div>
              <StepList current={step} />
            </>
          )}

          {phase === "done" && (
            <>
              <div style={{ fontSize: 34, filter: "drop-shadow(0 0 20px #00e67680)", animation: "pulse-glow 1.8s ease-in-out infinite" }}>⚡</div>
              <GlitchText text="BOOST COMPLETE" color="#00e676" size={18} letterSpacing={3} />
              {gain >= 0 && after > 0 && (
                <div style={{ fontSize: 11, letterSpacing: 2, color: "rgba(255,255,255,0.5)", fontFamily: "'Share Tech Mono', monospace" }}>
                  SPEED INCREASED BY <span style={{ color: "#00e676", fontSize: 16, fontWeight: 800, textShadow: "0 0 12px #00e67680", fontFamily: "'Orbitron', monospace" }}>+{Math.max(0, gain).toFixed(0)}%</span> — BOOST ACTIVE FOR THIS SESSION
                </div>
              )}
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap", justifyContent: "center", width: "100%", maxWidth: 520 }}>
                <BStat label="Before" value={before > 0 ? before.toFixed(2) : "—"} unit="Mbps" color="#00e5ff" icon="🔹" />
                <BStat label="Boosted" value={after > 0 ? after.toFixed(2) : "—"} unit="Mbps" color="#00e676" icon="⚡" />
                <BStat label="Gain" value={gain > 0 ? `+${gain.toFixed(0)}%` : "—"} unit="faster" color="#ff4081" icon="📈" />
              </div>
              {boostActive && (
                <div style={{ padding: "8px 14px", borderRadius: 10, background: "rgba(0,230,118,0.08)", border: "1px solid rgba(0,230,118,0.25)", fontSize: 9, letterSpacing: 2, color: "#00e676", fontFamily: "'Share Tech Mono', monospace", textTransform: "uppercase", textAlign: "center" }}>
                  ✓ BOOSTED MODE LIVE — speed tests on the main page now use 4 parallel streams
                </div>
              )}
              {lastBoost && phase === "done" && (
                <div style={{ fontSize: 9, letterSpacing: 2, color: "rgba(255,255,255,0.25)", fontFamily: "'Share Tech Mono', monospace" }}>LAST BOOST LOG · {lastBoost.time} · {lastBoost.before.toFixed(1)} → {lastBoost.after.toFixed(1)} Mbps</div>
              )}
            </>
          )}

          {error && (
            <div style={{ fontSize: 10, letterSpacing: 1.5, color: "#ff5252", fontFamily: "'Share Tech Mono', monospace", textAlign: "center", maxWidth: 420, lineHeight: 1.7 }}>⚠ {error}</div>
          )}

          {/* ─── Buttons ─── */}
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", justifyContent: "center", marginTop: 6 }}>
            {phase === "idle" ? (
              <SciButton variant="pink" size="lg" onClick={runBoost}>⚡ Engage Boost</SciButton>
            ) : running ? (
              <SciButton variant="red" onClick={cancel}>■ Abort Sequence</SciButton>
            ) : (
              <>
                <SciButton variant="pink" onClick={runBoost}>↻ Run Again</SciButton>
                <SciButton variant="cyan" onClick={onBack}>← Back to Speed Test</SciButton>
              </>
            )}
          </div>
        </HudFrame>

        {/* ─── How it works ─── */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12, marginTop: 16 }}>
          {[
            ["1️⃣", "Measure", "The booster first measures your real speed using a single connection.", "#00e5ff"],
            ["2️⃣", "Open parallel streams", "It then opens 4 simultaneous download streams to the nearest edge node.", "#ff4081"],
            ["3️⃣", "Stay boosted", "While this site is running, all speed tests use the faster multi-stream connection.", "#00e676"],
          ].map(([ic, t, d, c]) => (
            <div key={t as string} style={{ background: "rgba(10,10,24,0.65)", border: `1px solid ${(c as string)}18`, borderRadius: 12, padding: "14px 16px", position: "relative", overflow: "hidden" }}>
              <div style={{ position: "absolute", top: 0, left: 0, width: 8, height: 8, borderTop: `1px solid ${c as string}55`, borderLeft: `1px solid ${c as string}55` }} />
              <div style={{ fontSize: 16, marginBottom: 6, filter: `drop-shadow(0 0 8px ${c as string}60)` }}>{ic}</div>
              <div style={{ fontSize: 10, letterSpacing: 2, color: c as string, textTransform: "uppercase", fontWeight: 700, marginBottom: 4, fontFamily: "'Orbitron', monospace" }}>{t}</div>
              <div style={{ fontSize: 9, lineHeight: 1.7, color: "rgba(255,255,255,0.35)", fontFamily: "'Rajdhani', sans-serif", letterSpacing: 0.4 }}>{d}</div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div style={{ marginTop: 16, background: "rgba(8,8,20,0.6)", border: "1px solid rgba(255,64,129,0.08)", borderRadius: 12, padding: "10px 14px", display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <span style={{ fontSize: 8, letterSpacing: 2, color: "rgba(255,255,255,0.2)", fontFamily: "'Share Tech Mono', monospace" }}>Booster works while this site is running. Real-world gains depend on your network provider and plan.</span>
          <span style={{ fontSize: 8, letterSpacing: 2, fontFamily: "'Orbitron', monospace", color: "#ff408130" }}>UNKNOWN BOOSTER™ // MK.II // Parallel Streams</span>
        </div>
      </main>
    </div>
  );
}
