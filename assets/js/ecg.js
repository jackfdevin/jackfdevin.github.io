/* Home-page ECG strip: draws one beat per career stage as the visitor scrolls.
 *
 * One requestAnimationFrame loop reads the strip's scroll progress and writes styles
 * straight onto the SVG. Native scrolling throughout (no smoothing library), so
 * al-folio's anchors, table of contents and search behave as normal.
 *
 * The pen moves at constant paper speed (25 mm/s on the trace), so it slows for nothing:
 * a QRS is drawn as quickly as it was recorded, the way a real recorder writes it.
 */
(function () {
  "use strict";

  var section = document.querySelector("[data-ecg]");
  if (!section) return;

  var motion = window.matchMedia("(prefers-reduced-motion: no-preference)");

  // 0.00 to 0.05   strip pins, trace waits at the left edge
  // 0.05 to 0.95   the pen writes all four beats at constant paper speed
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
  var pen = section.querySelector("[data-ecg-pen]");
  var yearEl = section.querySelector("[data-ecg-year]");
  var caption = section.querySelector("[data-ecg-caption]");
  var captionTitle = caption.querySelector(".ecg__caption-title");
  var captionBody = caption.querySelector(".ecg__caption-body");
  var labels = Array.prototype.slice.call(section.querySelectorAll(".ecg__label"));
  var steps = Array.prototype.slice.call(section.querySelectorAll(".ecg__steps li"));
  var stages = Array.prototype.slice.call(section.querySelectorAll(".ecg__list li")).map(function (li) {
    var y = parseInt(li.getAttribute("data-year"), 10);
    return { year: isNaN(y) ? null : y, title: li.getAttribute("data-title"), body: li.getAttribute("data-body") };
  });
  var yearsKnown = stages.every(function (s) {
    return s.year !== null;
  });

  var viewBoxWidth = svg.viewBox.baseVal.width;

  // Each beat path, with a lookup from paper position (x, mm) to drawn length.
  var beats = Array.prototype.slice.call(section.querySelectorAll(".ecg__beats path")).map(function (path) {
    var total = path.getTotalLength();
    var n = 400;
    var xs = new Float32Array(n + 1);
    var ls = new Float32Array(n + 1);
    for (var i = 0; i <= n; i++) {
      var l = (total * i) / n;
      ls[i] = l;
      xs[i] = path.getPointAtLength(l).x;
    }
    return {
      path: path,
      total: total,
      x0: parseFloat(path.getAttribute("data-x0")),
      x1: parseFloat(path.getAttribute("data-x1")),
      rx: parseFloat(path.getAttribute("data-rx")),
      xs: xs,
      ls: ls,
    };
  });
  var startX = beats[0].x0;
  var endX = beats[beats.length - 1].x1;

  /** Drawn length at which the trace reaches paper position x. x only ever increases along a trace. */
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
    var t = span > 0 ? (x - xs[lo]) / span : 0;
    return beat.ls[lo] + (beat.ls[hi] - beat.ls[lo]) * t;
  }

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

    // Phone: keep the pen in view by sliding the strip under it.
    var shift = 0;
    if (trackWidth > viewportWidth + 1) {
      var penPx = (x / viewBoxWidth) * trackWidth;
      shift = clamp(penPx - viewportWidth * 0.62, 0, trackWidth - viewportWidth);
    }
    track.style.transform = shift ? "translate3d(" + -shift.toFixed(1) + "px,0,0)" : "";
    // Fade only the edges that have more trace beyond them.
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
    for (var j = 0; j < beats.length; j++) if (x >= beats[j].rx) reached = j;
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

    // Year readout counts up between R waves.
    var year;
    if (!yearsKnown) {
      year = "[YEAR]";
    } else if (reached < 0) {
      year = stages[0].year;
    } else if (reached >= beats.length - 1) {
      year = stages[beats.length - 1].year;
    } else {
      var f = range(x, beats[reached].rx, beats[reached + 1].rx);
      year = Math.floor(stages[reached].year + (stages[reached + 1].year - stages[reached].year) * f);
    }
    if (year !== lastYear) {
      lastYear = year;
      yearEl.textContent = String(year);
    }
  }

  var raf = 0;
  function frame() {
    raf = requestAnimationFrame(frame);
    // Read first, then write.
    var rect = section.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > window.innerHeight) return;
    var p = clamp((pinTop - rect.top) / Math.max(1, rect.height - pinHeight));
    if (Math.abs(p - lastP) < 0.00005) return;
    lastP = p;
    render(p);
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

  window.addEventListener("resize", function () {
    measure();
    lastP = -1;
  });
  if (motion.addEventListener) motion.addEventListener("change", sync);
  sync();
})();
