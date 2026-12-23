/* Top of the page: one photograph at a time turns into its edited version as a line sweeps across the card; the next
   photograph slides in from below. Drag the line to compare. */
(function () {
  const reel = document.getElementById("reel"), nav = document.getElementById("reel-nav");
  if (!reel) return;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // picture, what the photograph shows, what the edit did
  const SCENES = [
    ["egret", "Great Egret", "heavy rain added"],
    ["dandelion", "Common Dandelion", "flower turned blue"],
    ["beeeater", "Little Bee-eaters", "species swapped"],
    ["fox", "Red Fox", "moved to a forest"],
    ["parakeet", "Painted Featherflower", "parakeet added"],
  ];
  const REAL = 1400, SWEEP = 1700, FAKE = 1900, RISE = 900;

  const first = reel.querySelector(".shot"), line = reel.querySelector(".cmp-line"), button = nav.lastElementChild;
  function build(src, name, edit) {
    const shot = first.cloneNode(true), img = shot.querySelector("img");
    img.removeAttribute("src");
    img.dataset.src = src;
    img.alt = "";
    shot.setAttribute("aria-hidden", "true");
    shot.querySelector("b").textContent = name;
    if (edit) { shot.classList.add("fake"); shot.querySelector("span").textContent = "Edited: " + edit; }
    return reel.insertBefore(shot, line);
  }
  const shots = SCENES.map(([key, name, edit], n) => ({
    real: n ? build(`assets/hero/${key}_genuine.webp`, name) : first,
    fake: build(`assets/hero/${key}_edited.webp`, name, edit),
  }));
  const load = (shot) => {
    const img = shot.querySelector("img");
    if (img.dataset.src) { img.src = img.dataset.src; delete img.dataset.src; }
    return img.decode().catch(() => {});
  };

  let k = 0, pos = 0, coming = -1, run = 0, timer = 0, drag = false, seen = true, paused = false, moving = [];
  const wait = (ms) => new Promise((r) => { timer = setTimeout(r, ms); });
  const see = (shot, on) => { shot.style.visibility = on ? "visible" : "hidden"; };
  function place(p) {                                    // the line, in per cent of the width; the edit is left of it
    pos = p;
    reel.style.setProperty("--pos", p + "%");
    reel.classList.toggle("rest", p <= 0 || p >= 100);
    shots[k].fake.style.clipPath = `inset(0 ${100 - p}% 0 0)`;
    see(shots[k].fake, p > 0);
    see(shots[k].real, p < 100);
  }
  function show(n) {                                     // photograph n, real
    k = n; coming = -1;
    shots.forEach((s, i) => {
      s.real.style.zIndex = i === n ? 1 : 0; s.fake.style.zIndex = i === n ? 2 : 0;
      s.real.style.transform = s.fake.style.transform = "";
      see(s.real, i === n); see(s.fake, false);
    });
    place(0);
  }
  function scene(n) {                                    // a slow zoom out of the picture; the bar fills over the same time
    moving.forEach((a) => a.cancel());
    bars.forEach((b, i) => b.setAttribute("aria-current", String(i === n)));
    if (calm) return;
    const ms = RISE + REAL + SWEEP + FAKE;
    const zoom = (shot) => shot.querySelector("img").animate([{ transform: "scale(1.09)" }, { transform: "scale(1)" }], { duration: ms + RISE, fill: "both" });
    moving = [bars[n].firstChild.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], { duration: ms, fill: "both" }), zoom(shots[n].real), zoom(shots[n].fake)];
  }
  const freeze = (on) => moving.forEach((a) => { if (on) a.pause(); else if (a.playState === "paused") a.play(); });

  const soft = (x) => 0.5 - Math.cos(Math.PI * x) / 2, softer = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2);
  function ramp(ms, me, ease, draw) {                    // draw(0 ... 1)
    return new Promise((done) => {
      const t0 = performance.now();
      requestAnimationFrame(function step(t) {
        if (me !== run) return done(false);
        const x = Math.min(1, Math.max(0, t - t0) / ms);
        draw(ease(x));
        if (x < 1) requestAnimationFrame(step); else done(true);
      });
    });
  }
  function sweep(me) {
    const from = pos;
    return ramp((SWEEP * (100 - from)) / 100 || 1, me, soft, (e) => place(from + (100 - from) * e));
  }
  async function rise(n, me) {
    await load(shots[n].real);
    if (me !== run) return false;
    const up = shots[n].real, old = shots[k];
    if (!calm && n !== k) {
      coming = n;
      const slide = (e) => { up.style.transform = `translateY(${100 - 100 * e}%)`; old.real.style.transform = old.fake.style.transform = `translateY(${-20 * e}%)`; };
      reel.classList.add("rest");
      up.style.zIndex = 3; slide(0); see(up, true);
      scene(n);
      if (!(await ramp(RISE, me, softer, slide))) return false;
    } else scene(n);
    show(n);
    return true;
  }
  async function rest(ms, me) {                          // hold still; wait longer while nobody can see the card
    await wait(ms);
    while (me === run && (!seen || document.hidden)) { freeze(true); await wait(300); }
    if (me === run) freeze(false);
    return me === run;
  }
  async function play() {
    const me = ++run;
    freeze(false);
    while (me === run) {
      load(shots[k].fake); load(shots[(k + 1) % shots.length].real);
      if (pos <= 0 && !(await rest(REAL, me))) return;
      await load(shots[k].fake);
      if (pos < 100 && !(await sweep(me))) return;
      if (!(await rest(FAKE, me))) return;
      if (!(await rise((k + 1) % shots.length, me))) return;
    }
  }
  function hold() {
    run++;
    clearTimeout(timer);
    if (coming >= 0) show(coming);
  }

  const bars = SCENES.map(([, name], n) => {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("aria-label", name);
    b.appendChild(document.createElement("i"));
    b.addEventListener("click", () => { hold(); rise(n, run).then((ok) => { if (!ok) return; if (paused) freeze(true); else if (!calm) play(); }); });
    nav.insertBefore(b, button);
    return b;
  });
  button.addEventListener("click", () => {
    paused = !paused;
    button.setAttribute("aria-label", paused ? "Play" : "Pause");
    button.classList.toggle("paused", paused);
    if (paused) { hold(); freeze(true); } else play();
  });

  const follow = (e) => { const r = reel.getBoundingClientRect(); place(Math.max(0, Math.min(100, (100 * (e.clientX - r.left)) / r.width))); };
  reel.addEventListener("pointerdown", (e) => { hold(); freeze(true); drag = true; load(shots[k].fake); reel.setPointerCapture(e.pointerId); follow(e); });
  reel.addEventListener("pointermove", (e) => { if (drag) follow(e); });
  ["pointerup", "pointercancel"].forEach((t) => reel.addEventListener(t, () => { drag = false; if (!calm && !paused) { hold(); timer = setTimeout(play, 3500); } }));
  new IntersectionObserver((e) => { seen = e[0].isIntersecting; }).observe(reel);

  nav.hidden = false;
  button.hidden = calm;
  reel.classList.add("live");
  show(0);
  scene(0);
  load(shots[0].fake);
  if (!calm) play();
})();
