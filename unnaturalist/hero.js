/* Top of the page: seven species, each as a genuine photograph, a generated image, an edit and a false record.
   One line sweeps the whole mosaic from one state to the next. Dragging the line or choosing a state takes over. */
(function () {
  const stage = document.getElementById("stage"), steps = document.getElementById("steps");
  if (!stage) return;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // generator of the synthesized image, kind of edit, true value, false value of the record
  const TILES = {
    bee: ["FLUX.3", "Species swap", "Honey bee", "Bumble bee"],
    agaric: ["TaxaAdapter", "Insertion", "18 September", "15 March"],
    fox: ["SD3.5 Large", "Habitat swap", "Siberia", "Mexico"],
    butterfly: ["Nano Banana 3", "Trait edit", "7 May", "15 January"],
    egret: ["TreeAdapter", "Weather swap", "Costa Rica", "Siberia"],
    dandelion: ["GPT-Image 2.6", "Trait edit", "Dandelion", "Golden wattle"],
    kestrel: ["SD3.5 Large", "Weather swap", "Argentina", "Russia"],
  };
  const genuine = stage.querySelector(".layer"), line = stage.querySelector(".cmp-line");
  const layers = [genuine, ...["fake", "edit", "real"].map((kind, n) => {
    const layer = genuine.cloneNode(true);
    layer.setAttribute("aria-hidden", "true");
    layer.querySelectorAll("figure").forEach((f) => {
      const t = TILES[f.dataset.t], cap = document.createElement("figcaption");
      f.querySelector("img").src = `assets/hero/${f.dataset.t}_${kind}.webp`;
      if (n < 2) cap.textContent = t[n]; else cap.innerHTML = `<s>${t[2]}</s><b>${t[3]}</b>`;
      f.appendChild(cap);
    });
    stage.insertBefore(layer, line);
    return layer;
  })];

  const HOLD = 1900, SWEEP = 2700, buttons = Array.from(steps.querySelectorAll("button"));
  let left = 1, right = 0, pos = 0, run = 0, timer = 0, drag = false, seen = true;
  const wait = (ms) => new Promise((r) => { timer = setTimeout(r, ms); });
  function place(p) {
    pos = p;
    stage.style.setProperty("--pos", p + "%");
    stage.classList.toggle("rest", p <= 0 || p >= 100);
    layers[left].style.clipPath = `inset(0 ${100 - p}% 0 0)`;
  }
  function pair(a, b) {                                  // state a left of the line, state b right of it
    left = a; right = b;
    layers.forEach((l, i) => { l.style.zIndex = i === a ? 2 : i === b ? 1 : 0; l.style.clipPath = ""; l.style.visibility = i === a || i === b ? "visible" : "hidden"; });
  }
  const mark = (k, part) => buttons.forEach((b, i) => {
    b.setAttribute("aria-pressed", String(i === k));
    b.style.setProperty("--done", i === k ? part : 0);
  });
  function sweep(k, end, me) {                           // move the line to one side; state k is what then fills the mosaic
    return new Promise((done) => {
      const from = pos, t0 = performance.now(), ms = SWEEP * Math.abs(end - from) / 100 || 1;
      requestAnimationFrame(function step(t) {
        if (me !== run) return done(false);
        const x = Math.min(1, Math.max(0, t - t0) / ms), e = 0.5 - Math.cos(Math.PI * x) / 2;
        place(from + (end - from) * e);
        mark(k, e);
        if (x < 1) requestAnimationFrame(step); else done(true);
      });
    });
  }
  const now = () => (pos >= 50 ? left : right);
  function go(k, me) {                                   // the line returns from the side where it last stopped
    const from = now(), end = pos < 50 ? 100 : 0;
    if (from === k) return sweep(k, 100 - end, me);
    if (end) { pair(k, from); place(0); } else { pair(from, k); place(100); }
    if (calm) { place(end); mark(k, 1); return Promise.resolve(true); }
    return sweep(k, end, me);
  }
  async function play() {
    const me = ++run;
    if (pos > 0 && pos < 100) await sweep(now(), pos >= 50 ? 100 : 0, me);
    while (me === run) {
      await wait(HOLD);
      while (me === run && (!seen || document.hidden)) await wait(400);
      const k = (now() + 1) % 4;
      await Promise.all(Array.from(layers[k].querySelectorAll("img"), (i) => i.decode().catch(() => {})));
      if (me !== run) return;
      await go(k, me);
    }
  }
  const hold = () => { run++; clearTimeout(timer); };

  buttons.forEach((b, k) => b.addEventListener("click", () => { hold(); go(k, run); }));
  const follow = (e) => { const r = stage.getBoundingClientRect(); place(Math.max(0, Math.min(100, (100 * (e.clientX - r.left)) / r.width))); mark(now(), 1); };
  stage.addEventListener("pointerdown", (e) => { hold(); drag = true; stage.setPointerCapture(e.pointerId); follow(e); });
  stage.addEventListener("pointermove", (e) => { if (drag) follow(e); });
  ["pointerup", "pointercancel"].forEach((t) => stage.addEventListener(t, () => { drag = false; if (!calm) { hold(); timer = setTimeout(play, 4500); } }));
  new IntersectionObserver((e) => { seen = e[0].isIntersecting; }).observe(stage);

  steps.hidden = false;
  stage.classList.add("live");
  pair(1, 0);
  if (calm) { place(50); mark(1, 1); } else { place(0); mark(0, 1); play(); }
})();
