#!/usr/bin/env node
// Generates the lead II ECG trace used on the home page.
//
//   node scripts/ecg/generate-ecg.mjs
//
// Writes _data/ecg_trace.json, which _includes/ecg_strip.liquid renders as SVG.
// All geometry is in millimetres of ECG paper: 25 mm/s and 10 mm/mV, so one small
// square is 1 mm (0.04 s, 0.1 mV) and one large square is 5 mm (0.2 s, 0.5 mV).
// Change the numbers in WAVE or RHYTHM and run the script again.

import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PAPER = { mmPerSecond: 25, mmPerMillivolt: 10 };

// One sinus complex. Times in seconds from P wave onset, amplitudes in mV.
const WAVE = {
  p: { duration: 0.09, amplitude: 0.15 }, // smooth, upright Gaussian
  prInterval: 0.16, // P onset to QRS onset; the PR segment after the P wave is flat
  // QRS vertices, relative to QRS onset: small q, sharp R, small s. Total 0.09 s.
  qrs: [
    [0.0, 0.0],
    [0.018, -0.1], // q
    [0.042, 1.25], // R
    [0.068, -0.22], // s
    [0.09, 0.0], // J point, back to the isoelectric line
  ],
  // T wave: asymmetric Gaussian, slower upstroke than downstroke.
  t: { peakAfterQrsOnset: 0.315, amplitude: 0.3, sigmaUp: 0.034, sigmaDown: 0.024 },
};

// Rate about 70 bpm (RR about 0.86 s), varying a few percent beat to beat.
const RHYTHM = { beats: 4, meanRR: 0.86, variation: 0.03, seed: 7, leadIn: 0.12, tail: 0.02 };

const GRID = { heightMm: 25, baselineMm: 17.5 }; // 5 large squares tall; room for a 1.25 mV R

// ---------------------------------------------------------------- helpers

function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Gaussian bump cut at ±3σ and shifted so it meets the baseline exactly (no step). */
function bump(x, sigma, k = 3) {
  const z = x / sigma;
  if (Math.abs(z) >= k) return 0;
  const floor = Math.exp(-(k * k) / 2);
  return (Math.exp(-(z * z) / 2) - floor) / (1 - floor);
}

/** Voltage of one complex at time t (s) after its P onset. */
function complexVoltage(t) {
  const { p, prInterval, qrs, t: T } = WAVE;
  let v = 0;
  // P wave: ±3σ spans its duration.
  const pSigma = p.duration / 6;
  v += p.amplitude * bump(t - p.duration / 2, pSigma);
  // QRS: straight strokes between the vertices.
  const tq = t - prInterval;
  if (tq > 0 && tq < qrs[qrs.length - 1][0]) {
    for (let i = 1; i < qrs.length; i++) {
      const [t0, v0] = qrs[i - 1];
      const [t1, v1] = qrs[i];
      if (tq <= t1) {
        v += v0 + ((v1 - v0) * (tq - t0)) / (t1 - t0);
        break;
      }
    }
  }
  // T wave.
  const dt = tq - T.peakAfterQrsOnset;
  v += T.amplitude * bump(dt, dt < 0 ? T.sigmaUp : T.sigmaDown);
  return v;
}

const r2 = (n) => Math.round(n * 100) / 100;
const xOf = (s) => s * PAPER.mmPerSecond;
const yOf = (mv) => GRID.baselineMm - mv * PAPER.mmPerMillivolt;

// ---------------------------------------------------------------- build

const rand = mulberry32(RHYTHM.seed);
const rrs = Array.from({ length: RHYTHM.beats }, () => RHYTHM.meanRR * (1 + RHYTHM.variation * (rand() * 2 - 1)));

// Each beat's path runs from a little before its P wave to a little before the next one.
const beats = [];
let cursor = 0;
for (let i = 0; i < RHYTHM.beats; i++) {
  const start = cursor;
  const pOnset = start + RHYTHM.leadIn;
  const end = i === RHYTHM.beats - 1 ? pOnset + rrs[i] - RHYTHM.leadIn + RHYTHM.tail : start + rrs[i];
  cursor = end;

  // Sample finely: 2 ms everywhere, 0.5 ms through the QRS so its corners stay sharp.
  const qrsOn = pOnset + WAVE.prInterval;
  const qrsOff = qrsOn + WAVE.qrs[WAVE.qrs.length - 1][0];
  const times = new Set();
  for (let t = start; t <= end + 1e-9; t += 0.002) times.add(Math.round(t * 1e4) / 1e4);
  for (let t = qrsOn; t <= qrsOff; t += 0.0005) times.add(Math.round(t * 1e4) / 1e4);
  for (const [tv] of WAVE.qrs) times.add(Math.round((qrsOn + tv) * 1e4) / 1e4);
  times.add(Math.round(end * 1e4) / 1e4);
  const sorted = [...times].filter((t) => t >= start - 1e-9 && t <= end + 1e-9).sort((a, b) => a - b);

  // Drop points on straight runs (flat baseline, QRS strokes) to keep the path small.
  const pts = sorted.map((t) => [xOf(t), yOf(complexVoltage(t - pOnset))]);
  const kept = [pts[0]];
  for (let j = 1; j < pts.length - 1; j++) {
    const [ax, ay] = kept[kept.length - 1];
    const [bx, by] = pts[j];
    const [cx, cy] = pts[j + 1];
    const cross = Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
    if (cross > 0.0004) kept.push(pts[j]);
  }
  kept.push(pts[pts.length - 1]);

  const d = "M" + kept.map(([x, y]) => `${r2(x)} ${r2(y)}`).join("L");
  beats.push({
    d,
    x0: r2(xOf(start)),
    x1: r2(xOf(end)),
    rx: r2(xOf(qrsOn + WAVE.qrs[2][0])), // R peak
    ry: r2(yOf(WAVE.qrs[2][1])),
    rr: Math.round(rrs[i] * 1000) / 1000,
  });
}

const widthMm = Math.ceil(xOf(cursor) / 5) * 5;
const out = {
  generated_by: "scripts/ecg/generate-ecg.mjs",
  paper: PAPER,
  width: widthMm,
  height: GRID.heightMm,
  baseline: GRID.baselineMm,
  heart_rate_bpm: Math.round(60 / (rrs.reduce((a, b) => a + b, 0) / rrs.length)),
  beats,
};

const here = dirname(fileURLToPath(import.meta.url));
const file = join(here, "..", "..", "_data", "ecg_trace.json");
writeFileSync(file, JSON.stringify(out, null, 2) + "\n");
console.log(
  `wrote ${file}: ${beats.length} beats, ${widthMm} x ${GRID.heightMm} mm, ~${out.heart_rate_bpm} bpm, RR ${beats.map((b) => b.rr).join(" / ")} s`
);
