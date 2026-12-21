/* Home-page ECG strip: draws the trace as the visitor scrolls, one career stage per
 * labelled beat, and lets the visitor change the heart rate.
 *
 * One requestAnimationFrame loop reads the strip's scroll progress and writes styles
 * straight onto the SVG. Native scrolling throughout (no smoothing library), so
 * al-folio's anchors, table of contents and search behave as normal.
 *
 * The pen moves at constant paper speed (25 mm/s on the trace), so a QRS is drawn as
 * quickly as a real recorder writes it. Changing the rate regenerates the trace with
 * assets/js/ecg-wave.js: more beats fit on the strip at faster rates, and a slow rate
 * makes the strip longer than the screen, so it slides under the pen.
 */
(function () {
  "use strict";

  var section = document.querySelector("[data-ecg]");
  if (!section) return;

  var SVG_NS = "http://www.w3.org/2000/svg";
  var motion = window.matchMedia("(prefers-reduced-motion: no-preference)");

  // 0.00 to 0.05   strip pins, trace waits at the left edge
  // 0.05 to 0.95   the pen writes the trace at constant paper speed
  // 0.95 to 1.00   finished strip holds before the page moves on
  var WINDOW = [0.05, 0.95];

  var clamp = function (v, lo, hi) {
    return Math.min(hi === undefined ? 1 : hi, Math.max(lo === undefined ? 0 : lo, v));
  };
  var range = function (v, a, b) {
    return clamp((v - a) / (b - a));
  };

  var pin = section.querySelector(".ecg__pin");
  var viewport = section.querySelector(".ecg__viewport");
  var track = section.querySelector("[data-ecg-track]");
  var svg = section.querySelector(".ecg__svg");
  var grid = section.querySelector(".ecg__grid");
  var ghostGroup = section.querySelector(".ecg__ghost");
  var beatGroup = section.querySelector(".ecg__beats");
  var pen = section.querySelector("[data-ecg-pen]");
  var yearEl = section.querySelector("[data-ecg-year]");
  var captionTitle = section.querySelector(".ecg__caption-title");
  var captionBody = section.querySelector(".ecg__caption-body");
  var labels = Array.prototype.slice.call(section.querySelectorAll(".ecg__label"));
  var steps = Array.prototype.slice.call(section.querySelectorAll(".ecg__steps li"));
  var stages = Array.prototype.slice.call(section.querySelectorAll(".ecg__list li")).map(function (li) {
    var y = parseInt(li.getAttribute("data-year"), 10);
    return { year: isNaN(y) ? null : y, title: li.getAttribute("data-title"), body: li.getAttribute("data-body") };
  });
  var yearsKnown = stages.every(function (s) {
    return s.year !== null;
  });

  // ------------------------------------------------------------ trace state

  var viewBoxWidth = 0;
  var beats = []; // { path, total, x0, x1, xs, ls }
  var stageX = []; // R-wave x (mm) of each stage's beat
  var startX = 0;
  var endX = 0;

  /** x (paper position) to drawn-length lookup for one path. x only ever increases along a trace. */
  function indexPath(path) {
    var total = path.getTotalLength();
    var n = 400;
    var xs = new Float32Array(n + 1);
    var ls = new Float32Array(n + 1);
    for (var i = 0; i <= n; i++) {
      ls[i] = (total * i) / n;
      xs[i] = path.getPointAtLength(ls[i]).x;
    }
    return {
      path: path,
      total: total,
      x0: parseFloat(path.getAttribute("data-x0")),
      x1: parseFloat(path.getAttribute("data-x1")),
      xs: xs,
      ls: ls,
    };
  }

  function lengthAtX(beat, x) {
    var xs = beat.xs;
    var lo = 0;
    var hi = xs.length - 1;
    if (x <= xs[0]) return 0;
    if (x >= xs[hi]) return beat.total;
    while (hi - lo > 1) {
      var mid = (lo + hi) >> 1;
      if (xs[mid] < x) lo = mid;
      else hi = mid;
    }
    var span = xs[hi] - xs[lo];
    return beat.ls[lo] + (beat.ls[hi] - beat.ls[lo]) * (span > 0 ? (x - xs[lo]) / span : 0);
  }

  /** Read the trace that is in the DOM (server-rendered, or just rebuilt). */
  function readTrace() {
    viewBoxWidth = svg.viewBox.baseVal.width;
    beats = Array.prototype.slice.call(beatGroup.querySelectorAll("path")).map(indexPath);
    var stageBeats = (section.getAttribute("data-stage-beats") || "").split(",").map(Number);
    stageX = stageBeats.map(function (i) {
      return parseFloat(beats[i].path.getAttribute("data-rx"));
    });
    startX = beats[0].x0;
    endX = beats[beats.length - 1].x1;
  }

  /** Replace the trace with one generated at a new rate. */
  function rebuild(bpm) {
    var trace = window.ECGWave.generate({ bpm: bpm, stages: stages.length });

    svg.setAttribute("viewBox", "0 0 " + trace.width + " " + trace.height);
    grid.setAttribute("width", trace.width);
    track.style.setProperty("--ecg-aspect", trace.width + " / " + trace.height);
    track.style.setProperty("--ecg-w-ratio", String(trace.width / trace.min_width));
    section.setAttribute("data-stage-beats", trace.stage_beats.join(","));
    svg.setAttribute(
      "aria-label",
      "An ECG trace in lead II: sinus rhythm at about " +
        trace.heart_rate_bpm +
        " beats per minute, with one labelled beat for each career stage listed below."
    );

    ghostGroup.textContent = "";
    beatGroup.textContent = "";
    trace.beats.forEach(function (b) {
      var ghost = document.createElementNS(SVG_NS, "path");
      ghost.setAttribute("d", b.d);
      ghostGroup.appendChild(ghost);
      var path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", b.d);
      path.setAttribute("pathLength", "1");
      path.setAttribute("data-x0", b.x0);
      path.setAttribute("data-x1", b.x1);
      path.setAttribute("data-rx", b.rx);
      beatGroup.appendChild(path);
    });
    trace.stage_beats.forEach(function (beatIndex, k) {
      if (labels[k]) labels[k].style.left = (trace.beats[beatIndex].rx / trace.width) * 100 + "%";
    });

    readTrace();
    measure();
    lastStage = -2;
    lastYear = null;
    if (raf) draw(true);
  }

  // ------------------------------------------------------------ layout

  var pinTop = 0;
  var pinHeight = 0;
  var trackWidth = 0;
  var viewportWidth = 0;
  function measure() {
    var nav = parseFloat(getComputedStyle(section).getPropertyValue("--ecg-nav")) || 57;
    var vh = window.innerHeight;
    pinHeight = pin.offsetHeight;
    trackWidth = track.offsetWidth;
    viewportWidth = viewport.clientWidth;
    // Centre the pinned block in the space under the navbar, but never lower than where
    // it sits at the top of the page, so setting this never moves anything on load.
    var naturalTop = section.getBoundingClientRect().top + window.scrollY;
    var centred = (vh + nav - pinHeight) / 2;
    pinTop = Math.round(Math.max(nav + 8, Math.min(centred, naturalTop)));
    section.style.setProperty("--ecg-pin-top", pinTop + "px");
  }

  // ------------------------------------------------------------ drawing

  var lastP = -1;
  var lastStage = -2;
  var lastYear = null;
  var lastFadeL = null;
  var lastFadeR = null;

  function render(p) {
    var x = startX + (endX - startX) * range(p, WINDOW[0], WINDOW[1]);

    // Trace and pen.
    var penPoint = null;
    for (var i = 0; i < beats.length; i++) {
      var b = beats[i];
      var l = lengthAtX(b, x);
      b.path.style.strokeDashoffset = String(1 - l / b.total);
      if (x >= b.x0 && (x < b.x1 || i === beats.length - 1)) penPoint = b.path.getPointAtLength(l);
    }
    if (penPoint) pen.setAttribute("transform", "translate(" + penPoint.x + " " + penPoint.y + ")");

    // Keep the pen in view by sliding the strip under it when the strip is wider than the screen.
    var shift = 0;
    if (trackWidth > viewportWidth + 1) {
      var penPx = (x / viewBoxWidth) * trackWidth;
      shift = clamp(penPx - viewportWidth * 0.62, 0, trackWidth - viewportWidth);
    }
    track.style.transform = shift ? "translate3d(" + -shift.toFixed(1) + "px,0,0)" : "";
    var fadeL = shift > 1 ? "9%" : "0%";
    var fadeR = shift < trackWidth - viewportWidth - 1 ? "9%" : "0%";
    if (fadeL !== lastFadeL || fadeR !== lastFadeR) {
      lastFadeL = fadeL;
      lastFadeR = fadeR;
      viewport.style.setProperty("--ecg-fade-l", fadeL);
      viewport.style.setProperty("--ecg-fade-r", fadeR);
    }

    // Which stage: a stage begins when its beat's R wave is written.
    var reached = -1;
    for (var j = 0; j < stageX.length; j++) if (x >= stageX[j]) reached = j;
    var stage = Math.max(0, reached);

    if (reached !== lastStage) {
      lastStage = reached;
      labels.forEach(function (el, k) {
        el.classList.toggle("is-reached", k <= reached);
      });
      steps.forEach(function (el, k) {
        el.classList.toggle("is-on", k <= reached);
      });
      if (captionTitle.textContent !== stages[stage].title) {
        captionTitle.textContent = stages[stage].title;
        captionBody.textContent = stages[stage].body;
      }
    }

    // Year readout counts up between the stages' R waves.
    var year;
    if (!yearsKnown) {
      year = "[YEAR]";
    } else if (reached < 0) {
      year = stages[0].year;
    } else if (reached >= stageX.length - 1) {
      year = stages[stageX.length - 1].year;
    } else {
      var f = range(x, stageX[reached], stageX[reached + 1]);
      year = Math.floor(stages[reached].year + (stages[reached + 1].year - stages[reached].year) * f);
    }
    if (year !== lastYear) {
      lastYear = year;
      yearEl.textContent = String(year);
    }
  }

  /** Read the strip's progress and draw. `force` redraws even if progress hasn't moved. */
  function draw(force) {
    var rect = section.getBoundingClientRect();
    if (!force && (rect.bottom < 0 || rect.top > window.innerHeight)) return;
    var p = clamp((pinTop - rect.top) / Math.max(1, rect.height - pinHeight));
    if (!force && Math.abs(p - lastP) < 0.00005) return;
    lastP = p;
    render(p);
  }

  var raf = 0;
  function frame() {
    raf = requestAnimationFrame(frame);
    draw(false);
  }

  function start() {
    if (raf) return;
    measure();
    lastP = -1;
    lastStage = -2;
    lastYear = null;
    raf = requestAnimationFrame(frame);
  }

  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
    // Hand back to the static, fully drawn version.
    beats.forEach(function (b) {
      b.path.style.strokeDashoffset = "";
    });
    track.style.transform = "";
    section.style.removeProperty("--ecg-pin-top");
  }

  function sync() {
    if (motion.matches) start();
    else stop();
  }

  // ------------------------------------------------------------ rate control

  var rateWrap = section.querySelector("[data-ecg-rate-wrap]");
  var rateInput = section.querySelector("[data-ecg-rate]");
  var rateOut = section.querySelector("[data-ecg-rate-out]");
  if (rateWrap && rateInput && rateOut && window.ECGWave) {
    var pending = 0;
    rateInput.addEventListener("input", function () {
      var bpm = Number(rateInput.value);
      rateOut.textContent = bpm + " bpm";
      // Regenerate at most once a frame while the slider is dragged.
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(function () {
        rebuild(bpm);
      });
    });
  }

  readTrace();
  window.addEventListener("resize", function () {
    measure();
    lastP = -1;
  });
  if (motion.addEventListener) motion.addEventListener("change", sync);
  sync();
})();
