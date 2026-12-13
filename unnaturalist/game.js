/* Real-or-fake guessing game. Items and answers in game_data.js (GAME_ITEMS). */
(function () {
  const img = document.getElementById("game-img");
  const bReal = document.getElementById("btn-real");
  const bFake = document.getElementById("btn-fake");
  const bNext = document.getElementById("btn-next");
  const prog = document.getElementById("game-progress");
  const fb = document.getElementById("game-feedback");
  const endBox = document.getElementById("game-end");
  const playBox = document.getElementById("game-play");
  const endText = document.getElementById("game-end-text");
  const bAgain = document.getElementById("btn-again");

  let order = [], idx = 0, score = 0, results = [];

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function dots() {
    prog.innerHTML = "";
    for (let i = 0; i < order.length; i++) {
      const s = document.createElement("span");
      if (i === idx && results[i] === undefined) s.className = "cur";
      else if (results[i] === true) s.className = "ok";
      else if (results[i] === false) s.className = "bad";
      prog.appendChild(s);
    }
  }

  function start() {
    order = shuffle(GAME_ITEMS.slice());
    idx = 0; score = 0; results = [];
    endBox.style.display = "none";
    playBox.style.display = "block";
    show();
  }

  function show() {
    const it = order[idx];
    img.src = it.src;
    dots();
    fb.textContent = " ";
    fb.className = "game-fb";
    bReal.disabled = false; bFake.disabled = false;
    bNext.style.visibility = "hidden";
  }

  function guess(saidFake) {
    const it = order[idx];
    const right = saidFake === it.fake;
    if (right) score++;
    results[idx] = right;
    dots();
    fb.textContent = (right ? "Correct" : "Wrong") + " — " + it.label + ".";
    fb.className = "game-fb " + (right ? "ok" : "bad");
    bReal.disabled = true; bFake.disabled = true;
    bNext.style.visibility = "visible";
    bNext.textContent = idx + 1 < order.length ? "Next →" : "See score";
  }

  function next() {
    if (idx + 1 < order.length) { idx++; show(); return; }
    playBox.style.display = "none";
    endBox.style.display = "block";
    const pct = Math.round(100 * score / order.length);
    endText.textContent = "You got " + score + " of " + order.length + " (" + pct +
      "%). A classifier trained on UnNat scores 96.9% on full synthesis and 83.9% on edits.";
  }

  bReal.addEventListener("click", () => guess(false));
  bFake.addEventListener("click", () => guess(true));
  bNext.addEventListener("click", next);
  bAgain.addEventListener("click", start);
  start();
})();
