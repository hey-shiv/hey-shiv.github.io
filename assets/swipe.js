/* ==========================================================================
   swipe.js — the project cards are one deck, on every screen.
   --------------------------------------------------------------------------
   One card at a time. Press a key (keys.js) or slide: with a thumb, with the
   mouse on the picture side, with two fingers on a trackpad, or with the
   orange marker under the deck.

   The next card pours in over the one you hold, like a liquid with a coral
   rim. Its edge bulges out to the thumb and stays with it, up and down too.
   Let go and it lands in a quarter of a second; pull it back and it flows out.

   The liquid is one fixed shape. It is drawn once and from then on only moved,
   so there is nothing to redraw while a card is on its way.

   Without this script keys.js shows one card at a time. Reduced motion gets a
   plain, quick cross-fade.
   ========================================================================== */

(function () {
  var stack = document.querySelector(".stack");
  var cards = stack ? Array.prototype.slice.call(stack.querySelectorAll(".case")) : [];
  if (cards.length < 2 || !window.PointerEvent) return;

  var wide = false;   // more than a phone: a slower, bigger wave
  var calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    !(window.CSS && CSS.supports && CSS.supports("clip-path", 'path("M0 0V1H1Z")'));    // too old for the liquid

  var GAP = 10;       // px between two cards
  var PACE = 12;      // how fast a card lands once the finger is off
  var RIM = 14;       // px of coral along the edge of the card that pours in
  var PULL = 70;      // px of swiping in which the bulge catches up with the thumb
  var OUT = 110;      // px the edge heads for past the old card, so it leaves at speed

  /* ---- state --------------------------------------------------------------- */
  var on = false;
  var at = 0;         // the card at rest, or the one being left
  var to = -1;        // the card coming in; -1 when nothing moves
  var later = -1;     // the card asked for in the meantime; -1 for none
  var side = 1;       // it comes from the right (1) or from the left (-1)
  var d = 0, v = 0;   // px it has been pulled, and its speed per second
  var goal = 0;       // where that is heading once the finger is off
  var held = false;
  var pull = 0, tug = 0;   // px past the first or last card, and their speed
  var tuck = 0;       // how far the waiting card is out of sight, 0 to 1
  var hint = 0;       // seconds into the hint that there is more to swipe
  var W = 0, H = 0, step = 0, edge = 0;
  var running = false, last = 0;

  var NS = "http://www.w3.org/2000/svg";
  function icon(d) {
    var s = document.createElementNS(NS, "svg"), t = document.createElementNS(NS, "path");
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("aria-hidden", "true");
    t.setAttribute("d", d);
    s.appendChild(t);
    return s;
  }
  function box(cls) {
    var b = document.createElement("div");
    b.className = cls;
    return b;
  }
  function button(label, d, run) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "swipe-go";
    b.setAttribute("aria-label", label);
    b.appendChild(icon(d));
    b.addEventListener("click", run);
    return b;
  }
  var names = cards.map(function (c) { return c.querySelector(".case-title").textContent.trim(); });

  /* ---- the slider under the deck -------------------------------------------- */
  // An arrow on each side, a square for every card, and the orange marker that
  // glides to the open one. Drag it, and the cards pour by.
  var bar = box("swipe-bar"), rail = box("swipe-rail"), marker = document.createElement("b");
  var prev = button("Previous project", "M19.5 12h-15M11 5.5 4.5 12l6.5 6.5", function () { turn(-1); });
  var next = button("Next project", "M4.5 12h15M13 5.5l6.5 6.5-6.5 6.5", function () { turn(1); });
  bar.setAttribute("role", "group");
  bar.setAttribute("aria-label", "Slide through the projects");
  rail.setAttribute("aria-hidden", "true");             // the keys and the arrows say the same out loud
  rail.style.setProperty("--n", cards.length);
  cards.forEach(function () { rail.appendChild(document.createElement("i")); });
  rail.appendChild(marker);
  [prev, rail, next].forEach(function (n) { bar.appendChild(n); });
  function pick(e) {
    var r = rail.getBoundingClientRect(), p = Math.max(0, Math.min(0.9999, (e.clientX - r.left) / r.width));
    rail.style.setProperty("--at", (p * cards.length - 0.5).toFixed(3));       // under the finger, between two squares
    show(Math.floor(p * cards.length));
  }
  var sliding = false;
  rail.addEventListener("pointerdown", function (e) {
    if (e.button || !e.isPrimary) return;
    sliding = true;
    rail.classList.add("is-held");
    try { rail.setPointerCapture(e.pointerId); } catch (err) { /* already gone */ }
    pick(e);
  });
  rail.addEventListener("pointermove", function (e) { if (sliding && e.isPrimary) pick(e); });
  ["pointerup", "pointercancel"].forEach(function (n) {
    rail.addEventListener(n, function () { sliding = false; rail.classList.remove("is-held"); mark(heading()); });
  });
  var says = document.createElement("p");
  says.className = "sr-only";
  says.setAttribute("aria-live", "polite");

  /* ---- the deck ------------------------------------------------------------ */
  // Every card hangs in a pane of its own, and the panes lie in one view. The
  // tab beside it is the edge of the card that waits.
  var view = box("swipe-view"), tab = box("swipe-tab"), looks = [];
  var rims = cards.map(function () {
    var r = icon("");
    r.removeAttribute("viewBox");
    r.setAttribute("class", "swipe-rim");
    return r;
  });
  var panes = cards.map(function (c, i) {
    var p = box("swipe-pane");
    p.appendChild(rims[i]);
    view.appendChild(p);
    return p;
  });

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
    looks = cards.map(function (c) { var s = getComputedStyle(c); return [s.backgroundColor, s.borderLeftColor]; });
    H = Math.max.apply(null, high);
    W = stack.offsetWidth;
    wide = W > 720;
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
    shape(H);
  }

  // One card is here. The others wait on their side, ready to pour in.
  function rest() {
    cards.forEach(function (c, i) {
      var here = i === at;
      panes[i].classList.toggle("is-here", here);
      panes[i].classList.toggle("is-near", Math.abs(i - at) < 2);
      panes[i].style.opacity = "";
      if (here) {
        panes[i].style.transform = c.style.transform = "";
        c.classList.add("is-lit");
        c.removeAttribute("aria-hidden");
      } else {
        wait(i);
        close(c);
        c.setAttribute("aria-hidden", "true");
      }
      c.inert = !here;
    });
    stack.classList.remove("is-moving");
    var look = looks[at + 1];
    tab.hidden = !look;
    if (look) { tab.style.backgroundColor = look[0]; tab.style.borderColor = look[1]; }
    mark(at);
  }
  function mark(i) {
    if (!sliding) rail.style.setProperty("--at", i);
    prev.setAttribute("aria-disabled", i === 0 ? "true" : "false");
    next.setAttribute("aria-disabled", i === cards.length - 1 ? "true" : "false");
    stack.dispatchEvent(new CustomEvent("turn", { detail: i }));      // the key goes down
  }
  var said = 0;
  function say(i) { said = i; says.textContent = names[i]; }
  // A card that is put away shows its short text again next time.
  function close(card) {
    var b = card.querySelector(".is-open > [data-more]");
    if (!b) return;
    b.parentNode.classList.remove("is-open");
    b.setAttribute("aria-expanded", "false");
    b.firstChild.nodeValue = "Read more";
  }

  /* ---- the liquid ----------------------------------------------------------- */
  // A pane is cut to the shape of the liquid: a straight edge with a bulge half
  // way down, and a coral rim along it. The pane moves with the edge, and the
  // card inside moves back by as much, so the edge travels over a card that
  // stays where it is. From the left it is the same shape in the mirror.
  var deep = 0;       // px the bulge stands out
  var half = 0;       // px from the top of the shape to its tip
  var grip = 0;       // where the thumb took hold, in px from the side the card goes to
  var level = 0;      // the height of the tip, in px from the top of the deck
  var slack = { x: 0, y: 0 };   // px the tip is off the thumb that caught it in flight

  function shape(tall) {
    var size = wide ? 600 : Math.min(W, 460), r = 0.26 * size;
    deep = Math.round(0.3 * size);
    half = Math.ceil(tall) + 12;
    var x = deep + RIM * 1.5 + 2, end = "V" + 2 * half;
    var bell = function (x, t, r) {
      var y = function (k) { return "," + (half + k * r).toFixed(1) + " "; };
      return "V" + (half - 2.3 * r).toFixed(1) + "C" + x + y(-1.15) + t + y(-0.95) + t + y(0) + t + y(0.95) + x + y(1.15) + x + y(2.3);
    };
    // The hairline at 0 keeps a waiting card one unseen px in view. So the
    // phone has it drawn before you reach for it.
    stack.style.setProperty("--cut", 'path("M0,0V9ZM' + (x - RIM) + ",0" + bell(x - RIM, 2, r + 5) + end + "H" + (x + W + OUT * 2) + 'V0Z")');
    rims.forEach(function (m) {
      m.style.width = x + "px";
      m.style.height = 2 * half + "px";
      m.firstChild.setAttribute("d", "M0,0H" + x + bell(x, x - deep, r) + end + "H0Z");
    });
  }
  // The middle of the rim at the tip: at the start, by now, and when all of it has left.
  function brim() { return W + RIM * 0.75 + 1; }
  function tip() { return grip - d + (brim() - grip) * Math.exp(-d / PULL) + slack.x; }
  function gone() { return -deep - RIM * 0.75; }

  function pour(i, from, t, y, come) {
    var x = round(t - RIM * 0.75 - 2), top = round(y) - half;
    come = round(come);
    if (from < 0) x = W - x;
    panes[i].style.transform = "translate(" + x + "px," + top + "px) scaleX(" + from + ")";
    cards[i].style.transform = "translate(" + (come - from * x) + "px," + -top + "px) scaleX(" + from + ")";
  }
  function wait(i) {
    var from = i > at ? 1 : -1;
    if (calm) panes[i].style.transform = move(from * step);
    else pour(i, from, brim(), H / 2, W - 1);
  }
  function round(n) { return Math.round(n * 64) / 64; }      // so that both moves cancel out exactly
  function move(x) { return x ? "translateX(" + round(x) + "px)" : ""; }

  /* ---- moving -------------------------------------------------------------- */
  function begin(i, px) {
    if (to >= 0 && to !== i) wait(to);
    to = i;
    panes[i].classList.add("is-near");
    side = i > at ? 1 : -1;
    d = px || 0;
    v = slack.x = slack.y = 0;
    grip = held ? seen(thumb.x) + d : W - 70;
    level = held ? thumb.y : aim || stack.offsetHeight / 2;
    var tall = cards[at].offsetHeight;                         // longer, when its text is open
    if (half !== Math.ceil(tall) + 12) shape(tall);
    stack.classList.add("is-moving");
  }
  function seen(x) { return side > 0 ? x : W - x; }

  // The finger is off, or a button was tapped: finish the move, or undo it.
  function release(done, speed) {
    held = false;
    hint = 0;
    goal = done ? grip - gone() + OUT : -20;
    v = done ? speed : Math.max(speed, -PACE * (d + 20));
    if (done) {
      mark(to);
      // The card you leave was open, and longer: do not lose the new one above the screen.
      if (stack.getBoundingClientRect().top + cards[to].offsetHeight < window.innerHeight * 0.5) goTo(true);
    }
    wake();
  }
  function land() {
    var was = view.offsetHeight;
    if (goal > 0) at = to;
    to = -1;
    d = v = slack.x = slack.y = 0;
    rest();
    fit(was);
    if (later >= 0) {
      var i = later;
      later = -1;
      begin(i);
      release(true, 0);
    } else if (said !== at) say(at);
  }
  // After an open card the deck is shorter again: the page below moves up to it.
  var fitting = 0;
  function fit(was) {
    var now = cards[at].offsetHeight;
    if (Math.abs(was - now) < 2) return;
    clearTimeout(fitting);
    view.style.height = was + "px";
    view.offsetHeight;
    view.style.transition = "height 0.35s cubic-bezier(0.3, 0, 0.2, 1)";
    view.style.height = now + "px";
    fitting = setTimeout(function () {
      view.style.transition = view.style.height = "";
      if (window.ScrollTrigger) window.ScrollTrigger.refresh();
    }, 380);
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
    } else {                           // one at a time: first this card, only faster
      hint = 0;
      if (goal <= 0) goal = -20;       // the hint only leans towards 0 and would never arrive
      later = i;
      mark(i);
    }
  }
  function heading() { return later >= 0 ? later : to >= 0 && goal > 0 ? to : at; }
  function turn(by) {
    var i = heading() + by;
    if (i < 0 || i >= cards.length) { if (to < 0) { tug = -by * 300; wake(); } return; }    // nothing there: a small shrug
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
  var caught = -1;                                  // the card that was still coming in when it took hold
  var thumb = { x: 0, y: 0, left: 0, top: 0 };      // where it is on the deck

  stack.addEventListener("pointerdown", function (e) {
    if (!on || !e.isPrimary) return;
    // The mouse holds a card by its pictures. Over the words it selects text.
    if (e.pointerType === "mouse" && (e.button || !e.target.closest(".wall") || e.target.closest("a, button"))) return;
    down = { id: e.pointerId, x: e.clientX, y: e.clientY };
    trail = [];
  });
  stack.addEventListener("pointermove", function (e) {
    if (!down || e.pointerId !== down.id) return;
    var dx = e.clientX - down.x, dy = e.clientY - down.y, first = !held;
    if (first) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { down = null; return; }   // a scroll
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      var r = stack.getBoundingClientRect();
      thumb.left = r.left;
      thumb.top = r.top;
      touched = held = true;
      caught = heading() === at ? -1 : heading();
      hint = tug = 0;
      later = -1;
      try { stack.setPointerCapture(e.pointerId); } catch (err) { /* the finger is already gone */ }
      down.x = e.clientX + (to >= 0 ? side * d : 0);
      dx = e.clientX - down.x;
    }
    thumb.x = e.clientX - thumb.left;
    thumb.y = e.clientY - thumb.top;
    trail.push({ x: e.clientX, t: e.timeStamp });
    while (trail.length > 2 && e.timeStamp - trail[0].t > 90) trail.shift();
    if (first && to >= 0) {                                    // the tip flows on to the thumb that caught it
      var was = tip();
      slack.x = 0;
      grip = seen(thumb.x) + d;
      slack.x = was - tip();
      slack.y = level - thumb.y;
    }
    if (to < 0 && !dx) return;
    var i = to >= 0 && dx * side <= 0 ? to : at + (dx < 0 ? 1 : -1);
    if (i < 0 || i >= cards.length) {
      if (to >= 0) { goal = 0; land(); }
      pull = dx / (1 + Math.abs(dx) / 110) * 0.42;     // nothing there: it gives a little
    } else {
      pull = 0;
      if (i !== to) begin(i, Math.abs(dx));
      d = Math.abs(dx);
    }
    wake();
  });
  function up(e) {
    if (!down || e.pointerId !== down.id) return;
    down = null;
    if (!held) return;
    held = false;
    dragged = performance.now();
    if (to < 0) { wake(); return; }
    var a = trail[0], b = trail[trail.length - 1];
    var speed = a && b.t > a.t && e.timeStamp - b.t < 90 ? -side * (b.x - a.x) / (b.t - a.t) * 1000 : 0;
    // A flick, or a pull of a third of a phone. On a wide screen that is enough too.
    var flick = Math.min(step * 0.75, 340), far = Math.min(step * 0.3, 130);
    release(speed > flick || (d > far && speed > Math.max(step * -0.4, -240)), speed);
    if (caught >= 0 && speed > flick) show(caught + side);          // one more flick before the last had landed
  }
  stack.addEventListener("dragstart", function (e) { if (e.target.closest(".wall")) e.preventDefault(); });

  // Two fingers sideways on a trackpad: one swipe, one card. What still rolls in
  // after that is the trackpad's own momentum, until a new push comes.
  var aim = 0, roll = { sum: 0, last: 0, size: 0, spent: false };
  stack.addEventListener("wheel", function (e) {
    var x = e.deltaX * (e.deltaMode ? 16 : 1), big = Math.abs(x);
    if (!on || e.ctrlKey || big <= Math.abs(e.deltaY)) return;
    e.preventDefault();                                          // not the browser's own way back
    if (e.timeStamp - roll.last > 160 || (roll.spent && big > 14 && big > roll.size * 1.7)) { roll.sum = 0; roll.spent = false; }
    roll.last = e.timeStamp;
    roll.size = big;
    if (roll.spent) return;
    roll.sum += x;
    if (Math.abs(roll.sum) < 36) return;
    roll.spent = true;
    aim = Math.max(60, Math.min(stack.offsetHeight - 60, e.clientY - stack.getBoundingClientRect().top));
    turn(roll.sum > 0 ? 1 : -1);
    aim = 0;
  }, { passive: false });
  stack.addEventListener("pointerup", up);
  stack.addEventListener("pointercancel", up);
  // Without this Safari may start to scroll during a swipe, and Chrome takes the
  // swipe for a scroll of its own and ignores a tap that follows right after.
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
      d = 24 * Math.pow(Math.sin(Math.PI * Math.min(1, hint / 1.1)), 2);
      if (hint > 1.1) { hint = goal = 0; land(); }
    } else if (to >= 0 && !held) {
      // A critically damped spring: no wobble. It ends out of sight, still moving.
      var pace = (wide ? 0.72 : 1) * (later < 0 ? PACE : PACE * 2), off = d - goal, c = (v + pace * off) * dt, e = Math.exp(-pace * dt);
      d = goal + (off + c) * e;
      v = (v - pace * c) * e;
      if (goal > 0 ? tip() < gone() : d <= 0) land();
    }
    if (slack.x || slack.y) {
      slack.x *= Math.exp(-dt * 18);
      slack.y *= Math.exp(-dt * 18);
      if (Math.abs(slack.x) + Math.abs(slack.y) < 0.5) slack.x = slack.y = 0;
    }
    if (held && to >= 0) level = thumb.y + slack.y;
    if (!held && (pull || tug)) {
      for (var m = 0, t = dt / 6; m < 6; m++) { tug += (-196 * pull - 28 * tug) * t; pull += tug * t; }
      if (Math.abs(pull) < 0.3 && Math.abs(tug) < 6) pull = tug = 0;
    }
    if (to >= 0) tuck = Math.min(1, d / 12);
    else if (tuck) { tuck *= Math.exp(-dt * PACE); if (tuck < 0.01) tuck = 0; }
    place();
    if (to >= 0 || pull || tug || tuck) requestAnimationFrame(frame);
    else running = false;
  }
  function place() {
    view.style.transform = move(pull);
    tab.style.transform = move(pull + tuck * 24);              // it makes room, and comes back last
    if (to < 0) return;
    if (calm) {                                                // no liquid: they slide, and the old one fades
      var p = Math.min(1, d / step);
      panes[at].style.transform = move(-side * p * step);
      panes[at].style.opacity = 1 - p;
      panes[to].style.transform = move(side * (1 - p) * step);
      return;
    }
    var x = tip(), p1 = Math.max(0, Math.min(1, (brim() - x) / (brim() - gone())));
    pour(to, side, x, Math.max(-10, Math.min(half - 2, level)), (W - 1) * Math.pow(1 - p1, 4));
    cards[at].style.transform = move(-side * 26 * p1);
  }

  /* ---- the keys above, and links to a card: the fan in the hero, the address --- */
  stack.addEventListener("play", function (e) { if (on) show(e.detail); });
  function find(hash) {
    for (var i = 0; i < cards.length; i++) if (hash === "#" + cards[i].id) return i;
    return -1;
  }
  function goTo(smooth) {
    // Its place in the layout: whatever is still moving on the screen does not count.
    for (var y = -(stack.room ? stack.room(cards[heading()]) : 74), el = stack; el; el = el.offsetParent) y += el.offsetTop;
    if (stack.go) stack.go(y, smooth);
    else window.scrollTo({ top: y, left: 0, behavior: smooth && !calm ? "smooth" : "instant" });
  }
  function jump(i) {
    settle();
    var was = view.offsetHeight;
    at = i;
    rest();
    say(i);
    if (Math.abs(view.offsetHeight - was) > 1 && window.ScrollTrigger) window.ScrollTrigger.refresh();
  }
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#"]'), i = a ? find(a.getAttribute("href")) : -1;
    if (!on || i < 0 || (stack.room && a.closest(".keys")) || e.ctrlKey || e.metaKey || e.shiftKey) return;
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
    cards.forEach(function (c, i) { if (c.classList.contains("is-on")) at = i; });      // the card that was open on the wide page
    stack.classList.add("is-swipe");
    stack.classList.toggle("is-calm", calm);
    cards.forEach(function (c, i) { panes[i].insertBefore(c, rims[i]); });
    stack.appendChild(view);
    stack.appendChild(tab);
    stack.parentNode.insertBefore(bar, stack.nextSibling);
    stack.parentNode.insertBefore(says, bar.nextSibling);
    measure();
    rest();
  }
  function again() {
    if (!on || (W === stack.offsetWidth && !again.fonts)) return;
    settle();
    measure();
    rest();
    if (window.ScrollTrigger) window.ScrollTrigger.refresh();
  }
  start();
  window.addEventListener("resize", again);
  // Another colour theme: the edge of the waiting card wears the new colours too.
  document.addEventListener("site:theme", function () { settle(); measure(); rest(); });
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
