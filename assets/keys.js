/* ==========================================================================
   keys.js — the projects are a keyboard.
   --------------------------------------------------------------------------
   Seven white keys are the seven projects, three black ones the small builds.
   Two black keys are still free. Press a key and its card is there, one at a
   time. The cards are a deck (swipe.js): a key turns the deck, and a slide
   presses the key.

   Sound is off until the visitor switches it on.

   Without this script every key is a plain link to its card, and all cards
   follow each other down the page.
   ========================================================================== */

(function () {
  var keys = document.querySelector(".keys"), stack = document.querySelector(".stack");
  if (!keys || !stack) return;

  var root = document.documentElement;
  var tabs = Array.prototype.slice.call(keys.querySelectorAll("a"));
  var cards = Array.prototype.slice.call(stack.querySelectorAll(".case"));
  var ids = cards.map(function (c) { return c.id; });
  var calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var down = null;                                       // the key that is pressed

  function deck() { return stack.classList.contains("is-swipe"); }
  function cardOf(key) { return ids.indexOf(key.getAttribute("href").slice(1)); }

  /* ---- the sound ----------------------------------------------------------- */
  // A short, soft tone from C upwards: a triangle with two quiet overtones.
  var audio = null;
  function play(key) {
    if (root.getAttribute("data-sound-on") !== "true") return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audio = audio || new AC();
    if (audio.state === "suspended") audio.resume();
    var t = audio.currentTime, out = audio.createGain(), soft = audio.createBiquadFilter();
    var f = 261.63 * Math.pow(2, parseFloat(key.getAttribute("data-note")) / 12);
    soft.type = "lowpass";
    soft.frequency.setValueAtTime(3200, t);
    soft.frequency.exponentialRampToValueAtTime(500, t + 1.1);
    out.gain.setValueAtTime(0, t);
    out.gain.linearRampToValueAtTime(0.16, t + 0.008);
    out.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
    soft.connect(out).connect(audio.destination);
    [["triangle", 1, 1], ["sine", 2, 0.35], ["sine", 3, 0.12]].forEach(function (part) {
      var osc = audio.createOscillator(), level = audio.createGain();
      osc.type = part[0];
      osc.frequency.value = f * part[1];
      level.gain.value = part[2];
      osc.connect(level).connect(soft);
      osc.start(t);
      osc.stop(t + 1.35);
    });
  }
  document.addEventListener("site:sound", function (e) {
    if (e.detail.on && keys.parentNode.contains(e.detail.from)) play(down || tabs[0]);
  });

  /* ---- one card at a time --------------------------------------------------- */
  function mark(key) {
    down = key;
    tabs.forEach(function (k) {
      k.setAttribute("aria-selected", k === key ? "true" : "false");
      k.tabIndex = k === key ? 0 : -1;
    });
  }
  // The page below may move a little. The scroll effects measure again, but
  // never while somebody is scrolling.
  var tidy = 0, remeasure = function () {
    var ST = window.ScrollTrigger;
    if (!ST) return;
    ST.removeEventListener("scrollEnd", remeasure);
    if (ST.isScrolling()) ST.addEventListener("scrollEnd", remeasure); else ST.refresh();
  };
  function open(i, quiet) {
    if (cards[i].classList.contains("is-on")) return;
    var was = stack.offsetHeight;
    cards.forEach(function (c, k) { c.classList.toggle("is-on", k === i); c.classList.remove("is-new"); });
    if (!quiet && !calm) { stack.offsetWidth; cards[i].classList.add("is-new"); }
    clearTimeout(tidy);
    if (Math.abs(stack.offsetHeight - was) > 1) tidy = setTimeout(remeasure, 500);
  }
  function press(key, quiet) {
    if (!key || key === down) return;
    var i = cardOf(key);
    mark(key);
    if (!quiet) play(key);
    if (deck()) stack.dispatchEvent(new CustomEvent("play", { detail: i })); else open(i, quiet);
  }
  // The deck was swiped: the right key goes down on its own. And should the
  // screen get wider, the same card stays open.
  stack.addEventListener("turn", function (e) {
    cards.forEach(function (c, k) { c.classList.toggle("is-on", k === e.detail); });
    if (down && cardOf(down) === e.detail) return;
    for (var k = 0; k < tabs.length; k++) if (cardOf(tabs[k]) === e.detail) { mark(tabs[k]); return; }
  });

  /* ---- the hand ------------------------------------------------------------- */
  // A mouse plays as it goes down. A finger plays when it taps or slides along
  // the keys, not when it only scrolls the page past them.
  var hand = null;
  function under(e) {
    var t = document.elementFromPoint(e.clientX, e.clientY);
    return t && t.closest ? t.closest(".keys a") : null;
  }
  keys.addEventListener("pointerdown", function (e) {
    if (e.button || !e.isPrimary) return;
    hand = { x: e.clientX, y: e.clientY, slides: e.pointerType === "mouse" };
    if (hand.slides) press(under(e));
  });
  keys.addEventListener("pointermove", function (e) {
    if (!hand || !e.isPrimary) return;
    var dx = Math.abs(e.clientX - hand.x), dy = Math.abs(e.clientY - hand.y);
    if (!hand.slides && dx > 10 && dx > dy * 1.5) hand.slides = true;
    if (hand.slides) press(under(e));
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach(function (n) { keys.addEventListener(n, function () { hand = null; }); });
  keys.addEventListener("click", function (e) {
    var key = e.target.closest("a");
    if (!key || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    press(key);
  });
  keys.addEventListener("keydown", function (e) {
    var step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key], i = tabs.indexOf(document.activeElement);
    if (e.key === " ") { e.preventDefault(); press(tabs[i]); return; }
    if (e.key === "Home") i = 0; else if (e.key === "End") i = tabs.length - 1; else if (step && i > -1) i = (i + step + tabs.length) % tabs.length; else return;
    e.preventDefault();
    tabs[i].focus({ preventScroll: true });
    press(tabs[i]);
  });

  /* ---- links to a card: the fan in the hero, other pages, the address -------- */
  // It lands whole, with the pressed key still in sight above it and the slider
  // below.
  stack.room = function (card) {
    var bar = stack.parentNode.querySelector(".swipe-bar"), below = bar ? bar.getBoundingClientRect().bottom - stack.getBoundingClientRect().bottom : 0;
    var least = parseFloat(getComputedStyle(root).scrollPaddingTop) || 74, whole = window.innerHeight - card.offsetHeight - below - 14;
    var most = stack.getBoundingClientRect().top - stack.closest("section").getBoundingClientRect().top + least;
    return Math.max(least, Math.min(whole, most));
  };
  stack.go = function (y, smooth) { window.scrollTo({ top: y, behavior: smooth && !calm ? "smooth" : "instant" }); };
  function visit(i, smooth) {
    for (var k = 0; k < tabs.length; k++) if (cardOf(tabs[k]) === i) { mark(tabs[k]); break; }
    open(i, true);
    // Its place in the layout: nothing that is still moving counts.
    for (var y = -stack.room(cards[i]), el = stack; el; el = el.offsetParent) y += el.offsetTop;
    stack.go(y, smooth);
  }
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#"]');
    if (!a || deck() || a.closest(".keys") || e.ctrlKey || e.metaKey || e.shiftKey) return;
    var i = ids.indexOf(a.getAttribute("href").slice(1));
    if (i < 0) return;
    e.preventDefault();
    e.stopPropagation();
    visit(i, true);
  }, true);
  window.addEventListener("hashchange", function () {
    var i = ids.indexOf(location.hash.slice(1));
    if (i >= 0 && !deck()) visit(i, false);
  });

  /* ---- start ----------------------------------------------------------------- */
  keys.setAttribute("role", "tablist");
  tabs.forEach(function (k) {
    k.setAttribute("role", "tab");
    k.setAttribute("aria-controls", k.getAttribute("href").slice(1));
  });
  var first = Math.max(0, ids.indexOf(location.hash.slice(1)));
  mark(tabs[tabs.map(cardOf).indexOf(first)]);
  open(first, true);
  stack.classList.add("is-one");
  if (first) {
    var moved = false, touch = function () { moved = true; };
    ["wheel", "touchstart", "keydown"].forEach(function (n) { window.addEventListener(n, touch, { once: true, passive: true }); });
    window.addEventListener("load", function () { if (!moved && !deck()) visit(first, false); });
  }

  // Once, when the keyboard is first seen, a hand runs over it, so everybody
  // knows that the keys go down.
  if (!calm && "IntersectionObserver" in window) {
    tabs.slice().sort(function (a, b) { return a.getAttribute("data-note") - b.getAttribute("data-note"); })
      .forEach(function (k, n) { k.style.setProperty("--k", n); });
    var eye = new IntersectionObserver(function (e) {
      if (!e[0].isIntersecting) return;
      eye.disconnect();
      keys.classList.add("is-wave");
      setTimeout(function () { keys.classList.remove("is-wave"); }, 1700);
    }, { threshold: 0.7 });
    var watch = function () { eye.observe(keys); };
    if (root.classList.contains("is-ready")) watch();
    else document.addEventListener("site:ready", watch, { once: true });      // not behind the loading screen
  }
})();
