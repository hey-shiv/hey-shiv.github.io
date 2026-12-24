/* ==========================================================================
   swipe.js — on phones the four flagship cards are one deck.
   --------------------------------------------------------------------------
   One card at a time, moved sideways with a thumb, the arrows or the dots.
   The card you leave turns into a grid of square pixels in its own colours,
   and they fade out one after another while the next card glides in.

   Only up to 760px. Wider than that, or without this script, the cards follow
   each other down the page. Reduced motion gets a plain, quick cross-fade.
   ========================================================================== */

(function () {
  var stack = document.querySelector(".stack");
  var cards = stack ? Array.prototype.slice.call(stack.querySelectorAll(".case")) : [];
  if (cards.length < 2 || !window.PointerEvent) return;

  var phone = window.matchMedia("(max-width: 760px)");
  var calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var GAP = 10;       // px between two cards, and how much of the next one shows
  var PIXEL = 14;     // px, about: a whole number of squares fits the card
  var BAND = 0.9;     // the stretch of card in which squares go out, in card widths
  var EACH = 0.6;     // the part of that stretch one square needs
  var FLAT = 0.3;     // the part of its time in which it loses its detail; then it fades
  var RUSH = 3.5;     // the fastest the squares go out, in cards per second
  var PACE = 2.5;     // stiffness of the glide: lower is slower

  /* ---- state --------------------------------------------------------------- */
  var on = false;
  var at = 0;         // the card at rest, or the one being left
  var to = -1;        // the card coming in; -1 when nothing moves
  var side = 1;       // it comes from the right (1) or from the left (-1)
  var p = 0, v = 0;   // how far it has come, 0 to 1, and its speed per second
  var q = 0;          // how much of the old card has gone out, 0 to 1
  var goal = 0;       // where it is heading once the finger is off
  var pace = PACE;
  var ease = 0;       // seconds a tapped move takes to get going
  var since = 0;      // seconds since it was let go
  var held = false;
  var pull = 0, tug = 0;   // px past the first or last card, and their speed
  var slip = 0;       // px left of a glide that a new move cut short
  var tuck = 0;       // how far the waiting card is out of sight, 0 to 1
  var hint = 0;       // seconds into the hint that there is more to swipe
  var W = 0, H = 0, step = 0, edge = 0, was = 0;
  var running = false, last = 0;

  /* ---- the bar under the deck ---------------------------------------------- */
  var NS = "http://www.w3.org/2000/svg";
  function icon(d) {
    var s = document.createElementNS(NS, "svg"), t = document.createElementNS(NS, "path");
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("aria-hidden", "true");
    t.setAttribute("d", d);
    s.appendChild(t);
    return s;
  }
  function button(cls, label, inside, run) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    b.setAttribute("aria-label", label);
    b.appendChild(inside);
    b.addEventListener("click", run);
    return b;
  }
  var names = cards.map(function (c) { return c.querySelector(".case-title").textContent.trim(); });
  var bar = document.createElement("div");
  bar.className = "swipe-bar";
  bar.setAttribute("role", "group");
  bar.setAttribute("aria-label", "Choose a project");
  var prev = button("swipe-go", "Previous project", icon("M19.5 12h-15M11 5.5 4.5 12l6.5 6.5"), function () { turn(-1); });
  var next = button("swipe-go", "Next project", icon("M4.5 12h15M13 5.5l6.5 6.5-6.5 6.5"), function () { turn(1); });
  var dots = names.map(function (n, i) {
    return button("swipe-dot", n + ", " + (i + 1) + " of " + names.length, document.createElement("i"), function () { show(i); });
  });
  bar.appendChild(prev);
  dots.forEach(function (d) { bar.appendChild(d); });
  bar.appendChild(next);
  var says = document.createElement("p");
  says.className = "sr-only";
  says.setAttribute("aria-live", "polite");

  /* ---- layout -------------------------------------------------------------- */
  // Every card gets the height of the tallest. A shorter one uses the room for
  // more lines of its text, so nothing jumps when you change cards.
  function measure() {
    var body = cards.map(function (c) { return c.querySelector(".case-body"); });
    var text = body.map(function (b) { return b.querySelector("p:not([class])"); });
    var open = body.map(function (b) { return b.classList.contains("is-open"); });
    stack.style.setProperty("--tall", "0px");
    cards.forEach(function (c, i) {
      body[i].classList.remove("is-open", "is-whole");
      c.style.setProperty("--lines", 2);
      c.style.setProperty("--spare", "0px");
    });
    var high = cards.map(function (c) { return c.offsetHeight; });
    var row = text.map(function (t) { return parseFloat(getComputedStyle(t).lineHeight); });
    var need = text.map(function (t, i) { return Math.round(t.scrollHeight / row[i]); });
    H = Math.max.apply(null, high);
    W = stack.offsetWidth;
    step = W + GAP;
    edge = stack.offsetLeft;
    cards.forEach(function (c, i) {
      var lines = Math.min(need[i], 2 + Math.floor((H - high[i]) / row[i]));
      c.style.setProperty("--lines", lines);
      c.style.setProperty("--spare", (H - high[i] - (lines - 2) * row[i]).toFixed(1) + "px");
      body[i].classList.toggle("is-whole", lines >= need[i]);
      body[i].classList.toggle("is-open", open[i]);
    });
    stack.style.setProperty("--tall", H + "px");
    portraits = [];
  }

  // Which card is here, which one waits at the edge, and what the bar says.
  function rest() {
    cards.forEach(function (c, i) {
      c.classList.toggle("is-here", i === at);
      c.classList.toggle("is-near", i === at + 1);
      c.classList.remove("is-in", "is-out", "is-after");
      c.classList.toggle("is-lit", i === at);
      c.style.transform = c.style.opacity = "";
      if (i !== at) close(c);
    });
    stack.classList.remove("is-moving");
    stack.style.height = "";
    mark(at);
    ready();
  }
  // Reading a card's colours takes a moment, so do it before it is needed.
  var idle = window.requestIdleCallback || function (f) { return setTimeout(f, 250); };
  function ready() {
    if (calm || document.readyState !== "complete") return;
    cards.forEach(function (c, i) {
      if (portraits[i]) return;
      Promise.all(Array.prototype.map.call(c.querySelectorAll("img"), copy)).then(function () {
        idle(function () { if (on && to < 0) portrait(i); });
      });
    });
  }
  function mark(i) {
    cards.forEach(function (c, k) {
      c.inert = k !== i;
      if (k === i) c.removeAttribute("aria-hidden"); else c.setAttribute("aria-hidden", "true");
    });
    dots.forEach(function (d, k) { if (k === i) d.setAttribute("aria-current", "true"); else d.removeAttribute("aria-current"); });
    prev.setAttribute("aria-disabled", i === 0 ? "true" : "false");
    next.setAttribute("aria-disabled", i === cards.length - 1 ? "true" : "false");
  }
  function say(i) { says.textContent = names[i] + ", project " + (i + 1) + " of " + cards.length; }
  // A card that is put away shows its short text again next time.
  function close(card) {
    var b = card.querySelector(".is-open > [data-more]");
    if (!b) return;
    b.parentNode.classList.remove("is-open");
    b.setAttribute("aria-expanded", "false");
    b.firstChild.nodeValue = "Read more";
  }

  /* ---- moving -------------------------------------------------------------- */
  function begin(i) {
    if (to < 0) was = stack.offsetHeight;
    else if (to !== i) cards[to].classList.remove("is-in", "is-lit");
    q = 0;
    to = i;
    side = i > at ? 1 : -1;
    stack.classList.add("is-moving");
    cards[at].classList.add("is-out");
    cards[i].classList.add("is-in");
    cards[i].style.setProperty("--from", side);
    shift(cards[i], side * step);      // off to its side until the first frame places it
    // The card that waits at the edge: the one after next, or the one waiting now.
    cards.forEach(function (c, k) {
      c.classList.toggle("is-after", side > 0 ? k === i + 1 : k === at + 1);
      if (side > 0 && k !== i) c.classList.remove("is-near");
    });
    if (!calm) slice();
  }

  // The finger is off, or a button was tapped: finish the move, or undo it.
  function release(done, speed) {
    held = false;
    hint = 0;
    goal = done ? 1 : 0;
    since = 0;
    pace = done && !calm ? PACE : 9;
    // A hard flick may hurry the glide, but never past its end.
    v = Math.max(-3, Math.min(speed, pace * (1 - p) * 0.5));
    if (done) {
      mark(to);
      cards[to].classList.add("is-lit");
      say(to);
      // The card you leave was open, and longer: do not lose the new one above the screen.
      if (stack.getBoundingClientRect().top + cards[to].offsetHeight < window.innerHeight * 0.5) goTo(true);
    }
    wake();
  }
  function land() {
    if (goal) {
      at = to;
      if (side < 0) tuck = 1;      // the card you left waits at the edge again: let it slide in
    }
    to = -1;
    p = v = q = 0;
    rest();
    if (Math.abs(stack.offsetHeight - was) > 1 && window.ScrollTrigger) window.ScrollTrigger.refresh();
  }

  function show(i) {
    touched = true;
    if (!on || i < 0 || i >= cards.length || i === (to >= 0 && goal ? to : at)) return;
    if (calm) { jump(i); return; }
    settle();
    begin(i);
    p = 0;
    ease = 0.35;
    release(true, 0);
  }
  function turn(d) {
    var i = (to >= 0 && goal ? to : at) + d;
    if (i < 0 || i >= cards.length) { tug = -d * 300; wake(); return; }    // nothing there: a small shrug
    show(i);
  }
  // End a move early, so that a new one can start. The card keeps its place on
  // the screen and catches up on the way.
  function settle() {
    hint = 0;
    if (to < 0) return;
    var x = goal ? side * step * (1 - p) + slip : 0;
    land();
    slip = x;
  }

  /* ---- the finger ---------------------------------------------------------- */
  var down = null, trail = [], dragged = 0, touched = false;

  stack.addEventListener("pointerdown", function (e) {
    if (!on || !e.isPrimary || e.pointerType === "mouse") return;
    down = { id: e.pointerId, x: e.clientX, y: e.clientY };
    trail = [];
  });
  stack.addEventListener("pointermove", function (e) {
    if (!down || e.pointerId !== down.id) return;
    var dx = e.clientX - down.x, dy = e.clientY - down.y;
    if (!held) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { down = null; return; }   // a scroll
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      touched = true;
      if (to >= 0 && goal && p > 0.55) settle();       // the last move is as good as done
      held = true;
      hint = tug = 0;
      try { stack.setPointerCapture(e.pointerId); } catch (err) { /* the finger is already gone */ }
      down.x = e.clientX + (to >= 0 ? side * p * step : 0);
      dx = e.clientX - down.x;
      stack.classList.add("is-held");
    }
    trail.push({ x: e.clientX, t: e.timeStamp });
    while (trail.length > 2 && e.timeStamp - trail[0].t > 90) trail.shift();
    var i = at + (dx < 0 ? 1 : -1);
    if (i < 0 || i >= cards.length) {
      if (to >= 0) { goal = 0; p = 0; land(); }
      pull = dx / (1 + Math.abs(dx) / 110) * 0.42;     // nothing there: it gives a little
    } else {
      pull = 0;
      if (i !== to) begin(i);
      p = Math.min(1, Math.abs(dx) / step);
    }
    wake();
  });
  function up(e) {
    if (!down || e.pointerId !== down.id) return;
    down = null;
    if (!held) return;
    held = false;
    stack.classList.remove("is-held");
    dragged = performance.now();
    if (to < 0) { wake(); return; }
    var a = trail[0], b = trail[trail.length - 1];
    var speed = a && b.t > a.t && e.timeStamp - b.t < 90 ? -side * (b.x - a.x) / (b.t - a.t) * 1000 / step : 0;
    ease = 0;
    release(speed > 0.75 || (p > 0.3 && speed > -0.4), speed);
  }
  stack.addEventListener("pointerup", up);
  stack.addEventListener("pointercancel", up);
  stack.addEventListener("touchmove", function (e) { if (held && e.cancelable) e.preventDefault(); }, { passive: false });
  // A swipe that ends on a link is not a tap on it.
  stack.addEventListener("click", function (e) {
    if (performance.now() - dragged < 350) { e.preventDefault(); e.stopPropagation(); return; }
    if (on && e.target === stack && e.clientX > edge + W) turn(1);   // the waiting card's edge
  }, true);

  /* ---- frames -------------------------------------------------------------- */
  function wake() {
    if (running) return;
    running = true;
    last = 0;
    requestAnimationFrame(frame);
  }
  function frame(now) {
    var dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
    last = now;
    if (hint) {
      // Once, when the deck is first seen, the next card leans in and back.
      hint += dt;
      p = 0.1 * Math.pow(Math.sin(Math.PI * Math.min(1, hint / 1.7)), 2);
      if (hint > 1.7) { hint = 0; goal = 0; land(); }
    } else if (to >= 0 && !held) {
      since += dt;
      // A critically damped spring: it slows down into place, never past it.
      var aim = goal;
      if (ease) { var k = Math.min(1, since / ease); aim *= k * k * (3 - 2 * k); }   // a tap starts gently
      for (var n = 0, h = dt / 6; n < 6; n++) {
        v += (pace * pace * (aim - p) - 2 * pace * v) * h;
        p += v * h;
      }
      p = Math.max(0, Math.min(1, p));
      if (Math.abs(goal - p) * step < 0.5 && Math.abs(v) * step < 12 && since > ease) land();
    }
    // The squares go out ahead of the new card, and come back when it does.
    if (to >= 0) q += Math.max(-dt * 6, Math.min(dt * RUSH, 1 - Math.pow(1 - p, 1.5) - q));
    if (!held && (pull || tug)) {
      for (var m = 0, t = dt / 6; m < 6; m++) { tug += (-196 * pull - 28 * tug) * t; pull += tug * t; }
      if (Math.abs(pull) < 0.3 && Math.abs(tug) < 6) pull = tug = 0;
    }
    if (slip) { slip *= Math.exp(-dt * 8); if (Math.abs(slip) < 0.3) slip = 0; }
    if (tuck) { tuck *= Math.exp(-dt * 6); if (tuck < 0.01) tuck = 0; }
    place();
    if (!calm) paint();
    if (to >= 0 || pull || tug || slip || tuck) requestAnimationFrame(frame);
    else running = false;
  }

  function shift(card, x) { card.style.transform = x ? "translate3d(" + x.toFixed(2) + "px,0,0)" : ""; }
  function place() {
    if (to < 0) {
      shift(cards[at], pull + slip);
      if (cards[at + 1]) shift(cards[at + 1], tuck || pull || slip ? step + tuck * 24 + pull + slip : 0);
      return;
    }
    var old = cards[at], neu = cards[to];
    shift(old, slip - side * p * 30);
    shift(canvas, slip - side * p * 30);
    shift(neu, slip + side * step * (1 - p) || 0.01);
    cards.forEach(function (c, i) {
      if (c.classList.contains("is-after")) shift(c, slip + (side > 0 ? step * (2 - p) : step + p * 40));
    });
    if (calm) old.style.opacity = 1 - p;
    if (old.offsetHeight !== neu.offsetHeight) stack.style.height = old.offsetHeight + (neu.offsetHeight - old.offsetHeight) * p + "px";
  }

  /* ---- pixels --------------------------------------------------------------- */
  var canvas = document.createElement("canvas"), ctx = canvas.getContext("2d");
  canvas.className = "swipe-pixels";
  canvas.setAttribute("aria-hidden", "true");
  var paper = getComputedStyle(document.body).backgroundColor;
  var cells = [], portraits = [];

  // A small copy of a painting to read its colours from. The browser makes it in
  // the background, so that a big picture never holds up a swipe.
  var copies = new Map(), making = new Map();
  function copy(im) {
    if (!making.has(im)) making.set(im, new Promise(function (loaded) {
      if (im.complete) loaded(); else im.addEventListener("load", loaded, { once: true });
    }).then(function () { return fetch(im.currentSrc || im.src); })
      .then(function (r) { return r.blob(); })
      .then(function (b) { return createImageBitmap(b, { resizeWidth: 48, resizeQuality: "medium" }); })
      .catch(function () { return im; })                    // an SVG, or an old browser: use the picture itself
      .then(function (c) { copies.set(im, c); }));
    return making.get(im);
  }

  // A tiny picture of a card, one dot for every square: its boxes, its
  // paintings and its lines of text, in the colours they have on the page.
  function portrait(i) {
    var card = cards[i], high = card.offsetHeight, old = portraits[i];
    if (old && old.high === high) return old;
    var cols = Math.round(W / PIXEL), rows = Math.round(high / (W / cols));
    var all = [card].concat(Array.prototype.slice.call(card.querySelectorAll(":not(svg, svg *)")));
    var box = card.getBoundingClientRect(), k = box.width / W, dot = box.width / cols;
    var range = document.createRange(), whole = true;

    function draw(pictures) {
      var c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true });
      c.width = cols;
      c.height = rows;
      g.imageSmoothingQuality = "high";
      g.fillStyle = paper;
      g.fillRect(0, 0, cols, rows);
      g.scale(1 / dot, rows / box.height);
      g.translate(-box.left, -box.top);
      all.forEach(function (el) {
        var r = el.getBoundingClientRect(), s = getComputedStyle(el);
        var w = el.tagName === "I" ? el.offsetWidth * k : r.width;      // bars may still be growing
        if (w < 3 || r.height < 3) return;
        g.fillStyle = s.backgroundColor;
        g.beginPath();
        if (g.roundRect) g.roundRect(r.left, r.top, w, r.height, Math.min(parseFloat(s.borderTopLeftRadius) || 0, r.height / 2, w / 2));
        else g.rect(r.left, r.top, w, r.height);
        g.fill();
        if (el.tagName === "IMG") {
          var from = copies.get(el);
          if (!from) whole = false;
          if (!from || !pictures) return;
          var iw = from.naturalWidth || from.width, ih = from.naturalHeight || from.height, z = Math.max(w / iw, r.height / ih);
          var o = s.objectPosition.split(" ").map(function (t) { return parseFloat(t) / 100; });
          g.drawImage(from, (iw - w / z) * o[0], (ih - r.height / z) * o[1], w / z, r.height / z, r.left, r.top, w, r.height);
          return;
        }
        // Text: a run of darker and lighter dabs along every line.
        for (var n = el.firstChild; n; n = n.nextSibling) {
          if (n.nodeType !== 3 || !n.nodeValue.trim()) continue;
          var p = el.closest("p"), end = p ? p.getBoundingClientRect().bottom + 4 : Infinity;
          var ink = (s.fontWeight > 550 ? 0.8 : 0.55) * s.opacity, lines, t, x, l;
          range.selectNodeContents(n);
          lines = range.getClientRects();
          g.fillStyle = s.color;
          for (l = 0; l < lines.length; l++) {
            t = lines[l];
            if (t.bottom > end || t.height < 4) continue;       // a line that Read more still hides
            for (x = t.left; x < t.right; x += dot) {
              g.globalAlpha = Math.min(1, ink * (0.55 + Math.random() * 0.75));
              g.fillRect(x, t.top + t.height * 0.3, Math.min(dot, t.right - x), t.height * 0.45);
            }
          }
          g.globalAlpha = 1;
        }
      });
      return g.getImageData(0, 0, cols, rows).data;
    }

    var data;
    try { data = draw(true); }
    catch (err) { data = draw(false); }                       // the paintings may not be read here
    var made = { high: high, cols: cols, rows: rows, data: data };
    if (whole) portraits[i] = made;                           // a copy was not ready: look again next time
    return made;
  }

  // The order in which neighbours go out: each next square is the one farthest
  // from all before it, so they thin out evenly, without clumps or a pattern.
  var SPAN = 16, order = [];
  function shuffle() {
    var all = SPAN * SPAN, heat = [], i, n;
    function apart(a, b) { var d = Math.abs(a - b); d = Math.min(d, SPAN - d); return d * d; }
    for (i = 0; i < all; i++) heat[i] = Math.random() * 0.01;
    for (n = 0; n < all; n++) {
      var next = heat.indexOf(Math.min.apply(null, heat));
      order[next] = n / all;
      for (i = 0; i < all; i++) heat[i] += Math.exp(-(apart(i % SPAN, next % SPAN) + apart(i / SPAN | 0, next / SPAN | 0)) / 4.5);
      heat[next] = Infinity;
    }
  }

  // Cut the card that is leaving into squares.
  function slice() {
    var pic = portrait(at), dpr = Math.min(3, window.devicePixelRatio || 1);
    var w = Math.round((W + 2) * dpr), h = Math.round((pic.high + 2) * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      canvas.style.width = W + 2 + "px";
      canvas.style.height = pic.high + 2 + "px";
    }
    // The outer squares reach one px past the card, so no line of it stays behind.
    function line(n, of, size, full) { return n === 0 ? 0 : n === of ? full : Math.round((1 + n * size / of) * dpr); }
    cells = [];
    for (var j = 0; j < pic.rows; j++) for (var i = 0; i < pic.cols; i++) {
      var x = line(i, pic.cols, W, w), y = line(j, pic.rows, pic.high, h), d = (j * pic.cols + i) * 4;
      cells.push({
        x: x, y: y, w: line(i + 1, pic.cols, W, w) - x, h: line(j + 1, pic.rows, pic.high, h) - y,
        ink: "rgb(" + pic.data[d] + "," + pic.data[d + 1] + "," + pic.data[d + 2] + ")",
        s: (side > 0 ? pic.cols - i - 0.5 : i + 0.5) / pic.cols,        // how far from the side the new card comes from
        n: order[j % SPAN * SPAN + i % SPAN] * (1 - EACH),              // and how long it waits after that
        k: 0                                                            // 0 is untouched, 1 is gone
      });
    }
  }

  function paint() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (to < 0) return;
    var run = q * (1 + BAND), i, c;
    ctx.fillStyle = paper;
    for (i = 0; i < cells.length; i++) {
      c = cells[i];
      c.k = Math.max(0, Math.min(1, ((run - c.s) / BAND - c.n) / EACH));
      if (c.k > FLAT) ctx.fillRect(c.x, c.y, c.w, c.h);
    }
    for (i = 0; i < cells.length; i++) {
      c = cells[i];
      if (c.k === 0 || c.k === 1) continue;
      ctx.globalAlpha = c.k < FLAT ? c.k / FLAT : (1 - c.k) / (1 - FLAT);
      ctx.fillStyle = c.ink;
      ctx.fillRect(c.x, c.y, c.w, c.h);
    }
    ctx.globalAlpha = 1;
  }

  /* ---- links to a card: the list above, the fan in the hero, the address --- */
  function find(hash) {
    for (var i = 0; i < cards.length; i++) if (hash === "#" + cards[i].id) return i;
    return -1;
  }
  function goTo(smooth) {
    // Its place in the layout: on the screen it may still be rising into view.
    for (var y = -74, el = stack; el; el = el.offsetParent) y += el.offsetTop;
    window.scrollTo({ top: y, left: 0, behavior: smooth && !calm ? "smooth" : "instant" });
  }
  function jump(i) {
    settle();
    was = stack.offsetHeight;
    at = i;
    rest();
    say(i);
    if (Math.abs(stack.offsetHeight - was) > 1 && window.ScrollTrigger) window.ScrollTrigger.refresh();
  }
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#"]'), i = a ? find(a.getAttribute("href")) : -1;
    if (!on || i < 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    e.stopPropagation();
    var r = stack.getBoundingClientRect();
    if (r.top < window.innerHeight * 0.7 && r.bottom > 80) show(i); else jump(i);
    goTo(true);
  }, true);
  window.addEventListener("hashchange", function () {
    var i = find(location.hash);
    if (on && i >= 0) { jump(i); goTo(false); }
  });

  /* ---- on and off ---------------------------------------------------------- */
  function start() {
    on = true;
    stack.classList.add("is-swipe");
    stack.appendChild(canvas);
    stack.parentNode.insertBefore(bar, stack.nextSibling);
    stack.parentNode.insertBefore(says, bar.nextSibling);
    if (!order.length) shuffle();
    measure();
    rest();
  }
  function stop() {
    on = false;
    held = false;
    down = null;
    to = -1;
    p = pull = tug = slip = tuck = hint = 0;
    rest();
    stack.classList.remove("is-swipe");
    cards.forEach(function (c) {
      c.classList.remove("is-here", "is-near", "is-lit");
      c.inert = false;
      c.removeAttribute("aria-hidden");
    });
    [canvas, bar, says].forEach(function (n) { n.remove(); });
  }
  function again() {
    if (!on || (W === stack.offsetWidth && !again.fonts)) return;
    settle();
    measure();
    ready();
    if (window.ScrollTrigger) window.ScrollTrigger.refresh();
  }
  function flip() { if (phone.matches && !on) start(); else if (!phone.matches && on) stop(); }

  flip();
  window.addEventListener("load", function () { if (on) ready(); });
  if (phone.addEventListener) phone.addEventListener("change", flip); else phone.addListener(flip);
  window.addEventListener("resize", again);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { again.fonts = true; again(); again.fonts = false; });
  if (!calm && "IntersectionObserver" in window) {
    var eye = new IntersectionObserver(function (e) {
      if (!on || !e[0].isIntersecting) return;
      eye.disconnect();
      setTimeout(function () {
        if (!on || touched || to >= 0) return;
        begin(at < cards.length - 1 ? at + 1 : at - 1);
        goal = 0;
        hint = 0.001;
        wake();
      }, 900);
    }, { threshold: 0.5 });
    var watch = function () { eye.observe(stack); };
    if (document.documentElement.classList.contains("is-ready")) watch();
    else document.addEventListener("site:ready", watch, { once: true });    // not behind the loading screen
  }
  var first = find(location.hash);
  if (on && first >= 0) {
    jump(first);
    window.addEventListener("load", function () { goTo(false); });
  }
})();
