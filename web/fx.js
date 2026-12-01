// Page motion, using Motion (motion.dev, the animation library behind Framer; vendor/motion-14.12.0.min.js, MIT).
// Everything here is decoration. If a student turns on "reduce motion", or the library doesn't load, each function
// still leaves the page in its final state, just without movement.
(function () {
  const M = window.Motion;
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  const still = () => !M || media.matches;
  const SPRING = { type: "spring", stiffness: 380, damping: 32, mass: 0.9 };
  const SOFT = { type: "spring", stiffness: 220, damping: 28 };

  const fx = {
    still,
    // A new page: its blocks rise into place one after another.
    page(root) {
      if (still() || !root) return;
      const items = [...root.querySelectorAll(":scope > *, [data-rise]")].filter((el) => el.offsetParent !== null).slice(0, 24);
      if (!items.length) return;
      M.animate(items, { opacity: [0, 1], y: [14, 0] }, { ...SOFT, delay: M.stagger(0.045) });
    },
    // Cards inside a long page appear as they scroll into view.
    reveal(root, selector) {
      if (still() || !root) return;
      root.querySelectorAll(selector).forEach((el) => {
        if (el.getBoundingClientRect().top < window.innerHeight) return;  // already on screen: page() handles it
        el.style.opacity = "0";
        M.inView(el, () => { M.animate(el, { opacity: [0, 1], y: [18, 0] }, SOFT); }, { margin: "0px 0px -40px 0px" });
      });
    },
    // The underline that slides between tabs.
    tabs(nav, instant = false) {
      const ink = nav && nav.querySelector(".tab-ink"), cur = nav && nav.querySelector('[aria-current="page"]');
      if (!ink) return;
      if (!cur) { ink.style.opacity = "0"; return; }
      const box = { x: cur.offsetLeft, width: cur.offsetWidth };
      if (still() || instant || ink.style.opacity !== "1") {
        Object.assign(ink.style, { transform: `translateX(${box.x}px)`, width: `${box.width}px`, opacity: "1" });
        return;
      }
      M.animate(ink, { x: box.x, width: box.width }, SPRING);
    },
    // A chat message pops in from below.
    msg(el) {
      if (still() || !el) return;
      M.animate(el, { opacity: [0, 1], y: [10, 0], scale: [0.98, 1] }, SPRING);
    },
    // The assistant panel slides in from the right.
    panel(el) {
      if (still() || !el) return;
      M.animate(el, { opacity: [0, 1], x: [28, 0] }, SPRING);
    },
    // A flashcard turns over.
    flip(el) {
      if (still() || !el) return;
      M.animate(el, { rotateY: [-80, 0], opacity: [0.4, 1] }, { type: "spring", stiffness: 300, damping: 24 });
    },
    // Big numbers count up.
    count(el) {
      if (!el) return;
      const to = Number(el.dataset.count), fmt = (v) => `${Math.round(v)}${el.dataset.suffix || ""}`;
      if (still() || !isFinite(to)) { el.textContent = fmt(to || 0); return; }
      M.animate(0, to, { duration: 0.9, ease: [0.2, 0.8, 0.2, 1], onUpdate: (v) => { el.textContent = fmt(v); } });
    },
    // Progress rings and bars fill from empty.
    ring(circle, fraction) {
      if (!circle) return;
      const len = 2 * Math.PI * Number(circle.getAttribute("r"));
      circle.style.strokeDasharray = `${len}`;
      const end = len * (1 - Math.max(0, Math.min(1, fraction)));
      if (still()) { circle.style.strokeDashoffset = `${end}`; return; }
      M.animate(circle, { strokeDashoffset: [len, end] }, { duration: 1.1, ease: [0.2, 0.8, 0.2, 1] });
    },
    bar(el) {
      if (still() || !el) return;
      M.animate(el, { scaleX: [0, 1] }, { duration: 0.8, ease: [0.2, 0.8, 0.2, 1] });
    },
    // Cards lift a little under the pointer and press in when clicked.
    lift(root) {
      if (still() || !root || !M.hover) return;
      root.querySelectorAll(".lift").forEach((el) => {
        if (el._lift) return;
        el._lift = true;
        M.hover(el, () => { M.animate(el, { y: -3 }, SPRING); return () => M.animate(el, { y: 0 }, SPRING); });
        M.press(el, () => { M.animate(el, { scale: 0.98 }, SPRING); return () => M.animate(el, { scale: 1 }, SPRING); });
      });
    },
  };
  window.fx = fx;
})();
