/* ==========================================================================
   home.js — interaction and motion for the homepage.
   --------------------------------------------------------------------------
   Progressive: the page is complete without this file. Helpers that do not
   need libraries run first (opening, cursor, index preview, skills
   constellation, dashboards); the scroll choreography needs GSAP, and Lenis
   smooths the wheel where there is a mouse. Reduced motion skips the opening
   and all choreography.
   ========================================================================== */

(function () {
  var root = document.documentElement;
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  /* ---- opening: the figure draws, notes are written, then the sheet lifts -- */
  // The head of the page has already decided whether the sheet plays and shown
  // it with the first paint. Here the counter runs and the sheet lifts: once
  // the drawing is finished and the first screen is in, and after 2.2 seconds
  // at the latest. Pictures further down load as you get near them.
  var opening = root.classList.contains("is-opening") && !root.classList.contains("is-ready");
  if (!reduced) root.classList.add("js-motion");
  if (opening) {
    var DRAWN = 1040, LATEST = 2200;                     // ms after the first paint
    var loaderCount = document.querySelector("[data-count]");
    var hero = Array.prototype.slice.call(document.querySelectorAll(".deck img"));
    var fontsDone = !(document.fonts && document.fonts.load);
    if (!fontsDone) {
      Promise.all(['800 20px "Bricolage Grotesque"', '400 12px "Geist Mono"'].map(function (f) { return document.fonts.load(f); }))
        .then(function () { fontsDone = true; }, function () { fontsDone = true; });
    }
    var mark0 = performance.getEntriesByName("opening")[0];
    var begun = mark0 ? mark0.startTime : performance.now();
    var tick = function () {
      var age = performance.now() - begun;
      // A broken picture still counts as settled.
      var loaded = hero.filter(function (im) { return im.complete; }).length + (fontsDone ? 1 : 0);
      var share = Math.min(loaded / (hero.length + 1), age / DRAWN);
      if (age > LATEST) share = 1;
      if (loaderCount) loaderCount.textContent = String(Math.round(Math.min(1, share) * 100));
      if (share < 1) { setTimeout(tick, 16); return; }     // a timer, not frames, so background tabs open too
      setTimeout(function () {
        if (root.classList.contains("is-ready")) return;
        root.classList.add("is-ready");
        document.dispatchEvent(new CustomEvent("site:ready"));
      }, 90);
    };
    tick();
  }

  var mouse = { x: -9999, y: -9999 };
  window.addEventListener("pointermove", function (e) { mouse.x = e.clientX; mouse.y = e.clientY; }, { passive: true });
  // Runs a step every frame for as long as it returns true, and again when the mouse moves.
  function loop(step) {
    var busy = false;
    function run() { if (step()) requestAnimationFrame(run); else busy = false; }
    function wake() { if (!busy) { busy = true; requestAnimationFrame(run); } }
    window.addEventListener("pointermove", wake, { passive: true });
    wake();
  }

  /* ---- notes and instruments in the empty margins ------------------------- */
  // A few ink notes and instruments sit in the blank space near the page's
  // left and right borders, never over content. They slide in from the edge
  // when the page opens, then drift, sway and turn as you scroll. If one would
  // ever touch text, a card or a figure, it fades out until it is clear.
  var layer = document.querySelector(".music");
  if (layer && !reduced) {
    var shapes = ["m-eighth", "m-lute", "m-beamed", "m-violin", "m-clef", "m-trumpet", "m-vinyl", "m-drum", "m-quarter", "m-fork"];
    var count = window.innerWidth < 760 ? 4 : 7;
    var rnd = function (a, b) { return a + Math.random() * (b - a); };
    var bits = [];
    for (var k = 0; k < count; k++) {
      var id = shapes[k % shapes.length];
      var el = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      el.setAttribute("viewBox", "0 0 64 64");
      var use = document.createElementNS("http://www.w3.org/2000/svg", "use");
      use.setAttribute("href", "#" + id);
      el.appendChild(use);
      var big = /lute|violin|trumpet|drum|vinyl/.test(id);
      var size = big ? rnd(70, 96) : rnd(40, 56);
      el.setAttribute("width", size); el.setAttribute("height", size);
      if (k % 3 === 1) el.classList.add("is-coral");
      layer.appendChild(el);
      bits.push({ el: el, size: size, ax: 0, ay: 0, side: 1, speed: rnd(-0.14, 0.14), rot0: rnd(-25, 25), spin: rnd(-0.05, 0.05), phase: rnd(0, 6.28), hidden: true });
    }

    // Everything the notes must stay clear of, in page coordinates.
    var avoidSel = ".site-header, .hero-copy, .deck, .hero-doodle, .manifesto, .stack, .constellation, .contact, " +
      "main h1, main h2, main h3, main p, main li, main a, main button, main figure, main dl, .case, .wall, .index, .cells";
    var textRects = [];   // page-coordinate boxes of everything readable, for the per-frame check
    function placeAll() {
      var W = document.documentElement.clientWidth;
      layer.style.height = "0px";                        // measure the page without the layer
      var docH = document.documentElement.scrollHeight;
      layer.style.height = docH + "px";
      var sy = window.scrollY, H = window.innerHeight;
      var pad = 48;                                      // small margin; the per-frame check hides any crossing
      var rects = Array.prototype.map.call(document.querySelectorAll(avoidSel), function (n) {
        var r = n.getBoundingClientRect();
        return { l: r.left - 24, r: r.right + 24, t: r.top + sy - pad, b: r.bottom + sy + pad };
      });
      measureText();
      var free = function (x, y, half) {
        for (var i = 0; i < rects.length; i++) {
          var q = rects[i];
          if (x + half > q.l && x - half < q.r && y + half > q.t && y - half < q.b) return false;
        }
        return x - half > 4 && x + half < W - 4;
      };
      var top = H * 0.25, bottom = (document.querySelector(".contact") || document.body).getBoundingClientRect().top + sy - 60;
      var used = [];
      bits.forEach(function (b, i) {
        var half = b.size / 2 + 8, best = null;
        // A note that still has a clear spot stays where it is.
        if (!b.hidden && b.ay < bottom && free(b.ax, b.ay, half)) { used.push({ x: b.ax, y: b.ay }); return; }
        // Walk the page in bands, trying spots from the borders inward.
        var band0 = top + (bottom - top) * (i / bits.length), band1 = top + (bottom - top) * ((i + 1) / bits.length);
        var leftFirst = i % 2 === 0;
        for (var tries = 0; tries < 260 && !best; tries++) {
          var inward = Math.min(0.42, 0.04 + tries * 0.0016);   // widen slowly from the edge
          var edgeX = rnd(0.02, inward) * W;
          var x = (leftFirst ? tries % 2 === 0 : tries % 2 === 1) ? edgeX : W - edgeX;
          var y = rnd(band0, band1);
          if (!free(x, y, half)) continue;
          if (used.some(function (u) { return Math.hypot(u.x - x, u.y - y) < 220; })) continue;
          best = { x: x, y: y };
        }
        b.hidden = !best;
        b.off = false;
        b.el.style.display = best ? "" : "none";
        if (best) { b.ax = best.x; b.ay = best.y; b.side = best.x < W / 2 ? -1 : 1; used.push(best); }
      });
      wake();
    }

    // Sticky cards and the fixed header move with the viewport, so their live
    // boxes are read again in every frame that has a note on the screen.
    var liveEls = Array.prototype.slice.call(document.querySelectorAll(".case, .site-header"));
    function boxes() { return liveEls.map(function (n) { return n.getBoundingClientRect(); }); }

    var t0 = null, awake = false, lastY = -1, live;
    function wake() { if (!awake) { awake = true; requestAnimationFrame(frame); } }
    function frame(now) {
      if (root.classList.contains("is-ready") && t0 === null) t0 = now;
      var H = window.innerHeight, W = document.documentElement.clientWidth, sy = window.scrollY, moves = [];
      live = null;
      bits.forEach(function (b, i) {
        if (b.hidden) return;
        // Slide in from the nearest border, one after another.
        var enter = t0 === null ? 0 : Math.min(1, Math.max(0, (now - t0 - 300 - i * 140) / 1400));
        enter = 1 - Math.pow(1 - enter, 3);
        var offX = (1 - enter) * b.side * (W * 0.25 + b.size);
        // Scroll-driven drift: offset measured from when the piece is centred.
        var rel = sy + H / 2 - b.ay;
        var y = b.ay + rel * b.speed;
        if (b.off && (y + b.size < sy || y - b.size > sy + H)) return;      // out of sight, and already put away
        b.off = y + b.size < sy || y - b.size > sy + H;
        var x = b.ax + Math.sin(sy / 420 + b.phase) * 10 + offX;
        var rot = b.rot0 + sy * b.spin + (1 - enter) * b.side * 90;
        // Never over anything readable: fade out while overlapping, including
        // sticky cards and the fixed header, which move with the viewport.
        var half = b.size / 2, hit = b.off;
        for (var j = 0; j < textRects.length && !hit; j++) {
          var q = textRects[j];
          if (x + half > q.l && x - half < q.r && y + half > q.t && y - half < q.b) hit = true;
        }
        for (var k = 0, vy = y - sy, r; k < liveEls.length && !hit; k++) {
          r = (live = live || boxes())[k];
          if (x + half > r.left - 12 && x - half < r.right + 12 && vy + half > r.top - 12 && vy - half < r.bottom + 12) hit = true;
        }
        moves.push([b, hit, "translate(" + (x - half).toFixed(1) + "px," + (y - half).toFixed(1) + "px) rotate(" + rot.toFixed(1) + "deg)"]);
      });
      // All reading is done: now write, and only what changed.
      moves.forEach(function (m) {
        if (m[0].hit !== m[1]) { m[0].hit = m[1]; m[0].el.style.opacity = m[1] ? "0" : ""; }
        m[0].el.style.transform = m[2];
      });
      // Sleep when the page stands still and every note has come in.
      if (sy !== lastY || t0 === null || now - t0 < 1700 + bits.length * 140) { lastY = sy; requestAnimationFrame(frame); }
      else awake = false;
    }

    // Keep the map of readable content fresh: the page can reflow, so measure
    // again on size changes and when a scroll has ended.
    function measureText() {
      var sy = window.scrollY;
      textRects = Array.prototype.map.call(document.querySelectorAll(avoidSel), function (n) {
        var r = n.getBoundingClientRect();
        return { l: r.left - 12, r: r.right + 12, t: r.top + sy - 12, b: r.bottom + sy + 12 };
      });
    }
    var settled;
    window.addEventListener("scroll", function () {
      wake();
      clearTimeout(settled);
      settled = setTimeout(function () { measureText(); lastY = -1; wake(); }, 260);
    }, { passive: true });
    // One measurement for a burst of changes, and none before the page is open.
    // A phone's address bar sliding away changes the height only: nothing moves.
    var soon, lastW = 0;
    function placeSoon() { clearTimeout(soon); soon = setTimeout(function () { if (root.classList.contains("is-ready")) placeAll(); }, 120); }
    if ("ResizeObserver" in window) new ResizeObserver(placeSoon).observe(document.querySelector("main"));
    window.addEventListener("resize", function () { if (window.innerWidth !== lastW) { lastW = window.innerWidth; placeSoon(); } });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(placeSoon);
    window.addEventListener("load", placeSoon);
    document.addEventListener("site:ready", placeSoon);
    placeSoon();
  }

  /* ---- cursor that grows over links --------------------------------------- */
  var cursor = document.querySelector(".cursor");

  if (cursor && fine && !reduced) {
    var label = cursor.querySelector(".cursor-label");
    var cx = -200, cy = -200;
    loop(function () {
      cx += (mouse.x - cx) * 0.2; cy += (mouse.y - cy) * 0.2;
      cursor.style.transform = "translate3d(" + cx + "px," + cy + "px,0)";
      return Math.abs(mouse.x - cx) + Math.abs(mouse.y - cy) > 0.1;
    });
    document.addEventListener("pointerleave", function () { cursor.classList.add("is-hidden"); });
    document.addEventListener("pointerenter", function () { cursor.classList.remove("is-hidden"); });
    document.addEventListener("pointerover", function (e) {
      var t = e.target.closest("a, button");
      if (!t || t.classList.contains("skill")) { cursor.classList.remove("is-big"); return; }
      label.textContent = t.getAttribute("data-cursor") || (t.target === "_blank" ? "Open" : "Go");
      cursor.classList.add("is-big");
    });
  }

  /* ---- work index: a painting follows the cursor over each row ------------ */
  var peek = document.querySelector(".peek");
  if (peek && fine && !reduced) {
    var peekImg = peek.querySelector("img");
    var px = 0, py = 0, peekOn = false;
    var hold = function () { peek.style.transform = "translate3d(" + px + "px," + py + "px,0) rotate(" + ((mouse.x - px) * 0.04).toFixed(2) + "deg)"; };
    var rows = document.querySelectorAll("[data-peek]"), fetched = false;
    rows.forEach(function (a) {
      a.addEventListener("pointerenter", function (e) {
        mouse.x = e.clientX; mouse.y = e.clientY;
        if (Math.abs(mouse.x + 28 - px) > 300) { px = mouse.x + 28; py = mouse.y - 90; }
        hold();
        peekImg.src = a.getAttribute("data-peek"); peek.classList.add("is-on"); peekOn = true;
        if (!fetched) { fetched = true; rows.forEach(function (r) { new Image().src = r.getAttribute("data-peek"); }); }
      });
      a.addEventListener("pointerleave", function () { peek.classList.remove("is-on"); peekOn = false; });
    });
    loop(function () {
      px += (mouse.x + 28 - px) * 0.14; py += (mouse.y - 90 - py) * 0.14;
      if (peekOn) hold();
      return Math.abs(mouse.x + 28 - px) + Math.abs(mouse.y - 90 - py) > 0.1;
    });
  }

  /* ---- dashboard bars grow into view -------------------------------------- */
  var dashes = document.querySelectorAll("[data-dash]");
  if ("IntersectionObserver" in window && !reduced) {
    var dio = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("is-on"); dio.unobserve(e.target); } });
    }, { rootMargin: "0px 0px -20% 0px" });
    dashes.forEach(function (d) { dio.observe(d); });
  } else {
    dashes.forEach(function (d) { d.classList.add("is-on"); });
  }

  /* ---- phones: project text opens on request ------------------------------ */
  // The stylesheet shortens the paragraph on small screens only. The button is
  // hidden everywhere else.
  document.querySelectorAll("[data-more]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var open = btn.parentNode.classList.toggle("is-open");
      btn.setAttribute("aria-expanded", open ? "true" : "false");
      btn.firstChild.nodeValue = open ? "Show less" : "Read more";
      if (!open) btn.scrollIntoView({ block: "nearest" });
      if (window.ScrollTrigger) window.ScrollTrigger.refresh();
    });
  });

  /* ---- skills constellation ----------------------------------------------- */
  // Lines join skills that were used in the same project. Hover or focus a
  // skill to see where it was used; the rest of the sky dims.
  var sky = document.querySelector("[data-constellation]");
  if (sky) {
    var names = {
      cover: "Cover Song Retrieval", coil: "Coil",
      llm: "Modern Mini LLM", nn: "Neural Network from Scratch", audio: "Audio Explorer", align: "AgentAlign"
    };
    var svg = sky.querySelector(".links");
    var items = Array.prototype.slice.call(sky.querySelectorAll(".skill")).map(function (btn) {
      var p = (btn.getAttribute("data-projects") || "").split(/\s+/).filter(Boolean);
      return { btn: btn, li: btn.parentNode, projects: p, w: p.length };
    });
    var nameEl = sky.querySelector("[data-skill-name]");
    var usedEl = sky.querySelector("[data-skill-used]");

    // For each project, chain its skills left to right so the lines stay sparse.
    var edges = [];
    Object.keys(names).forEach(function (key) {
      var members = items.filter(function (it) { return it.projects.indexOf(key) !== -1; });
      members.sort(function (a, b) { return parseFloat(a.li.style.getPropertyValue("--x")) - parseFloat(b.li.style.getPropertyValue("--x")); });
      for (var i = 1; i < members.length; i++) edges.push({ a: members[i - 1], b: members[i], project: key });
    });
    var lines = edges.map(function () {
      var l = document.createElementNS("http://www.w3.org/2000/svg", "line");
      svg.appendChild(l);
      return l;
    });

    var wide = window.matchMedia("(min-width: 761px)");
    function drawLines() {
      if (!wide.matches) return;                         // phones list the skills without lines
      var box = sky.getBoundingClientRect();
      items.forEach(function (it) {
        var r = it.btn.getBoundingClientRect();
        it.x = r.left + r.width / 2 - box.left;
        it.y = r.top + r.height / 2 - box.top;
      });
      edges.forEach(function (e, i) {
        lines[i].setAttribute("x1", e.a.x); lines[i].setAttribute("y1", e.a.y);
        lines[i].setAttribute("x2", e.b.x); lines[i].setAttribute("y2", e.b.y);
      });
    }

    function describe(it) {
      if (!it.projects.length) return "In my toolkit, not in the projects shown here.";
      if (it.projects.length === 6) return "Used in every project here.";
      return "Used in " + it.projects.map(function (k) { return names[k]; }).join(", ") + ".";
    }
    function activate(it) {
      sky.classList.add("is-active");
      svg.classList.add("is-active");
      items.forEach(function (o) {
        var shared = o !== it && o.projects.some(function (k) { return it.projects.indexOf(k) !== -1; });
        o.btn.classList.toggle("is-on", o === it);
        o.btn.classList.toggle("is-rel", shared);
      });
      edges.forEach(function (e, i) {
        lines[i].classList.toggle("is-rel", it.projects.indexOf(e.project) !== -1);
      });
      nameEl.textContent = it.btn.textContent;
      usedEl.textContent = describe(it);
    }
    function reset() {
      sky.classList.remove("is-active");
      svg.classList.remove("is-active");
      items.forEach(function (o) { o.btn.classList.remove("is-on", "is-rel"); });
      lines.forEach(function (l) { l.classList.remove("is-rel"); });
    }
    items.forEach(function (it) {
      it.btn.addEventListener("pointerenter", function () { activate(it); });
      it.btn.addEventListener("focus", function () { activate(it); });
      it.btn.addEventListener("click", function () { activate(it); });
    });
    // Touch fires pointerleave right after a tap; only a mouse leaving clears it.
    sky.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") reset(); });
    sky.addEventListener("focusout", function (e) { if (!sky.contains(e.relatedTarget)) reset(); });

    // Gentle depth: heavier skills drift less than light ones as the cursor moves.
    if (fine && !reduced) {
      var tx = 0, ty = 0, sx = 0, sy = 0;
      sky.addEventListener("pointermove", function (e) {
        var r = sky.getBoundingClientRect();
        tx = (e.clientX - r.left) / r.width - 0.5;
        ty = (e.clientY - r.top) / r.height - 0.5;
      });
      sky.addEventListener("pointerleave", function () { tx = 0; ty = 0; });
      loop(function () {
        var still = Math.abs(tx - sx) + Math.abs(ty - sy) < 0.0005;
        sx += (tx - sx) * 0.06; sy += (ty - sy) * 0.06;
        if (wide.matches && !still) {
          items.forEach(function (it) {
            var depth = 26 - it.w * 3.5;
            it.li.style.transform = "translate(-50%, -50%) translate(" + (-sx * depth).toFixed(2) + "px," + (-sy * depth).toFixed(2) + "px)";
          });
          drawLines();
        }
        return !still;
      });
    }

    drawLines();
    window.addEventListener("resize", drawLines);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(drawLines);
    if ("IntersectionObserver" in window) new IntersectionObserver(function (e) { if (e[0].isIntersecting) drawLines(); }, { rootMargin: "50%" }).observe(sky);
  }

  /* ---- contact: copy the address, and show the time in Bengaluru ------- */
  document.querySelectorAll("[data-copy]").forEach(function (btn) {
    var label = btn.querySelector("[data-copy-label]");
    btn.addEventListener("click", function () {
      var text = btn.getAttribute("data-copy");
      var done = function () {
        label.textContent = "Copied";
        btn.classList.add("is-done");
        setTimeout(function () { label.textContent = "Copy address"; btn.classList.remove("is-done"); }, 1800);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { window.location.href = "mailto:" + text; });
      else window.location.href = "mailto:" + text;
    });
  });
  var clock = document.querySelector("[data-clock]");
  if (clock) {
    var fmt = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
    var tickClock = function () { clock.textContent = fmt.format(new Date()) + " IST"; };
    tickClock();
    setInterval(tickClock, 30000);
  }

  /* ---- "Ping me.." types itself when the closing band comes into view ---- */
  var ping = document.querySelector("[data-type]");
  if (ping && !reduced && "IntersectionObserver" in window) {
    var full = ping.getAttribute("data-type");
    ping.setAttribute("aria-hidden", "true");
    ping.textContent = "";
    var pio = new IntersectionObserver(function (entries) {
      if (!entries[0].isIntersecting) return;
      pio.disconnect();
      var n = 0;
      (function typeNext() {
        ping.textContent = full.slice(0, ++n);
        if (n < full.length) setTimeout(typeNext, n === 4 ? 260 : 110 + Math.random() * 70);
      })();
    }, { threshold: 0.6 });
    pio.observe(ping);
  }

  /* ---- contact staff: optional sound -------------------------------------- */
  // Off by default. When switched on, hovering or focusing a note plays its
  // pitch as a soft, short sine tone.
  var soundBtn = document.querySelector("[data-sound]");
  var audio = null, soundOn = false;
  function playNote(li) {
    if (!soundOn) return;
    var f = parseFloat(li.getAttribute("data-freq"));
    if (!f) return;
    if (!audio) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audio = new AC();
    }
    var t = audio.currentTime, osc = audio.createOscillator(), gain = audio.createGain();
    osc.type = "sine";
    osc.frequency.value = f;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.08, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + 0.95);
    li.classList.add("is-playing");
    setTimeout(function () { li.classList.remove("is-playing"); }, 450);
  }
  if (soundBtn) {
    soundBtn.addEventListener("click", function () {
      soundOn = !soundOn;
      soundBtn.setAttribute("aria-pressed", soundOn ? "true" : "false");
      soundBtn.textContent = soundOn ? "[ sound: on ]" : "[ sound: off ]";
      if (soundOn && audio && audio.state === "suspended") audio.resume();
    });
  }
  document.querySelectorAll(".notes .note").forEach(function (li) {
    var hit = li.querySelector(".note-hit");
    hit.addEventListener("pointerenter", function () { playNote(li); });
    hit.addEventListener("focus", function () { playNote(li); });
  });

  /* ---- everything below needs GSAP ---------------------------------------- */
  var gsap = window.gsap, ST = window.ScrollTrigger, manifesto = document.querySelector(".manifesto");
  if (reduced || !gsap || !ST) {
    if (manifesto) manifesto.classList.add("is-plain");
    return;
  }
  gsap.registerPlugin(ST);
  // To measure, a refresh jumps to the top of the page and back in one go. Where
  // the page scrolls smoothly (phones) that jump came too late, and every
  // position was read wrong. So the jump is made a sudden one first.
  ST.addEventListener("refreshInit", function () {
    root.style.scrollBehavior = "auto";
    root.offsetHeight;                                   // takes effect now, not with the next frame
  });

  /* ---- a link into the page, such as #work from a case study --------------- */
  // To measure, a refresh takes the page to the top and back. While the page is
  // loading it can remember the wrong place, and the browser then drops its own
  // jump. So until the page has settled the right place is kept here: the
  // link's target, or wherever the visitor has scrolled to by then. On phones
  // the deck looks after links to its own cards.
  var goal = location.hash && document.getElementById(location.hash.slice(1));
  var visit = performance.getEntriesByType("navigation")[0];
  if (goal && goal.offsetHeight && visit && visit.type === "navigate") {
    var place = 0, toGoal = true, edge = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
    var before = function () {
      place = window.scrollY;
      toGoal = place < 2 || Math.abs(goal.getBoundingClientRect().top - edge) < 100;
    };
    var after = function () {
      if (goal.closest(".is-swipe")) return;
      if (toGoal) {
        window.scrollTo({ top: 0, behavior: "instant" });
        // Its place in the layout: on the screen it may still be rising into view.
        place = -edge;
        for (var el = goal; el; el = el.offsetParent) place += el.offsetTop;
      }
      window.scrollTo({ top: place, behavior: "instant" });
    };
    var settle = function () {
      setTimeout(function () {
        ST.removeEventListener("refreshInit", before);
        ST.removeEventListener("refresh", after);
      }, 1000);
    };
    ST.addEventListener("refreshInit", before);
    ST.addEventListener("refresh", after);
    if (document.readyState === "complete") settle(); else window.addEventListener("load", settle);
  }

  setTimeout(choreograph, 0);                            // its own turn, so a tap is never kept waiting

  function choreograph() {

  // For the mouse wheel only. Lenis also listens to every touch, and a phone
  // would have to ask it before each scroll.
  if (window.Lenis && fine) {
    var lenis = new window.Lenis({ lerp: 0.12, smoothWheel: true });
    lenis.on("scroll", ST.update);
    gsap.ticker.add(function (t) { lenis.raf(t * 1000); });
    gsap.ticker.lagSmoothing(0);
    document.querySelectorAll('a[href^="#"]').forEach(function (a) {
      a.addEventListener("click", function (ev) {
        var id = a.getAttribute("href");
        var target = id.length > 1 && document.querySelector(id);
        if (!target) return;
        ev.preventDefault();
        lenis.scrollTo(target, { offset: -70, duration: 1.1 });
      });
    });
  }

  /* ---- hero entrance, as the opening lifts --------------------------------- */
  // Only then: on every other visit the hero is simply there from the start.
  if (opening && !root.classList.contains("is-ready")) {
    var mark = document.querySelector(".claim mark");
    if (mark) mark.style.setProperty("--mark", "0%");
    gsap.set(".name .line > span", { yPercent: 110 });
    gsap.set(".hero .bracket, .hero-intro, .hero-actions, .hero-doodle", { y: 20, opacity: 0 });
    // The cards' fan lives in CSS on .card, so the entrance moves the link
    // inside each card. Tweening .card itself would overwrite the fan and the
    // cards would jump into place when the tween ends.
    gsap.set(".deck .card > a", { y: 120, opacity: 0 });
    document.addEventListener("site:ready", function () {
      var tl = gsap.timeline({ defaults: { ease: "expo.out" } });
      tl.to(".name .line > span", { yPercent: 0, duration: 1.1, stagger: 0.08 })
        .to(".hero .bracket, .hero-intro, .hero-actions, .hero-doodle", { y: 0, opacity: 1, duration: 0.9, stagger: 0.05 }, 0.1)
        .to(".deck .card > a", { y: 0, opacity: 1, duration: 1.1, stagger: 0.07, clearProps: "transform,opacity" }, 0.05)
        .add(function () { if (mark) mark.style.setProperty("--mark", "100%"); }, 0.45);
    }, { once: true });
  }

  /* ---- manifesto: a first draft is crossed out, the words left fly together */
  // Wide screens hold still and cross the words out as you scroll. A phone plays
  // it once, when the paragraph arrives, so that it costs no extra scrolling.
  // Both texts live in the page. If they no longer match, or nothing is
  // underlined, they stay as they are.
  if (manifesto) gsap.matchMedia().add({ phone: "(max-width: 760px)", wide: "(min-width: 760.02px)" }, function (mq) {
    var cut = manifesto.querySelector(".cut"), asWritten = cut.innerHTML;
    var draft = cut.querySelector(".draft"), last = cut.querySelector(".final"), state = cut.querySelector(".cut-state");
    var clamp = gsap.utils.clamp(0, 1), part = function (v, a, b) { return clamp((v - a) / (b - a)); };
    var ease = function (t) { return t * t * (3 - 2 * t); };
    var add = function (tag, cls, text) { var n = document.createElement(tag); n.className = cls; n.textContent = text || ""; return n; };
    // Every word gets a span; outside the crossed-out parts a full stop gets its own.
    function split(p) {
      var texts = [], walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT), out = [];
      while (walk.nextNode()) texts.push(walk.currentNode);
      texts.forEach(function (t) {
        var struck = t.parentNode.tagName === "DEL", bits = document.createDocumentFragment();
        t.data.split(struck ? /(\s+)/ : /(\s+|\.)/).forEach(function (w) {
          if (!w.trim()) { if (w) bits.appendChild(document.createTextNode(" ")); return; }
          var s = add("span", "", w);
          s.struck = struck; s.under = t.parentNode.tagName === "U"; s.note = "";
          if (struck && t.parentNode.dataset.note) { s.note = t.parentNode.dataset.note; t.parentNode.dataset.note = ""; }
          bits.appendChild(s); out.push(s);
        });
        t.parentNode.replaceChild(bits, t);
      });
      return out;
    }
    var fly = last.cloneNode(true);
    fly.classList.add("fly");
    fly.setAttribute("aria-hidden", "true");
    var all = split(draft), end = split(fly), said = function (s) { return s.textContent; };
    var kept = all.filter(function (s) { return !s.struck; }), struck = all.filter(function (s) { return s.struck; });
    if (kept.map(said).join(" ") !== end.map(said).join(" ") || !end.some(function (s) { return s.under; })) { cut.innerHTML = asWritten; manifesto.classList.add("is-plain"); return; }

    var pen = document.createElementNS("http://www.w3.org/2000/svg", "svg"), notes = add("div", "pen-notes");
    pen.setAttribute("class", "pen");
    pen.setAttribute("aria-hidden", "true");
    notes.setAttribute("aria-hidden", "true");
    struck.forEach(function (s) { if (s.note) s.note = notes.appendChild(add("span", "", s.note)); });
    var verdict = notes.appendChild(add("span", "verdict", "keep."));
    cut.append(fly, pen, notes);
    manifesto.classList.add("is-live");

    var strokes = [], under, from = [], to = [], leave = [], across = [], size = 1, at = { p: 0 };
    var wobble = function (i) { var x = Math.sin(i * 91.7) * 4375.5; return x - Math.floor(x) - 0.5; };   // a steady hand, but a hand
    function stroke(width, d) {
      var path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("pathLength", 1); path.setAttribute("stroke-width", width); path.setAttribute("d", d);
      return pen.appendChild(path);
    }
    function measure() {
      var box = cut.getBoundingClientRect(), f = parseFloat(getComputedStyle(draft).fontSize), big = parseFloat(getComputedStyle(fly).fontSize);
      var where = function (s) { var r = s.getBoundingClientRect(); return { x: r.left - box.left, y: r.top - box.top, w: r.width, h: r.height }; };
      end.forEach(function (s) { s.style.transform = "none"; });
      from = kept.map(where); to = end.map(where); size = f / big;
      from.forEach(function (r, i) { r.y += (r.h - to[i].h * size) / 2; });      // line heights differ: match the letters, not the boxes
      pen.textContent = "";
      strokes = struck.map(function (s, i) {
        var r = where(s), next = struck[i + 1], n = next && where(next), a = f * 0.1, y = r.y + r.h * 0.56;
        var joined = n && all.indexOf(next) === all.indexOf(s) + 1 && Math.abs(n.y - r.y) < 4;
        return stroke(Math.max(3, f * 0.085), "M" + (r.x - a) + " " + (y + wobble(i) * a) +
          " C" + (r.x + r.w * 0.3) + " " + (y + wobble(i + 9) * a * 2) + " " + (r.x + r.w * 0.7) + " " + (y + wobble(i + 21) * a * 2) +
          " " + (r.x + r.w + (joined ? f * 0.24 : a)) + " " + (y + wobble(i + 1) * a));
      });
      struck.forEach(function (s, i) {
        if (!s.note) return;
        var r = where(s);
        s.note.style.left = Math.min(r.x + f * 0.2, box.width - s.note.offsetWidth - 12) + "px";
        s.note.style.top = r.y - f * 0.34 + "px";
        s.note.style.transform = "rotate(" + (i % 2 ? 2 : -3) + "deg)";
      });
      // The line goes under the underlined words, or under their last line.
      var u = to.filter(function (r, i) { return end[i].under; }), e = u[u.length - 1];
      var x0 = u.filter(function (r) { return Math.abs(r.y - e.y) < 5; })[0].x, x1 = e.x + e.w, y = e.y + e.h * 0.98, long = x1 - x0;
      under = stroke(Math.max(4, big * 0.055), "M" + x0 + " " + y + " C" + (x0 + long * 0.3) + " " + (y - big * 0.05) + " " + (x0 + long * 0.6) + " " + (y + big * 0.07) + " " + x1 + " " + (y - big * 0.02));
      verdict.style.left = x1 - verdict.offsetWidth + "px";
      verdict.style.top = y + big * 0.16 + "px";
      // Who leaves when: line by line. A word on its way right would run into the
      // next one, so then the last word of the line goes first; and two that part
      // in opposite directions keep a wider gap.
      var t = 0, i = 0;
      across = to.map(function (r, k) { return r.x > from[k].x - 1; });
      while (i < kept.length) {
        var line = [];
        for (var y0 = from[i].y; i < kept.length && Math.abs(from[i].y - y0) < f * 0.5; i++) line.push(i);
        if (line.slice(0, -1).some(function (k) { return across[k]; })) line.reverse();
        line.forEach(function (k, n) { if (n) t += across[k] === across[line[n - 1]] ? 0.04 : 0.22; leave[k] = t; });
        t += 0.16;
      }
      leave = leave.map(function (v) { return v * 0.66 / (t - 0.16); });
    }
    function draw() {
      var p = at.p, crossed = part(p, 0.05, 0.55) * struck.length, go = part(p, 0.61, 0.9), gone = 1 - part(p, 0.6, 0.7), up = p > 0.6;
      struck.forEach(function (s, i) {
        var t = clamp(crossed - i);
        strokes[i].style.strokeDashoffset = 1 - t;
        strokes[i].style.opacity = t ? gone : 0;
        s.style.opacity = (1 - 0.8 * t) * gone;
        if (s.note) s.note.classList.toggle("on", crossed > i + 0.6 && !up);
      });
      kept.forEach(function (s) { s.style.visibility = up ? "hidden" : ""; });
      end.forEach(function (s, i) {
        // To the right: across, then up. To the left: up, then across, and only then does it grow.
        var q = clamp((go - leave[i]) / 0.34), one = 1 - ease(clamp(q * 1.5)), two = 1 - ease(clamp(q * 1.5 - 0.5));
        var x = across[i] ? one : two, y = across[i] ? two : one, small = across[i] ? 1 - ease(q) : two;
        s.style.visibility = up ? "" : "hidden";
        s.style.transform = q > 0.999 ? "none" : "translate(" + ((from[i].x - to[i].x) * x).toFixed(2) + "px," + ((from[i].y - to[i].y) * y).toFixed(2) + "px) scale(" + (1 - (1 - size) * small).toFixed(4) + ")";
      });
      under.style.strokeDashoffset = 1 - ease(part(p, 0.91, 0.97));
      under.style.opacity = p > 0.911 ? 1 : 0;
      verdict.classList.toggle("on", p > 0.965);
      if (state) state.textContent = p > 0.75 ? "final draft" : "first draft";
    }
    function fit() { measure(); draw(); }
    fit();
    ST.addEventListener("refresh", fit);
    gsap.to(at, mq.conditions.phone
      ? { p: 1, delay: 0.4, duration: 6, ease: "none", onUpdate: draw, scrollTrigger: { trigger: draft, start: "top 62%", once: true } }
      : { p: 1, ease: "none", onUpdate: draw, scrollTrigger: { trigger: manifesto, start: "top top", end: "bottom bottom", scrub: 0.3 } });
    return function () { ST.removeEventListener("refresh", fit); manifesto.classList.remove("is-live"); cut.innerHTML = asWritten; };
  });

  /* ---- index rows, cells and headings slide in ---------------------------- */
  gsap.utils.toArray(".index li, .cells .cell").forEach(function (el) {
    gsap.from(el, { y: 40, opacity: 0, duration: 1, ease: "expo.out", scrollTrigger: { trigger: el, start: "top 88%" } });
  });
  gsap.utils.toArray(".work-head h2, .skills-head h2, .about h2").forEach(function (h) {
    gsap.from(h, { y: 60, opacity: 0, duration: 1.3, ease: "expo.out", scrollTrigger: { trigger: h, start: "top 85%" } });
  });

  // While the scroll scales a card, the card gets a layer of its own, so the
  // browser moves a finished picture instead of drawing it anew at every step.
  function lift(el, what) { return function (self) { el.style.willChange = self.isActive ? what : "auto"; }; }

  /* ---- stacked cases: each card recedes as the next one arrives ----------- */
  var mm = gsap.matchMedia();
  mm.add("(min-width: 1240px) and (min-height: 860px)", function () {
    var cases = gsap.utils.toArray(".case");
    cases.forEach(function (c, i) {
      var next = cases[i + 1];
      if (!next) return;
      // Explicit start values: tweening a filter from "none" starts at 0.
      gsap.fromTo(c, { scale: 1, filter: "brightness(1)" }, {
        scale: 0.93, filter: "brightness(0.82)", ease: "none",
        scrollTrigger: { trigger: next, start: "top bottom", end: "top 20%", scrub: true, onToggle: lift(c, "transform, filter") }
      });
    });
  });

  /* ---- touch and narrow screens: the deck fans out as you scroll ---------- */
  mm.add("(max-width: 1100px), (hover: none)", function () {
    var deck = document.querySelector(".deck");
    if (deck) {
      gsap.fromTo(deck, { "--spread": 0 }, {
        "--spread": 1, ease: "power1.inOut",
        scrollTrigger: {
          start: 0,
          // Fully fanned once the deck's centre reaches the middle of the screen.
          end: function () {
            var r = deck.getBoundingClientRect();
            return Math.max(220, window.scrollY + r.top + r.height / 2 - window.innerHeight * 0.5);
          },
          scrub: 0.6, invalidateOnRefresh: true
        }
      });
    }
  });

  /* ---- below the desktop stack: cases rise into place, paintings drift ---- */
  // On phones the cards are one deck (swipe.js), so it rises as a whole.
  var phones = "(max-width: 760px)", rise = function (el, end) {
    var layer = lift(el, "transform, opacity");
    gsap.fromTo(el, { y: 70, scale: 0.94, opacity: 0.5 }, {
      y: 0, scale: 1, opacity: 1, ease: "none",
      scrollTrigger: {
        trigger: el, start: "top bottom", end: end, scrub: 0.5,
        onToggle: function (self) { if (self.isActive) layer(self); },
        onScrubComplete: layer                             // it still catches up for half a second
      }
    });
  };
  mm.add(phones, function () { rise(document.querySelector(".stack"), "top 84%"); });
  mm.add("(min-width: 761px) and (max-width: 1239.98px), (min-width: 761px) and (max-height: 859.98px)", function () {
    gsap.utils.toArray(".case").forEach(function (c) { rise(c, "top 55%"); });
    gsap.utils.toArray(".wall .plate").forEach(function (f, i) {
      gsap.fromTo(f, { yPercent: i % 2 ? 14 : 8 }, {
        yPercent: i % 2 ? -8 : -4, ease: "none",
        scrollTrigger: { trigger: f, start: "top bottom", end: "bottom top", scrub: true }
      });
    });
  });

  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { ST.refresh(); });
  }
})();

/* The first screen has priority. When everything it needs is in and the
   browser has a moment, the pictures further down follow, so that nothing
   pops in while scrolling. A visitor who saves data gets them on the way. */
window.addEventListener("load", function () {
  if (navigator.connection && navigator.connection.saveData) return;
  var idle = window.requestIdleCallback || function (f) { setTimeout(f, 300); };
  setTimeout(function () {
    idle(function () {
      document.querySelectorAll('img[loading="lazy"]').forEach(function (im) { im.loading = "eager"; });
    });
  }, 700);
});
