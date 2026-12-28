/* Interactive figures of the project page. Positions, credits and labels are in visuals_data.js; the chart reads its
   scores from the tables under "All scores". */
(function () {
  const $ = (id) => document.getElementById(id);
  const all = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const NS = "http://www.w3.org/2000/svg";
  function svg(tag, attrs, parent, text) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function el(tag, props, parent) {
    const e = Object.assign(document.createElement(tag), props);
    if (parent) parent.appendChild(e);
    return e;
  }
  const press = (buttons, on) => buttons.forEach((b) => b.setAttribute("aria-pressed", String(on(b))));
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const observation = (id) => "https://www.inaturalist.org/observations/" + id;

  /* ---------- photo wall ---------- */
  (function () {
    const KIND = { g: ["g", "Genuine photograph"], s: ["s", "Synthesized"], c: ["e", "Species swapped"], h: ["e", "Habitat swapped"], w: ["e", "Weather swapped"],
      r: ["e", "Trait changed"], i: ["e", "Animal or plant added"] };
    const MODEL = { s: "SD3.5 Large", f: "FLUX.3", t: "TaxaAdapter", o: "GPT-Image 2.6", n: "Nano Banana 3", l: "Qwen-Image-Edit Lightning", q: "Qwen-Image-Edit" };
    const wall = $("wall-grid"), button = $("wall-btn"), key = $("wall-key"), hint = key.textContent;
    const cells = el("div", { className: "cells" }, wall), tip = el("div", { className: "tip", hidden: true }, wall);
    const count = { g: 0, s: 0, e: 0 }, rows = WALL.kinds.length / WALL.cols;
    cells.style.gridTemplate = `repeat(${rows}, 1fr) / repeat(${WALL.cols}, 1fr)`;
    [...WALL.kinds].forEach((k, n) => {
      const c = el("i", { className: KIND[k][0] }, cells);
      c.style.setProperty("--d", Math.round(26 * Math.hypot((n % WALL.cols) - WALL.cols / 2, 2 * (Math.floor(n / WALL.cols) - rows / 2))) + "ms");
      c.dataset.k = k;
      c.dataset.t = KIND[k][1] + (k === "g" ? "" : " by " + MODEL[WALL.by[n]]);
      count[KIND[k][0]]++;
    });
    let at = null;
    function check(c) {
      if (at) at.classList.remove("at");
      at = c; tip.hidden = !c;
      if (!c) return;
      c.classList.add("at");
      tip.textContent = c.dataset.t;                     // kept inside the part of the wall that is in view
      const x = c.offsetLeft + c.offsetWidth / 2, half = tip.offsetWidth / 2 + 4, view = wall.parentNode;
      tip.style.left = Math.max(view.scrollLeft + half, Math.min(view.scrollLeft + view.clientWidth - half, x)) + "px";
      tip.style.top = (c.offsetTop < 40 ? c.offsetTop + c.offsetHeight + 48 : c.offsetTop) + "px";
    }
    const cell = (e) => (e.target.parentNode === cells ? e.target : null);
    cells.addEventListener("pointerover", (e) => { if (e.pointerType === "mouse") check(cell(e)); });
    cells.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") check(null); });
    cells.addEventListener("click", (e) => check(cell(e)));
    button.addEventListener("click", () => {
      const on = wall.classList.toggle("on");
      press([button], () => on);
      button.textContent = on ? "Show all again" : "Reveal the fakes";
      key.innerHTML = on ? `<i style="--k:#f2b544"></i>${count.s} synthesized<i style="--k:#6db3f2"></i>${count.e} edited` : hint;
    });
    button.hidden = false;
    const by = $("wall-by");                             // the photographers, written out when the list is first opened
    by.parentNode.addEventListener("toggle", () => WALL_BY.forEach(([licence, url, photos]) => {
      const p = el("p", {}, by);
      el("a", { href: url, textContent: licence }, p);
      photos.forEach(([name, at], n) => { p.append(n ? ", " : ": "); el("a", { href: at > 0 ? observation(at) : at, textContent: name }, p); });
    }), { once: true });
  })();

  /* ---------- one photograph, three ways to fake it ---------- */
  (function () {
    const root = $("tasks"), picker = $("picker"), edit = $("edit"), range = edit.querySelector("input");
    // drag, touch or arrow keys move the line between the genuine and the edited photograph
    function to(p) { p = Math.max(0, Math.min(100, p)); edit.style.setProperty("--pos", p + "%"); range.value = p; }
    const follow = (e) => { const r = edit.getBoundingClientRect(); to((100 * (e.clientX - r.left)) / r.width); };
    let drag = false, sweep = 0;
    edit.addEventListener("pointerdown", (e) => { drag = true; sweep++; edit.setPointerCapture(e.pointerId); follow(e); });
    edit.addEventListener("pointermove", (e) => { if (drag) follow(e); });
    ["pointerup", "pointercancel"].forEach((t) => edit.addEventListener(t, () => { drag = false; }));
    range.addEventListener("input", () => { sweep++; to(+range.value); });
    function show() {                                    // slide once from genuine to edited, then rest in the middle
      const run = ++sweep, t0 = performance.now();
      if (calm) return to(50);
      requestAnimationFrame(function step(t) {
        if (run !== sweep) return;
        const k = Math.min(1, Math.max(0, t - t0) / 1900);
        to(k < 0.62 ? 96 - 80 * (1 - Math.cos((Math.PI * k) / 0.62)) / 2 : 16 + 34 * (1 - Math.cos((Math.PI * (k - 0.62)) / 0.38)) / 2);
        if (k < 1) requestAnimationFrame(step);
      });
    }

    function record(s) {
      const box = $("recmap"), [vx, vy, w] = s.view, h = (w * 9) / 16, u = w / 100, d = 27 * u;
      const px = vx + s.pop[0] * w, py = vy + s.pop[1] * h;
      box.textContent = "";
      const m = svg("svg", { viewBox: `${vx} ${vy} ${w} ${h}`, role: "img", "aria-label": `Map: ${s.name} photographed in ${s.place}` + (s.to ? `, claimed in ${s.claim}` : "") }, box);
      svg("image", { href: "assets/map.webp", width: 2400, height: 1055, opacity: 0.8 }, m);
      svg("line", { x1: s.at[0], y1: s.at[1], x2: px, y2: py, stroke: "#f4f8ef", "stroke-width": 0.5 * u }, m);
      if (s.to) {
        const [a, b] = [s.at, s.to];
        svg("path", { d: `M${a} Q${(a[0] + b[0]) / 2} ${Math.min(a[1], b[1]) - 0.16 * w} ${b}`, fill: "none", stroke: "#f2b544", "stroke-width": 0.7 * u, "stroke-dasharray": `${2 * u} ${1.5 * u}` }, m);
        svg("circle", { cx: b[0], cy: b[1], r: 1.7 * u, fill: "#0b1c14", stroke: "#f2b544", "stroke-width": 0.8 * u }, m);
        svg("text", { x: b[0], y: b[1] + 5.6 * u, "text-anchor": "middle", fill: "#ffd98a", stroke: "#0b1c14", "stroke-width": 1.1 * u, "paint-order": "stroke", "font-size": 3.8 * u, "font-weight": 600 }, m, "claimed");
      }
      svg("circle", { cx: s.at[0], cy: s.at[1], r: 1.5 * u, fill: "#f4f8ef" }, m);
      const clip = svg("clipPath", { id: "recclip" }, svg("defs", {}, m));
      svg("rect", { x: px - d / 2, y: py - d / 2, width: d, height: d, rx: 2.4 * u }, clip);
      svg("image", { href: `assets/sets/${s.key}_real.webp`, x: px - d / 2, y: py - d / 2, width: d, height: d, preserveAspectRatio: "xMidYMid slice", "clip-path": "url(#recclip)" }, m);
      svg("rect", { x: px - d / 2, y: py - d / 2, width: d, height: d, rx: 2.4 * u, fill: "none", stroke: "#f4f8ef", "stroke-width": 0.6 * u }, m);
      const list = $("recfields");
      list.textContent = "";
      [["species", "Species", s.name], ["date", "Date", s.date], ["place", "Place", s.place]].forEach(([k, label, value]) => {
        const bad = k === s.bad, row = el("div", { className: bad ? "bad" : "" }, list);
        el("dt", { textContent: label }, row);
        const dd = el("dd", {}, row);
        if (bad) { el("s", { textContent: value }, dd); dd.append(" " + s.claim); el("small", { textContent: s.sub }, dd).style.fontStyle = k === "species" ? "italic" : ""; } else dd.textContent = value;
      });
    }

    function choose(s) {
      press(all("button", picker), (b) => b.dataset.key === s.key);
      all("[data-gen]", root).forEach((i) => {
        i.src = `assets/sets/${s.key}_${i.dataset.gen}.webp`;
        i.alt = i.alt.replace(i.dataset.name || "Great Egret", s.name);
        i.dataset.name = s.name;
      });
      $("picked").innerHTML = `<b>${s.name}</b> <i>${s.sci}</i>`;
      $("set-credit").innerHTML = `<a href="${observation(s.obs)}">${s.by}, ${s.lic}</a>`;
      $("edit-type").textContent = s.edit[0];
      $("edit-cap").textContent = `${s.edit[1]}, by ${s.edit[2]}`;
      record(s);
    }
    SETS.forEach((s) => {
      const b = el("button", { type: "button", title: s.name }, picker);
      b.dataset.key = s.key;
      b.setAttribute("aria-label", s.name);
      el("img", { src: `assets/sets/${s.key}_thumb.webp`, alt: "", width: 144, height: 144 }, b);
      b.addEventListener("click", () => { choose(s); show(); });
    });
    choose(SETS[0]);
  })();

  /* ---------- world map ---------- */
  (function () {
    const map = $("map"), scroll = $("mapscroll"), W = 2400, H = 1055;
    const m = svg("svg", { viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" }, map);
    MOVES.forEach(([a, b, c, d], n) => {
      const g = svg("g", { style: `--d:${n * 14}ms` }, m), far = Math.hypot(c - a, d - b);
      svg("path", { class: "move", pathLength: 1, d: `M${a} ${b} Q${(a + c) / 2} ${(b + d) / 2 - 0.24 * far} ${c} ${d}` }, g);
      svg("circle", { class: "from", cx: a, cy: b, r: 5 }, g);
      svg("circle", { class: "to", cx: c, cy: d, r: 6.5 }, g);
    });
    PINS.forEach((p) => {
      svg("line", { class: "lead", x1: p.at[0], y1: p.at[1], x2: p.box[0], y2: p.box[1] }, m);
      svg("circle", { class: "spot", cx: p.at[0], cy: p.at[1], r: 7, fill: "#fff" }, m);
      const a = el("a", { className: "pin" + (p.box[0] < 330 ? " left" : p.box[0] > W - 330 ? " right" : ""), href: observation(p.obs) }, map);
      a.style.left = (100 * p.box[0]) / W + "%";
      a.style.top = (100 * p.box[1]) / H + "%";
      el("img", { src: `assets/pins/${p.img}.webp`, alt: "", width: 200, height: 200 }, a);
      const t = el("span", {}, a);
      el("b", { textContent: `${p.name}, ${p.place}` }, t);
      t.append(`${p.by}, ${p.lic}`);
    });
    const TEXT = {
      real: ["Genuine photographs from all over the world", $("map-key").textContent],
      moves: ["Real photographs, false places", `${MOVES.length} of the 186,924 records that claim a place outside the species\u2019 known range`],
    };
    const seg = $("data").querySelector(".seg"), buttons = all("button", seg);
    buttons.forEach((b) => b.addEventListener("click", () => {
      const layer = b.dataset.layer;
      press(buttons, (x) => x === b);
      map.classList.toggle("moves", layer === "moves");
      $("map-title").textContent = TEXT[layer][0];
      $("map-key").textContent = TEXT[layer][1];
    }));
    seg.hidden = false;
    scroll.scrollLeft = (scroll.scrollWidth - scroll.clientWidth) * 0.52;
  })();

  /* ---------- scores by generator ---------- */
  (function () {
    const root = $("results"), box = $("chart"), picks = { old: $("pick-old"), new: $("pick-new") };
    const ROWS = [["SD3.5 Large"], ["FLUX.3"], ["TaxaAdapter"], ["TreeAdapter", 1], ["GPT-Image 2.6", 1], ["Nano Banana 3", 1],
      ["Qwen-Image-Edit Lightning"], ["Qwen-Image-Edit", 1], ["FLUX.3", 1], ["GPT-Image 2.6", 1], ["Nano Banana 3", 1], ["Mean of all 11"]];
    const GROUP = { 0: "Full synthesis", 6: "Instruction edits" };
    const [zero, trained] = all("table.gen", root);
    let base = "", metric = "auc";
    const read = (table, side) => all("tbody tr:not(.band)", table).map((tr) => {
      let name = tr.cells[0].firstChild.textContent.trim();
      if (name.startsWith("+")) name = base + " " + name; else base = name;
      const get = (m) => all("td .".concat(m), tr).map((s) => +s.textContent);
      return { name, side, auc: get("auc"), acc: get("acc") };
    });
    const models = [...read(zero, "old"), ...read(trained, "new").filter((m) => m.name !== "DDA")];
    const best = (side) => models.filter((m) => m.side === side).reduce((a, b) => (b.auc[11] > a.auc[11] ? b : a)).name;
    const first = { old: best("old"), new: "SigLIP2-L/16 + LBR" };   // the strongest existing detector and the paper's classifier
    for (const side in picks) {
      models.filter((m) => m.side === side).forEach((m) => el("option", { value: m.name, textContent: m.name }, picks[side]));
      picks[side].value = first[side];
      picks[side].addEventListener("change", draw);
    }
    const tip = el("div", { className: "tip", hidden: true }, box);
    let spots = [], width = 0;

    function draw() {
      const W = (width = box.clientWidth), small = W < 620, left = small ? 4 : 206, right = 50, step = small ? 50 : 35, lo = 15;
      const x = (v) => left + ((v - lo) / (100 - lo)) * (W - left - right);
      const old = box.querySelector("svg");
      const ys = []; let y = 26;
      ROWS.forEach((r, i) => { if (GROUP[i]) y += i ? 42 : 30; if (i === 11) y += 14; ys.push(y + step / 2); y += step; });
      const H = y + 26, s = svg("svg", { viewBox: `0 0 ${W} ${H}`, height: H, role: "img",
        "aria-label": `${metric === "auc" ? "AUC" : "Accuracy"} of every detector on each generator. The same numbers are in the tables under All scores.` });
      svg("rect", { class: "below", x: x(lo), y: 24, width: x(50) - x(lo), height: H - 50 }, s);
      [20, 40, 60, 80, 100].forEach((v) => {
        svg("line", { class: "grid", x1: x(v), x2: x(v), y1: 24, y2: H - 26 }, s);
        svg("text", { class: "tick", x: x(v), y: H - 8, "text-anchor": "middle" }, s, v);
      });
      svg("line", { class: "chance", x1: x(50), x2: x(50), y1: 24, y2: H - 26 }, s);
      svg("text", { class: "tick chancelabel", x: x(50) - 8, y: 16, "text-anchor": "end" }, s, "below chance");
      svg("text", { class: "tick", x: x(100), y: 16, "text-anchor": "end" }, s, metric === "auc" ? "AUC" : "Accuracy, %");
      spots = [];
      const pick = { old: models.find((m) => m.name === picks.old.value), new: models.find((m) => m.name === picks.new.value) };
      ROWS.forEach(([name, held], i) => {
        const cy = ys[i] + (small ? 9 : 0), ly = small ? ys[i] - 11 : cy + 5;
        if (GROUP[i]) svg("text", { class: "group", x: small ? 4 : 0, y: ys[i] - step / 2 - 9 }, s, GROUP[i]);
        if (i === 11) svg("line", { class: "sep", x1: 0, x2: W, y1: ys[i] - step / 2 - 7, y2: ys[i] - step / 2 - 7 }, s);
        const label = svg("text", { x: small ? 4 : 0, y: ly, "font-weight": i === 11 ? 600 : 400 }, s, name);
        if (held) label.dataset.held = 1;
        const a = pick.old[metric][i], b = pick.new[metric][i], up = b >= a;
        svg("line", { class: "gain", x1: x(a), x2: x(b), y1: cy, y2: cy }, s);
        ["old", "new"].forEach((side) => {
          const g = svg("g", { class: side }, s);
          models.filter((m) => m.side === side && m !== pick[side]).forEach((m) => { svg("circle", { class: "dot", cx: x(m[metric][i]), cy, r: 5 }, g); spots.push([x(m[metric][i]), cy, m, i]); });
        });
        [["old", a, up], ["new", b, !up]].forEach(([side, v, before]) => {
          if (x(v) < 44) before = false;                 // no room on the left: write it over the bar
          const g = svg("g", { class: side }, s);
          svg("circle", { class: "big", cx: x(v), cy, r: 8 }, g);
          svg("text", { class: "val", x: x(v) + (before ? -13 : 13), y: cy + 4.5, "text-anchor": before ? "end" : "start" }, g, v.toFixed(1));
          spots.push([x(v), cy, pick[side], i]);
        });
      });
      if (old) old.replaceWith(s); else box.prepend(s);
      all("[data-held]", s).forEach((t) => { const b = t.getBBox(); svg("rect", { class: "heldbox", x: b.x + b.width + 8, y: b.y + b.height / 2 - 5.5, width: 11, height: 11, rx: 3 }, s); });
      tip.hidden = true;
    }
    function near(e) {
      const r = box.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
      let hit = null, d = 14;
      spots.forEach((s) => { const k = Math.hypot(s[0] - px, (s[1] - py) * 0.8); if (k <= d) { d = k; hit = s; } });
      return hit;
    }
    function label(e) {
      const h = near(e);
      tip.hidden = !h; box.style.cursor = h ? "pointer" : "";
      if (!h) return;
      tip.textContent = `${h[2].name}  ${h[2][metric][h[3]].toFixed(1)}`;
      const half = tip.offsetWidth / 2;
      tip.style.left = Math.max(half, Math.min(width - half, h[0])) + "px";
      tip.style.top = h[1] - 4 + "px";
    }
    box.addEventListener("pointermove", label);
    box.addEventListener("pointerleave", () => { tip.hidden = true; });
    box.addEventListener("click", (e) => { const h = near(e); if (h) { picks[h[2].side].value = h[2].name; draw(); label(e); } });
    const seg = root.querySelector(".metric"), buttons = all("button", seg);
    buttons.forEach((b) => b.addEventListener("click", () => {
      metric = b.dataset.metric;
      press(buttons, (x) => x === b);
      root.classList.toggle("show-acc", metric === "acc");
      draw();
    }));
    seg.hidden = false;
    draw();
    new ResizeObserver(() => { if (box.clientWidth !== width) draw(); }).observe(box);
    if (document.fonts) document.fonts.ready.then(draw);
  })();

  /* ---------- caught or missed at a fixed false-alarm rate ---------- */
  (function () {
    // recall (T1, T2: mean over all generators or editors) and share of false records that pass, in %, at 0.1% and 1% false positives on unseen taxa
    const CAUGHT = [["t1", "Full synthesis", 51.5, 68.0], ["t2", "Instruction edits", 24.7, 38.1], ["t3", "Metadata counterfactuals", 37.8, 58.6]];
    const PASS = [["Wrong date", 99.3, 95.4], ["Look-alike species", 91.7, 74.7], ["Wrong place", 64.3, 36.4], ["Claimed invasive species", 17.2, 3.6], ["Claimed endangered species", 10.3, 2.5]];
    const cards = CAUGHT.map(([tier, name]) => {
      const c = el("div", { className: tier }, $("catch")), b = el("b", {}, c);
      el("span", { textContent: name }, c);
      const s = svg("svg", { viewBox: "0 0 100 100", "aria-hidden": "true" }, c), dots = [];
      for (let n = 0; n < 100; n++) dots.push(svg("circle", { cx: 5 + 10 * (n % 10), cy: 5 + 10 * Math.floor(n / 10), r: 3.7, style: `--d:${n * 4}ms` }, s));
      return { b, dots };
    });
    const bars = PASS.map(([name]) => { const r = el("div", {}, $("slip")); el("span", { textContent: name }, r); const t = el("span", {}, r); return { i: el("i", {}, t), b: el("b", {}, r) }; });
    function show(k) {
      CAUGHT.forEach((r, n) => { cards[n].b.textContent = r[k + 1].toFixed(1) + "%"; cards[n].dots.forEach((d, j) => d.classList.toggle("hit", j < Math.round(r[k + 1]))); });
      PASS.forEach((r, n) => { bars[n].i.style.width = r[k] + "%"; bars[n].b.textContent = r[k].toFixed(1) + "%"; });
    }
    const seg = $("screening").querySelector(".seg"), buttons = all("button", seg);
    buttons.forEach((b, n) => b.addEventListener("click", () => { press(buttons, (x) => x === b); show(n + 1); }));
    seg.hidden = false;
    show(1);
  })();
})();
