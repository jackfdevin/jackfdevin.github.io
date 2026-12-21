/* Lead II waveform model for the home-page ECG strip.
 *
 * Shared by the page (window.ECGWave, used when the visitor changes the rate) and by
 * scripts/ecg/generate-ecg.mjs (which writes the default trace to _data/ecg_trace.json,
 * so the page reads correctly without JavaScript).
 *
 * Geometry is in millimetres of ECG paper: 25 mm/s and 10 mm/mV. One small square is
 * 1 mm (0.04 s, 0.1 mV); one large square is 5 mm (0.2 s, 0.5 mV).
 *
 * At 70 bpm: P 0.09 s and 0.15 mV, PR 0.16 s, QRS 0.09 s with R 1.25 mV, T 0.3 mV and
 * asymmetric, QT about 0.38 s. Intervals follow the rate: QT by Fridericia (QTc 0.40 s),
 * PR shortens a little as the rate rises. Complexes are summed, so at fast rates the
 * next P wave can ride on the T wave, as it does on a real trace.
 */
(function (root) {
  "use strict";

  var PAPER = { mmPerSecond: 25, mmPerMillivolt: 10 };
  var GRID = { heightMm: 25, baselineMm: 17.5, minWidthMm: 90 };
  var REF_RR = 60 / 70;

  var WAVE = {
    p: { duration: 0.09, amplitude: 0.15 },
    prInterval: 0.16,
    // QRS vertices relative to QRS onset (s, mV): small q, sharp R, small s, J point.
    qrs: [
      [0.0, 0.0],
      [0.018, -0.1],
      [0.042, 1.25],
      [0.068, -0.22],
      [0.09, 0.0],
    ],
    t: { amplitude: 0.3, sigmaUp: 0.034, sigmaDown: 0.024 },
    qtc: 0.4,
  };

  // stages: beats that carry a career stage. The strip shows as many beats as fit on
  // minWidthMm of paper (never fewer than `stages`), and spreads the stages across them.
  var DEFAULTS = { bpm: 70, stages: 4, variation: 0.03, seed: 7, leadIn: 0.12, tail: 0.02 };

  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** Gaussian bump cut at ±3σ and shifted to meet the baseline exactly (no step). */
  function bump(x, sigma) {
    var k = 3;
    var z = x / sigma;
    if (Math.abs(z) >= k) return 0;
    var floor = Math.exp(-(k * k) / 2);
    return (Math.exp(-(z * z) / 2) - floor) / (1 - floor);
  }

  /** Intervals for one beat, from its RR interval. */
  function intervals(rr) {
    var qt = WAVE.qtc * Math.cbrt(rr); // Fridericia
    var scale = qt / (WAVE.qtc * Math.cbrt(REF_RR));
    var pr = Math.min(0.2, Math.max(0.12, WAVE.prInterval * Math.pow(rr / REF_RR, 0.25)));
    return {
      pr: pr,
      // T peak and widths scale with QT so the T wave always ends at the QT point.
      tPeak: 0.315 * scale,
      sigmaUp: WAVE.t.sigmaUp * scale,
      sigmaDown: WAVE.t.sigmaDown * scale,
    };
  }

  /** Voltage of one complex at time t (s) after its P onset. */
  function complexVoltage(t, iv) {
    var v = 0;
    var p = WAVE.p;
    v += p.amplitude * bump(t - p.duration / 2, p.duration / 6);
    var qrs = WAVE.qrs;
    var tq = t - iv.pr;
    if (tq > 0 && tq < qrs[qrs.length - 1][0]) {
      for (var i = 1; i < qrs.length; i++) {
        if (tq <= qrs[i][0]) {
          var t0 = qrs[i - 1][0];
          var v0 = qrs[i - 1][1];
          v += v0 + ((qrs[i][1] - v0) * (tq - t0)) / (qrs[i][0] - t0);
          break;
        }
      }
    }
    var dt = tq - iv.tPeak;
    v += WAVE.t.amplitude * bump(dt, dt < 0 ? iv.sigmaUp : iv.sigmaDown);
    return v;
  }

  var r2 = function (n) {
    return Math.round(n * 100) / 100;
  };
  var round4 = function (n) {
    return Math.round(n * 1e4) / 1e4;
  };

  /**
   * Build the trace. Returns { width, height, baseline, heart_rate_bpm, beats: [{ d, x0, x1, rx, ry, rr }] }.
   * Each beat's path runs from just before its P wave to just before the next one.
   */
  function generate(options) {
    var o = {};
    for (var key in DEFAULTS) o[key] = options && options[key] !== undefined ? options[key] : DEFAULTS[key];

    var meanRR = 60 / o.bpm;
    var paperSeconds = GRID.minWidthMm / PAPER.mmPerSecond;
    // Leave room after the last P onset for its QRS and T wave (about 0.5 s).
    o.beats = Math.max(o.stages, Math.floor((paperSeconds - 0.5) / meanRR) + 1);
    var rand = mulberry32(o.seed);
    var rrs = [];
    for (var i = 0; i < o.beats; i++) rrs.push(meanRR * (1 + o.variation * (rand() * 2 - 1)));
    var stageBeats = [];
    for (i = 0; i < o.stages; i++) stageBeats.push(o.stages === 1 ? 0 : Math.round((i * (o.beats - 1)) / (o.stages - 1)));

    // Complex onsets (P onset of each beat) and segment boundaries.
    var complexes = [];
    var starts = [];
    var cursor = 0;
    for (i = 0; i < o.beats; i++) {
      starts.push(cursor);
      complexes.push({ onset: cursor + o.leadIn, iv: intervals(rrs[i]) });
      cursor += rrs[i];
    }
    var last = complexes[o.beats - 1];
    var lastEnd = last.onset + last.iv.tPeak + last.iv.pr + 3 * last.iv.sigmaDown + o.tail;
    var end = Math.max(cursor, lastEnd);

    function voltage(t) {
      var v = 0;
      for (var c = 0; c < complexes.length; c++) {
        var local = t - complexes[c].onset;
        if (local > -0.01 && local < 1.2) v += complexVoltage(local, complexes[c].iv);
      }
      return v;
    }
    var xOf = function (s) {
      return s * PAPER.mmPerSecond;
    };
    var yOf = function (mv) {
      return GRID.baselineMm - mv * PAPER.mmPerMillivolt;
    };

    var beats = [];
    for (i = 0; i < o.beats; i++) {
      var start = starts[i];
      var stop = i === o.beats - 1 ? end : starts[i + 1];
      var c = complexes[i];
      var qrsOn = c.onset + c.iv.pr;
      var qrsOff = qrsOn + WAVE.qrs[WAVE.qrs.length - 1][0];

      // 2 ms everywhere, 0.5 ms through the QRS so its corners stay sharp.
      var times = {};
      var t;
      for (t = start; t <= stop + 1e-9; t += 0.002) times[round4(t)] = 1;
      for (t = qrsOn; t <= qrsOff; t += 0.0005) times[round4(t)] = 1;
      for (var q = 0; q < WAVE.qrs.length; q++) times[round4(qrsOn + WAVE.qrs[q][0])] = 1;
      times[round4(stop)] = 1;
      var sorted = Object.keys(times)
        .map(Number)
        .filter(function (tt) {
          return tt >= start - 1e-9 && tt <= stop + 1e-9;
        })
        .sort(function (a, b) {
          return a - b;
        });

      var pts = sorted.map(function (tt) {
        return [xOf(tt), yOf(voltage(tt))];
      });
      // Drop points on straight runs to keep the path small.
      var kept = [pts[0]];
      for (var j = 1; j < pts.length - 1; j++) {
        var a = kept[kept.length - 1];
        var b = pts[j];
        var n = pts[j + 1];
        if (Math.abs((b[0] - a[0]) * (n[1] - a[1]) - (b[1] - a[1]) * (n[0] - a[0])) > 0.0004) kept.push(b);
      }
      kept.push(pts[pts.length - 1]);

      beats.push({
        d:
          "M" +
          kept
            .map(function (pt) {
              return r2(pt[0]) + " " + r2(pt[1]);
            })
            .join("L"),
        x0: r2(xOf(start)),
        x1: r2(xOf(stop)),
        rx: r2(xOf(qrsOn + WAVE.qrs[2][0])),
        ry: r2(yOf(WAVE.qrs[2][1])),
        rr: Math.round(rrs[i] * 1000) / 1000,
      });
    }

    var mean =
      rrs.reduce(function (s, x) {
        return s + x;
      }, 0) / rrs.length;
    return {
      paper: PAPER,
      width: Math.max(GRID.minWidthMm, Math.ceil(xOf(end) / 5) * 5),
      min_width: GRID.minWidthMm,
      height: GRID.heightMm,
      baseline: GRID.baselineMm,
      bpm: o.bpm,
      heart_rate_bpm: Math.round(60 / mean),
      stage_beats: stageBeats,
      beats: beats,
    };
  }

  root.ECGWave = { generate: generate, DEFAULTS: DEFAULTS };
})(typeof window !== "undefined" ? window : globalThis);
