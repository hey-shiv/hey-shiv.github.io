/* ==========================================================================
   swipe.js — on phones the four flagship cards are one deck.
   --------------------------------------------------------------------------
   One card at a time, moved sideways with a thumb, the arrows or the dots.
   The next card pours in over the one you hold, like a liquid with a coral
   rim. Its edge bulges out to the thumb and stays with it, up and down too.
   Let go and it lands in a third of a second; pull it back and it flows out.

   Only up to 760px. Wider than that, or without this script, the cards follow
   each other down the page. Reduced motion gets a plain, quick cross-fade.
   ========================================================================== */

(function () {
  var stack = document.querySelector(".stack");
  var cards = stack ? Array.prototype.slice.call(stack.querySelectorAll(".case")) : [];
  if (cards.length < 2 || !window.PointerEvent) return;

  var phone = window.matchMedia("(max-width: 760px)");
  var calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    !(window.CSS && CSS.supports && CSS.supports("clip-path", 'path("M0 0V1H1Z")'));    // too old for the liquid

  var GAP = 10;       // px between two cards, and how much of the next one shows
  var PACE = 11;      // how fast a card lands: at 11 it covers the old one in a third of a second
  var RIM = 14;       // px of coral along the edge of the card that pours in
  var OUT = 70;       // px its edge runs on past the old card, to be well off the screen

  /* ---- state --------------------------------------------------------------- */
  var on = false;
  var at = 0;         // the card at rest, or the one being left
  var to = -1;        // the card coming in; -1 when nothing moves
  var later = -1;     // the card asked for in the meantime; -1 for none
  var side = 1;       // it comes from the right (1) or from the left (-1)
  var p = 0, v = 0;   // how far it has come, 0 to 1, and its speed per second
  var goal = 0;       // where it is heading once the finger is off
  var held = false;
  var pull = 0, tug = 0;   // px past the first or last card, and their speed
  var tuck = 0;       // how far the waiting card is out of sight, 0 to 1
  var hint = 0;       // seconds into the hint that there is more to swipe
  var level = 0;      // the tip of the bulge, in px from the top of the deck
  var lead = 0;       // px it is off its own course, to be under the thumb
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
  }

  // Which card is here, which one waits at the edge, and what the bar says.
  function rest() {
    cards.forEach(function (c, i) {
      c.classList.toggle("is-here", i === at);
      c.classList.toggle("is-near", i === at + 1);
      c.classList.remove("is-in", "is-after");
      if (i === at) c.classList.add("is-lit");
      c.style.transform = c.style.opacity = c.style.clipPath = "";
      if (i !== at) close(c);
    });
    stack.classList.remove("is-moving");
    stack.style.height = "";
    coral.setAttribute("d", "");
    mark(at);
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
  var said = 0;
  function say(i) { said = i; says.textContent = names[i] + ", project " + (i + 1) + " of " + cards.length; }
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
    else if (to !== i) {
      cards[to].classList.remove("is-in");
      cards[to].style.clipPath = "";
    }
    to = i;
    side = i > at ? 1 : -1;
    stack.classList.add("is-moving");
    cards[i].classList.add("is-in");
    // The card that waits at the edge: the one after next, or the one waiting now.
    cards.forEach(function (c, k) {
      c.classList.toggle("is-after", side > 0 ? k === i + 1 : k === at + 1);
      if (side > 0 && k !== i) c.classList.remove("is-near");
    });
    rim.style.height = cards[at].offsetHeight + "px";
    level = held ? thumb.y : stack.offsetHeight / 2;
    lead = 0;
    place();
  }

  // The finger is off, or a button was tapped: finish the move, or undo it.
  function release(done, speed) {
    held = false;
    hint = 0;
    goal = done ? 1 : 0;
    // It keeps the speed of the finger, up to the most that still ends in place.
    v = done ? Math.min(speed, PACE * (1 - p)) : Math.max(speed, -PACE * p);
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
    p = v = 0;
    rest();
    if (Math.abs(stack.offsetHeight - was) > 1 && window.ScrollTrigger) window.ScrollTrigger.refresh();
    if (later >= 0) {
      var i = later;
      later = -1;
      begin(i);
      release(true, 0);
    } else if (said !== at) say(at);
  }

  function show(i) {
    touched = true;
    if (!on || held || i < 0 || i >= cards.length || i === heading()) return;
    if (calm) { jump(i); return; }
    later = -1;
    if (to < 0) {
      begin(i);
      release(true, 0);
    } else if (i === to) release(true, v);
    else if (i === at) {               // it was on its way out: call it back
      release(false, v);
      mark(at);
      say(at);
    } else {                           // one at a time: first this card, only faster
      hint = 0;
      later = i;
      mark(i);
    }
  }
  function heading() { return later >= 0 ? later : to >= 0 && goal ? to : at; }
  function turn(d) {
    var i = heading() + d;
    if (i < 0 || i >= cards.length) { if (to < 0) { tug = -d * 300; wake(); } return; }    // nothing there: a small shrug
    show(i);
  }
  // End a move at once, because the layout changes.
  function settle() {
    hint = 0;
    later = -1;
    if (to >= 0) land();
  }

  /* ---- the finger ---------------------------------------------------------- */
  var down = null, trail = [], dragged = 0, touched = false;
  var caught = false;                      // it took hold of a card that was still coming in
  var thumb = { x: 0, y: 0, top: 0 };      // where it is on the deck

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
      touched = held = true;
      caught = to >= 0 && goal === 1;
      hint = tug = 0;
      later = -1;
      try { stack.setPointerCapture(e.pointerId); } catch (err) { /* the finger is already gone */ }
      down.x = e.clientX + (to >= 0 ? side * p * step : 0);
      dx = e.clientX - down.x;
      thumb.top = stack.getBoundingClientRect().top;
      stack.classList.add("is-held");
    }
    thumb.x = e.clientX - edge;
    thumb.y = e.clientY - thumb.top;
    trail.push({ x: e.clientX, t: e.timeStamp });
    while (trail.length > 2 && e.timeStamp - trail[0].t > 90) trail.shift();
    if (to >= 0 && -dx * side >= step) {               // all the way: go on with the card after it
      down.x -= side * step;
      dx = e.clientX - down.x;
      goal = 1;
      caught = false;
      land();
    }
    var i = to >= 0 && dx * side <= 0 ? to : at + (dx < 0 ? 1 : -1);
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
    release(speed > 0.75 || (p > 0.3 && speed > -0.4), speed);
    if (caught && speed > 0.75) turn(side);          // a second flick before the first had landed
  }
  stack.addEventListener("pointerup", up);
  stack.addEventListener("pointercancel", up);
  stack.addEventListener("touchmove", function (e) { if (held && e.cancelable) e.preventDefault(); }, { passive: false });
  // A swipe that ends on a link is not a tap on it.
  stack.addEventListener("click", function (e) {
    if (performance.now() - dragged < 120) { e.preventDefault(); e.stopPropagation(); return; }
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
      p = 0.1 * Math.pow(Math.sin(Math.PI * Math.min(1, hint / 1.1)), 2);
      if (hint > 1.1) { hint = 0; goal = 0; land(); }
    } else if (to >= 0 && !held) {
      // A critically damped spring: it slows down into place, never past it.
      var pace = later < 0 ? PACE : PACE * 2, off = p - goal, c = (v + pace * off) * dt, e = Math.exp(-pace * dt);
      p = Math.max(0, Math.min(1, goal + (off + c) * e));
      v = (v - pace * c) * e;
      if (Math.abs(goal - p) * step < 0.5 || (later >= 0 && (goal ? base() < -edge : p < 0.01))) land();
    }
    if (held && to >= 0) {
      var near = 1 - Math.exp(-dt * 20);
      level += (thumb.y - level) * near;
      lead += (Math.max(-60, Math.min(70, (side > 0 ? thumb.x : W - thumb.x) + RIM * 0.75 - tip())) - lead) * near;
    } else lead *= Math.exp(-dt * PACE);
    if (!held && (pull || tug)) {
      for (var m = 0, t = dt / 6; m < 6; m++) { tug += (-196 * pull - 28 * tug) * t; pull += tug * t; }
      if (Math.abs(pull) < 0.3 && Math.abs(tug) < 6) pull = tug = 0;
    }
    if (tuck) { tuck *= Math.exp(-dt * PACE); if (tuck < 0.01) tuck = 0; }
    place();
    if (to >= 0 || pull || tug || tuck) requestAnimationFrame(frame);
    else running = false;
  }

  function shift(card, x) { card.style.transform = x ? "translate3d(" + x.toFixed(2) + "px,0,0)" : ""; }
  function place() {
    var old = cards[at], neu = cards[to];
    if (to < 0) {
      shift(old, pull);
      if (cards[at + 1]) shift(cards[at + 1], tuck || pull ? step + tuck * 24 + pull : 0);
      return;
    }
    if (calm) {                        // no liquid: they slide, and the old one fades
      shift(old, -side * p * step);
      shift(neu, side * (1 - p) * step || 0.01);
      old.style.opacity = 1 - p;
    } else pour(old, neu);
    cards.forEach(function (c) {       // the one that waits comes in last, or makes room
      if (c.classList.contains("is-after")) shift(c, step + (side > 0 ? 72 * (1 - p) : 36 * p + tuck * 24));
    });
    if (old.offsetHeight !== neu.offsetHeight) stack.style.height = old.offsetHeight + (neu.offsetHeight - old.offsetHeight) * p + "px";
  }

  /* ---- the liquid ----------------------------------------------------------- */
  // The new card lies over the old one, and both are cut along one line that
  // travels across the screen: straight, with a bulge at the thumb. A coral rim
  // covers the cut. All of it is worked out for a card that comes from the
  // right; for one from the left, across() turns it into its mirror image.
  var rim = document.createElementNS(NS, "svg"), coral = document.createElementNS(NS, "path");
  rim.setAttribute("class", "swipe-rim");
  rim.setAttribute("aria-hidden", "true");
  rim.appendChild(coral);

  // Where the line starts, and where it is by now: the tip runs ahead of the thumb, the rest hangs back.
  function from() { return side > 0 ? step + tuck * 24 : W + edge + 2; }
  function tip() { return from() - (from() + OUT) * (1 - Math.pow(1 - p, 1.45)); }
  function base() { return from() - (from() + OUT) * Math.pow(p, 1.45); }

  function pour(old, neu) {
    var pullTo = lead * Math.min(1, p / 0.2, (1 - p) / 0.25);
    var b = base() + pullTo * 0.4, t = tip() + pullTo, wide = RIM * Math.min(1, p / 0.1);
    var r = (0.18 + 0.17 * p) * Math.min(W, 460), end = Math.max(old.offsetHeight, neu.offsetHeight) + 9;
    var give = -side * 26 * p, come = side * from() * Math.pow(1 - p, 4) || 0.01;
    shift(old, give);
    shift(rim, give);
    shift(neu, come);
    var cut = function (left, far) {      // all of a card that is on one side of the line
      return 'path("M' + across(b, left) + ",-9" + line(b, t, r, left) + "V" + end + "H" + across(far, left) + 'V-9Z")';
    };
    old.style.clipPath = cut(give, -99);
    neu.style.clipPath = cut(come, W + 99);
    coral.setAttribute("d", "M" + across(b - wide, give) + ",-9" + line(b - wide, t - wide * 1.5, r + 5, give) +
      "V" + end + "H" + across(b + 2, give) + line(b + 2, t + 2, -r, give) + "V-9Z");
  }
  function across(x, left) { return ((side > 0 ? x : W - x) - left).toFixed(1); }
  // From top to bottom, or with r below zero from bottom to top.
  function line(b, t, r, left) {
    var y = function (k) { return "," + (level + k * r).toFixed(1) + " "; };
    b = across(b, left);
    t = across(t, left);
    return "V" + (level - 2.3 * r).toFixed(1) + "C" + b + y(-1.15) + t + y(-0.95) + t + y(0) + t + y(0.95) + b + y(1.15) + b + y(2.3);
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
    stack.appendChild(rim);
    stack.parentNode.insertBefore(bar, stack.nextSibling);
    stack.parentNode.insertBefore(says, bar.nextSibling);
    measure();
    rest();
  }
  function stop() {
    on = false;
    held = false;
    down = null;
    to = later = -1;
    p = pull = tug = tuck = hint = 0;
    rest();
    stack.classList.remove("is-swipe");
    cards.forEach(function (c) {
      c.classList.remove("is-here", "is-near", "is-lit");
      c.inert = false;
      c.removeAttribute("aria-hidden");
    });
    [rim, bar, says].forEach(function (n) { n.remove(); });
  }
  function again() {
    if (!on || (W === stack.offsetWidth && !again.fonts)) return;
    settle();
    measure();
    if (window.ScrollTrigger) window.ScrollTrigger.refresh();
  }
  function flip() { if (phone.matches && !on) start(); else if (!phone.matches && on) stop(); }

  flip();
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
