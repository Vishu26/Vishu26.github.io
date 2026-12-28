/* Hero: auto-playing drag-to-compare showcase of the five edit scenarios. Dragging pauses it. */
(function () {
  const c = document.getElementById("compare");
  if (!c) return;
  const under = document.getElementById("cmp-under");
  const top = document.getElementById("cmp-top-img");
  const scen = document.getElementById("cmp-scen");
  const cap = document.getElementById("cmp-cap");
  const A = "assets/hero/";
  const PAIRS = [
    { n: "species", tag: "species swap", cap: "Species swap \u2014 Little Bee-eaters become Blue-cheeked Bee-eaters (Qwen-Image-Edit Lightning)." },
    { n: "habitat", tag: "habitat swap", cap: "Habitat swap \u2014 a Mousehole Snake moved to a red sand desert." },
    { n: "weather", tag: "weather swap", cap: "Weather swap \u2014 fresh snow added around a Meadow Spittlebug." },
    { n: "trait", tag: "trait edit", cap: "Trait edit \u2014 the Red Roundhead\u2019s cap turned vivid purple." },
    { n: "insert", tag: "insertion", cap: "Insertion \u2014 a Styan\u2019s Bulbul added to a genuine forest photograph." },
    { n: "species2", tag: "species swap", cap: "Species swap \u2014 a Small Tortoiseshell becomes a Map butterfly." },
    { n: "trait2", tag: "trait edit", cap: "Trait edit \u2014 dark spiral bands added to an Eyed Cowrie." },
    { n: "insert2", tag: "insertion", cap: "Insertion \u2014 a Spinybacked Orbweaver added to a genuine moss photograph." },
  ];
  PAIRS.forEach((p) => { new Image().src = A + p.n + "_real.jpg"; new Image().src = A + p.n + "_fake.jpg"; });

  let cur = 0, gen = 0, resumeT = null, drag = false;
  const setPos = (p) => c.style.setProperty("--pos", p + "%");
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  function apply(i) {
    const p = PAIRS[i];
    under.src = A + p.n + "_fake.jpg";
    top.src = A + p.n + "_real.jpg";
    scen.textContent = p.tag;
    cap.textContent = p.cap;
  }

  function sweep(from, to, ms, g) {
    return new Promise((res) => {
      const t0 = performance.now();
      (function step(t) {
        if (g !== gen) return res(false);
        const k = Math.min(1, (t - t0) / ms);
        setPos(from + (to - from) * ease(k));
        if (k < 1) requestAnimationFrame(step); else res(true);
      })(t0);
    });
  }

  async function play(g) {
    while (g === gen) {
      apply(cur);
      setPos(93);
      c.style.opacity = 1;
      await sleep(650); if (g !== gen) return;
      if (!(await sweep(93, 7, 2300, g))) return;
      await sleep(1250); if (g !== gen) return;
      if (!(await sweep(7, 93, 1800, g))) return;
      await sleep(400); if (g !== gen) return;
      c.style.opacity = 0;
      await sleep(300); if (g !== gen) return;
      cur = (cur + 1) % PAIRS.length;
    }
  }

  const manual = (x) => {
    const r = c.getBoundingClientRect();
    setPos(Math.max(2, Math.min(98, (100 * (x - r.left)) / r.width)));
  };
  c.addEventListener("pointerdown", (e) => {
    gen++; clearTimeout(resumeT);
    c.style.opacity = 1; drag = true;
    c.setPointerCapture(e.pointerId); manual(e.clientX);
  });
  c.addEventListener("pointermove", (e) => { if (drag) manual(e.clientX); });
  ["pointerup", "pointercancel"].forEach((t) => c.addEventListener(t, () => {
    drag = false;
    clearTimeout(resumeT);
    resumeT = setTimeout(() => { cur = (cur + 1) % PAIRS.length; play(++gen); }, 4500);
  }));
  play(gen);
})();
