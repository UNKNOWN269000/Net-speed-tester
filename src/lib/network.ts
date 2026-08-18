/* ──────────────── TYPES ──────────────── */

export interface NetInfo {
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

export interface DeviceNet {
  type: string;
  effectiveType: string;
  downlink: number;
  rtt: number;
  saveData: boolean;
  online: boolean;
}

/* ──────── REAL NETWORK INFO FETCH ──────── */
export async function fetchNetInfo(): Promise<NetInfo> {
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
export function getDeviceNet(): DeviceNet {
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

/* ──────── REAL DOWNLOAD SPEED TEST (single stream) ──────── */
export async function measureDownload(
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
        // fallback: just await the blob
        await resp.blob();
      } else {
        // Stream read to get progress
        const reader = resp.body.getReader();
        let received = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          received += value.length;
        }
      }
      const t1 = performance.now();
      const durationSec = (t1 - t0) / 1000;
      const bitsLoaded = bytes * 8;
      const speedMbps = bitsLoaded / durationSec / 1_000_000;
      // Only count non-warmup measurements (skip first if tiny)
      if (i > 0 || durationSec > 0.05) {
        speeds.push(speedMbps);
      }
      progress = (i + 1) / sizes.length;
      const currentAvg = speeds.length > 0
        ? speeds.reduce((a, b) => a + b, 0) / speeds.length
        : speedMbps;
      onProgress(currentAvg, progress);

      // If a single request took >3s, we have enough data
      if (durationSec > 3) break;
    } catch (e: any) {
      if (e.name === "AbortError") break;
      // skip failed request
    }
  }
  if (speeds.length === 0) return 0;
  // Use 90th percentile
  const sorted = [...speeds].sort((a, b) => a - b);
  const idx = Math.floor(sorted.length * 0.9);
  return sorted[Math.min(idx, sorted.length - 1)];
}

/* ──────── BOOSTED DOWNLOAD (multi-stream, parallel connections) ────────
 * The booster opens several parallel download streams at once. Many networks
 * throttle or slow-start a single connection, so splitting the load across
 * parallel connections can genuinely use more of your available bandwidth. */
export async function measureDownloadBoosted(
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
  const streams = 4;
  const speeds: number[] = [];
  let progress = 0;

  for (let i = 0; i < sizes.length; i++) {
    if (signal.aborted) break;
    const bytes = sizes[i];
    const t0 = performance.now();
    // Fire N parallel download streams of the same size
    const results = await Promise.allSettled(
      Array.from({ length: streams }, (_, s) =>
        fetch(`https://speed.cloudflare.com/__down?bytes=${bytes}&stream=${s}&_=${Date.now()}-${s}`, {
          cache: "no-store",
          mode: "cors",
          signal,
        }).then(r => r.blob())
      )
    );
    const t1 = performance.now();
    const ok = results.filter(r => r.status === "fulfilled").length;
    if (ok === 0) break;
    const durationSec = (t1 - t0) / 1000;
    const bitsLoaded = bytes * 8 * ok;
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
  }
  if (speeds.length === 0) return 0;
  const sorted = [...speeds].sort((a, b) => a - b);
  const idx = Math.floor(sorted.length * 0.9);
  return sorted[Math.min(idx, sorted.length - 1)];
}

/* ──────── REAL UPLOAD SPEED TEST ──────── */
export async function measureUpload(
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
    // Fill with random-ish data to avoid compression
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
