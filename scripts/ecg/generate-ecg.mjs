#!/usr/bin/env node
// Generates the default lead II ECG trace for the home page.
//
//   node scripts/ecg/generate-ecg.mjs [bpm]
//
// The waveform model lives in assets/js/ecg-wave.js, which the page also uses when a
// visitor changes the rate. This script runs the same model at the default rate and
// writes _data/ecg_trace.json, so the strip is drawn in the HTML even without JavaScript.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const sandbox = { Math, Object, Number };
sandbox.globalThis = sandbox;
vm.runInNewContext(readFileSync(join(root, "assets/js/ecg-wave.js"), "utf8"), sandbox);

const bpm = Number(process.argv[2]) || sandbox.ECGWave.DEFAULTS.bpm;
const trace = sandbox.ECGWave.generate({ bpm });
const out = { generated_by: "scripts/ecg/generate-ecg.mjs (model: assets/js/ecg-wave.js)", ...trace };

const file = join(root, "_data", "ecg_trace.json");
writeFileSync(file, JSON.stringify(out, null, 2) + "\n");
console.log(
  `wrote ${file}: ${trace.beats.length} beats at ${bpm} bpm, ${trace.width} x ${trace.height} mm, RR ${trace.beats.map((b) => b.rr).join(" / ")} s`
);
