import { places, getCampus } from "./data.js";
import { mapLayer, paintMap, campusMapView, zoomMapView, mapHit, nearbyPlace } from "./map.js";
import { createMinimap } from "./minimap.js";
import { garageSites } from "./garage.js";
import { setTerrain } from "./geometry.js";
import { Ambience } from "./sound.js";
import { watchCampusConditions, campusTime } from "./weather.js";
import { username, guestName } from "./multiplayer.js";
import { campusTab } from "./campus-tab.js";
import { nearbyChat } from "./chat-panel.js";
const $ = (s) => document.querySelector(s),
  dialog = $("#modal"),
  content = $("#dialog-content"),
  view = $("#viewport"),
  still = $("#still");
const ambience = new Ambience();
const tab = campusTab();
const otherTabMessage = "Campus is open in another tab. Close it or leave the game there, then press Play here.";
let pageActive = true;
function preference(key, fallback) {
  try { return localStorage.getItem("washu."+key) || fallback; }
  catch { return fallback; }
}
function remember(key,value) {
  try { localStorage.setItem("washu."+key,value); } catch { /* Private browsing. */ }
}
let student = preference("student","male") === "female" ? "female" : "male";
const nameField = $("#username"), guest = guestName();
nameField.value = username(preference("username", ""));
nameField.placeholder = guest;
let perspective = "third";
let world,
  boot,
  layer,
  minimap,
  playing = false,
  selected = 0,
  conditions,
  bike = false,
  position = null,
  heading = 0,
  mapChoice = null,
  arrival = null,
  deck = null,
  wantsPlay = false,
  menu = "",
  hintTimer,
  bootError = null;
let readyMap;
const chat = nearbyChat($("#nearby-chat"), {
  send:text => world?.sendChat(text) ?? "offline",
  onOpen:() => world?.beginChat(),
  returnFocus:() => view.focus({preventScroll:true}),
});
function loadMap() {
  return readyMap ??= getCampus().then(data=>{
    setTerrain(data.terrain);
    layer=mapLayer(data,garageSites(data));
    minimap=createMinimap($("#mini-map"),layer);
    return layer;
  });
}
function choose(i) {
  selected = (i + places.length) % places.length;
  const p = places[selected];
  $("#pick-place").textContent = p.name;
  still.src = `assets/locations/${p.id}.webp`;
  still.alt = p.alt;
  if (world && tab.session) {
    if (playing) {
      world.teleport(p);
      hint(p.name);
    } else world.preview(p);
  }
  return p;
}
function hint(text) {
  clearTimeout(hintTimer);
  $("#walk-hint").textContent = text;
  hintTimer = setTimeout(() => ($("#walk-hint").textContent = ""), 5200);
}
function onPosition(p,yaw,state={}) {
  const previousDeck=deck;position=p;heading=yaw;deck=state.deck??null;
  const button=$("#interact"), action=state.action||'';
  if(button.firstElementChild.textContent!==action)button.firstElementChild.textContent=action;
  if(button.hidden!==!action)button.hidden=!action;
  const name=state.location||(layer&&nearbyPlace(layer.entries,p,arrival)?.name)||'Danforth Campus';
  const label=$("#current-place");
  if(label.textContent!==name)label.textContent=name;
  if(conditions && previousDeck!==deck)ambience.mix(deck==null?(conditions.report?.mode||'unknown'):'garage',conditions.solar.altitude);
}
function onView(x,z,yaw,facing,level) {
  if(!playing && !wantsPlay)return;
  if(position){position[0]=x;position[1]=z;}
  heading=facing;
  minimap?.(x,z,yaw,facing,level);
}
function updateConditions(value) {
  conditions = value;
  const { now, solar, report, stale, loading } = value;
  $("#campus-time").textContent = campusTime(now);
  $("#campus-time").dateTime = now.toISOString();
  const status = $("#campus-weather");
  if (report) {
    const temp =
      report.temperature === null
        ? ""
        : `${Math.round((report.temperature * 9) / 5 + 32)}°F · `;
    status.textContent = `${temp}${report.description}${stale ? " · Last report " + campusTime(report.observedAt) : ""}`;
    status.title = `National Weather Service · ${report.station} · Observed ${campusTime(report.observedAt)}`;
  } else {
    status.textContent = loading ? "Checking weather…" : "Weather unavailable";
    status.title =
      "St. Louis area weather observations from the National Weather Service";
  }
  world?.setConditions(value);
  ambience.mix(deck==null?(report?.mode || "unknown"):"garage", solar.altitude);
  still.style.filter = `brightness(${Math.max(0.12, Math.min(1, (solar.altitude + 9) / 17))})`;
}
function loadStatus(text, loading = false) {
  $("#load-status").textContent = text;
  $("#load-feedback").toggleAttribute("data-loading", loading);
}
// Let the browser paint the loading indicator before submitting the first WebGL frame.
const afterPaint = () => new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
function loadFailed(error) {
  bootError = error;
  loadStatus("Campus couldn’t load. Reload to try again.");
  console.error("Campus renderer:", error);
}
function bootWorld() {
  if (boot) return boot;
  bootError = null;
  loadMap().catch(() => {});
  loadStatus("Loading campus…", true);
  boot = import("./world.js")
    .then((m) =>
      m.createWorld(view, onPosition, () => {
        chat.reset();
        tab.release();
        playing = false;
        wantsPlay = false;
        document.body.classList.remove("playing");
        $("#title-screen").hidden = $("#home-foot").hidden = false;
        $("#hud").hidden = true;
        still.classList.remove("ready");
        openMenu("graphics");
      },onView, text => { $("#online-status").textContent = text; },chat.message),
    )
    .then(async (w) => {
      await afterPaint();
      w.selectStudent(student);
      w.setConditions(conditions);
      if (!pageActive || !tab.session) w.stop();
      else if (!wantsPlay) {
        w.preview(places[selected], { renderNow: true });
        if (dialog.open) w.pause(true);
        still.classList.add("ready");
        loadStatus("");
      }
      world = w;
      return w;
    })
    .catch((e) => {
      boot = null;
      tab.release();
      loadFailed(e);
      return null;
    });
  return boot;
}
async function play(startAt) {
  if (wantsPlay || playing) return;
  wantsPlay = true;
  const chosenName = username(nameField.value);
  nameField.value = chosenName;
  remember("username", chosenName);
  $("#play").disabled = true;
  try {
    const session = await tab.acquire();
    if (!pageActive) return;
    if (!session) { loadStatus(otherTabMessage); return; }
    const fromPreview = Boolean(world);
    const ready = bootWorld();
    loadStatus("Opening campus…", true);
    const w = await ready;
    if (!pageActive) return;
    if (!w) { openMenu("graphics"); return; }
    if (session !== tab.session) return;
    if (fromPreview) {
      w.pause(true);
      await afterPaint();
      if (session !== tab.session) return;
    }
    closeMenu();
    setPerspective("third");
    w.start(startAt?.pos ? startAt : places[selected], { renderNow: true, username: chosenName || guest, online: session.online });
    still.classList.add("ready");
    playing = true;
    $("#title-screen").hidden = $("#home-foot").hidden = true;
    $("#hud").hidden = false;
    document.body.classList.add("playing");
    loadStatus("");
    hint(
      matchMedia("(pointer: coarse)").matches
        ? "Use the left stick to move and turn. Tap Jump to hop."
        : "WASD to move and turn · Space to jump · C to crouch · T for camera",
    );
  } catch (error) {
    world?.stop();
    tab.release();
    loadFailed(error);
    openMenu("graphics");
  } finally {
    wantsPlay = false;
    $("#play").disabled = false;
  }
}
function title() {
  chat.reset();
  closeMenu();
  playing = false;
  document.body.classList.remove("playing");
  $("#title-screen").hidden = $("#home-foot").hidden = false;
  $("#hud").hidden = true;
  deck=null;
  if(conditions)ambience.mix(conditions.report?.mode||"unknown",conditions.solar.altitude);
  world?.stop();
  still.classList.remove("ready");
  tab.release();
  loadStatus("");
  $("#play").focus({ preventScroll: true });
}
function togglePace() {
  bike = world.pace(!bike);
  $("#pace span").textContent = bike ? "Bike" : "Walk";
  $("#pace").title = bike ? "Switch to walking (B)" : "Switch to cycling (B)";
  view.focus({ preventScroll: true });
}
function setPerspective(value) {
  perspective = value;
  world?.setPerspective(value);
  document.body.classList.toggle("first-person",value === "first");
  $("#perspective span").textContent = value === "first" ? "First person" : "Third person";
}
function togglePerspective() {
  setPerspective(perspective === "first" ? "third" : "first");
  view.focus({preventScroll:true});
}
async function sound() {
  try {
    const on = await ambience.toggle();
    $("#sound span").textContent = on ? "Sound on" : "Sound off";
    $("#sound").setAttribute("aria-pressed", String(on));
    if (menu === "controls") controlsMenu();
  } catch (e) {
    $("#load-status").textContent = e.message;
  }
}
function closeMenu() {
  if (!dialog.open) return;
  dialog.close();
  resumeFromMenu();
}
function resumeFromMenu() {
  if (dialog.open || !menu) return;
  menu = "";
  world?.pause(false);
  if (playing) view.focus({ preventScroll: true });
}
dialog.addEventListener("close",resumeFromMenu);
dialog.addEventListener("click", (e) => {
  if (e.target === dialog) {
    const r = dialog.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      closeMenu();
  }
});
function openMenu(kind) {
  chat.close(false);
  menu = kind;
  dialog.classList.toggle("map-dialog", kind === "map");
  $("#dialog-title").textContent = {
    map: "Campus map",
    controls: "Controls",
    student: "Choose student",
    credits: "Credits",
    locations: "Starting location",
    graphics: "Campus unavailable",
  }[kind];
  if (!dialog.open) {
    world?.pause(true);
    dialog.showModal();
  }
  if (kind === "locations") locationMenu();
  if (kind === "student") studentMenu();
  if (kind === "map") {
    mapChoice = null;
    showMap();
  }
  if (kind === "controls") controlsMenu();
  if (kind === "credits") creditsMenu();
  if (kind === "graphics") {
    content.innerHTML =
      '<p>The 3D campus needs WebGL and the local campus assets. Use a browser with graphics acceleration enabled, then reload the simulator.</p><button class="map-submit" id="retry">Reload simulator</button>';
    if (bootError && /fetch|load|404/i.test(String(bootError))) {
      content.querySelector("p").textContent =
        "A campus asset could not load. Check that the local preview server is running and reload the simulator.";
    }
    $("#retry").onclick = () => location.reload();
  }
}
function studentMenu() {
  const portraits = [
    ["male", "Student with hood up"],
    ["female", "Student with hood down"],
  ];
  content.innerHTML = `<fieldset class="student-options"><legend class="sr-only">Student in WashU hoodie</legend>
    ${portraits.map(([value, description]) => `<label class="student-card">
      <input type="radio" name="student" value="${value}" aria-label="${description}" ${student === value ? "checked" : ""}>
      <img src="assets/students/${value}.webp" alt="">
    </label>`).join("")}
  </fieldset><button id="student-done" class="map-submit">Done</button>`;
  content.querySelectorAll("input").forEach(input => input.onchange = () => {
    student = input.value;
    remember("student",student);
    world?.selectStudent(student);
  });
  $("#student-done").onclick = closeMenu;
}
function locationMenu() {
  content.innerHTML = `<div class="location-picker">${places.map((p, i) => `<button class="pick-row" data-place="${i}" aria-pressed="${i === selected}"><img src="assets/locations/${p.id}-small.webp" alt=""><span>${p.name}<small>${p.detail}</small></span></button>`).join("")}</div>`;
  content.querySelectorAll("[data-place]").forEach(
    (b) =>
      (b.onclick = () => {
        choose(Number(b.dataset.place));
        closeMenu();
      }),
  );
}
async function showMap() {
  content.innerHTML = "<p>Loading campus map…</p>";
  try {
    await loadMap();
  } catch {
    content.innerHTML =
      "<p>The campus map could not load. Reload the page to try again.</p>";
    return;
  }
  if (menu !== "map") return;
  content.innerHTML=`<div class="map-layout"><div class="map-frame"><canvas id="large-map"></canvas><button type="button" class="map-compass"><span class="map-bearing" aria-hidden="true"><span>N</span></span></button>
    <div class="map-zoom"><button id="map-plus" aria-label="Zoom in">+</button><button id="map-minus" aria-label="Zoom out">−</button></div></div>
    <div class="map-directory"><label for="map-search">Find a place</label><input id="map-search" type="search" placeholder="Search campus" autocomplete="off"><select id="map-entries" size="8" aria-label="Campus destinations"></select><p id="map-detail" aria-live="polite"></p><button id="map-go" class="map-submit">${playing?'Travel here':'Start here'}</button></div></div>
    <div class="map-foot"><span class="attribution">Map data © <a href="https://www.arcgis.com/home/item.html?id=2d83a661f3f34d7e83b84ab7ab9dbc4b" target="_blank" rel="noopener">WashU</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a></span></div>`;
  const cv=$("#large-map"),query=$("#map-search"),list=$("#map-entries"),detail=$("#map-detail"),go=$("#map-go");
  mapChoice=layer.entries.find(q=>deck!=null?q.deck===deck:q.name===places[selected].name);
  if(playing && position && deck==null)mapChoice=nearbyPlace(layer.entries,position,arrival);
  const compass=content.querySelector('.map-compass');
  const [west,north,east,south]=layer.bounds;
  const midpoint=[(west+east)/2,(north+south)/2];
  let projection, clockwise=false,zoom=1,center=midpoint,drag=null;
  function setOrientation() {
    compass.classList.toggle('clockwise',clockwise);
    compass.title=clockwise?'Show north up':'Rotate map 90° clockwise';
    compass.setAttribute('aria-label',compass.title);
    cv.setAttribute('aria-label',`Danforth Campus map, geographic north ${clockwise?'on the right':'at the top'}. Select a destination or search the directory.`);
  }
  setOrientation();
  compass.onclick=()=>{clockwise=!clockwise;setOrientation();draw();};
  function draw() {
    const {width,height}=cv.getBoundingClientRect();
    if(!width||!height)return;
    const dpi=Math.min(devicePixelRatio,2),w=Math.round(width*dpi),h=Math.round(height*dpi);
    if(cv.width!==w)cv.width=w;
    if(cv.height!==h)cv.height=h;
    projection=zoomMapView(campusMapView(width,height,layer.bounds,clockwise),center,zoom);
    paintMap(cv,layer,projection,playing&&position?{position,heading}:null,mapChoice);
    $("#map-minus").disabled=zoom<=1;$("#map-plus").disabled=zoom>=6;
  }
  function setZoom(value,anchor){
    if(!projection)return;
    const before=projection.world(anchor);
    zoom=Math.max(1,Math.min(6,value));
    const next=zoomMapView(campusMapView(projection.width,projection.height,layer.bounds,clockwise),center,zoom);
    const after=next.world(anchor);
    center=zoom===1?midpoint:[Math.max(west,Math.min(east,center[0]+before[0]-after[0])),Math.max(north,Math.min(south,center[1]+before[1]-after[1]))];
    draw();
  }
  const middle=()=>[projection.width/2,projection.height/2];
  $("#map-plus").onclick=()=>setZoom(zoom*1.6,middle());
  $("#map-minus").onclick=()=>setZoom(zoom/1.6,middle());
  const pixel=e=>{const r=cv.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top];};
  cv.onwheel=e=>{e.preventDefault();setZoom(zoom*Math.exp(-Math.sign(e.deltaY)*.18),pixel(e));};
  function mark(q){mapChoice=q;go.disabled=!q;detail.textContent=q?[q.name,q.arrivalVia?`Via ${q.arrivalVia}`:q.kind,q.district].filter(Boolean).join(' · '):'No matching destinations';if(q){list.value=String(layer.entries.indexOf(q));if(zoom>1)center=q.pin;}draw();}
  function filter(preferred=mapChoice){const word=query.value.trim().toLocaleLowerCase();const rows=layer.entries.filter(q=>[q.name,q.alias,q.kind,q.district].join(' ').toLocaleLowerCase().includes(word));
    list.replaceChildren(...rows.map(q=>new Option(q.name,String(layer.entries.indexOf(q)))));mark(rows.includes(preferred)?preferred:rows[0]);}
  query.oninput=()=>filter();list.onchange=()=>mark(layer.entries[Number(list.value)]);
  cv.onpointerdown=e=>{if(e.button!==0)return;drag={id:e.pointerId,start:pixel(e),view:projection,center,moved:false};cv.setPointerCapture(e.pointerId);};
  cv.onpointermove=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const p=pixel(e);
    if(Math.hypot(p[0]-drag.start[0],p[1]-drag.start[1])<4&&!drag.moved)return;
    drag.moved=true;if(zoom===1)return;
    const a=drag.view.world(drag.start),b=drag.view.world(p);
    center=[Math.max(west,Math.min(east,drag.center[0]+a[0]-b[0])),Math.max(north,Math.min(south,drag.center[1]+a[1]-b[1]))];draw();
  };
  cv.onpointercancel=cv.onlostpointercapture=()=>{drag=null;};
  cv.onpointerup=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const moved=drag.moved;drag=null;if(moved)return;
    const q=mapHit(layer.entries,projection.world(pixel(e)),projection.k);
    if(!q)return;
    if(query.value){query.value='';filter(q);}else mark(q);
  };
  go.onclick=()=>{if(!mapChoice)return;const q=mapChoice;arrival=q;closeMenu();if(playing){world.teleport(q);hint(q.name);}else play(q);};
  list.ondblclick=()=>go.click();query.onkeydown=e=>{if(e.key==='Enter'&&mapChoice){e.preventDefault();go.click();}};
  filter();const resize=new ResizeObserver(draw);resize.observe(cv.parentElement);dialog.addEventListener('close',()=>resize.disconnect(),{once:true});
}
function controlsMenu() {
  const list = [
    ["Forward / back", "W / S"],
    ["Turn left / right", "A / D"],
    ["Walk / turn", "Arrow keys"],
    ["Look around", "Drag mouse"],
    ["Capture / release mouse", "Double-click / Esc"],
    ["Run / pedal faster", "Hold Shift"],
    ["Crouch / stand", "C"],
    ["Jump", "Space"],
    ["Switch walk / bike", "B"],
    ["Switch first / third person", "T"],
    ["Choose student", "P"],
    ["Campus map", "M"],
    ["Open nearby chat / send", "Enter"],
    ["Show controls", "H"],
    ["Enter or leave a garage", "E"],
    ["Return to menu", "Esc"],
  ];
  content.innerHTML =
    list
      .map(
        ([a, b]) =>
          `<div class="control-row"><span>${a}</span><kbd>${b}</kbd></div>`,
      )
      .join("") +
    '<p class="menu-note">The camera follows your turns in both views. Drag to look around. On a touchscreen, use the left stick to steer and the Jump button to hop.</p><button id="menu-sound" class="map-submit"></button>';
  const sb = $("#menu-sound");
  sb.textContent = ambience.enabled ? "Mute sound" : "Enable sound";
  sb.onclick = sound;
}
function creditsMenu() {
  content.innerHTML = `
    <p>WashU Simulator is an independent recreation of Washington University in St. Louis.</p>
    <p>The simulator draws inspiration from our paper, <a href="https://arxiv.org/html/2611.26937" target="_blank" rel="noopener"><cite>Looking Right Is Not Being Right: Evaluating the Geometry of Agent-Built 3D Scenes</cite></a>.</p>
    <p>Campus geometry was checked November 29, 2026. Interior routes, façades and supplemental lamp locations are reconstructed.</p>
    <ul class="source-list">
      <li>Map data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, ODbL.</li>
      <li>Campus mapping by <a href="https://www.arcgis.com/home/item.html?id=2d83a661f3f34d7e83b84ab7ab9dbc4b">Washington University</a>. Ground elevations and 2017 roof measurements from <a href="https://www.usgs.gov/3d-elevation-program">USGS 3DEP</a>.</li>
      <li>Scanned materials, trees and sky by <a href="https://polyhaven.com/">Poly Haven</a>, CC0. Campus photography by Yinan Chen, Endersan, Elenatti, astuishin, Baili Min and Doc2129.</li>
      <li>Current conditions from the <a href="https://www.weather.gov/lsx/">National Weather Service in St. Louis</a>.</li>
      <li>Rendered with <a href="https://threejs.org/">Three.js</a>.</li>
    </ul>
    <a href="CREDITS.md" target="_blank" rel="noopener">Asset sources and licenses</a>`;
}
$("#play").onclick = play;
nameField.addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); play(); }
});
$("#exit").onclick = title;
$("#interact").onclick=()=>{world?.interact();view.focus({preventScroll:true});};
$("#pace").onclick = togglePace;
$("#jump").onpointerdown = (e) => {
  e.preventDefault();
  world?.jump();
  view.focus({preventScroll:true});
};
$("#jump").onclick = (e) => { if (e.detail===0) world?.jump(); };
$("#perspective").onclick = togglePerspective;
$("#pace").title = "Switch to cycling (B)";
$("#close-modal").onclick = closeMenu;
$("#pick-place").onclick = () => openMenu("locations");
$("#prev-place").onclick = () => choose(selected - 1);
$("#next-place").onclick = () => choose(selected + 1);
$("#sound").onclick = sound;
document
  .querySelectorAll("[data-dialog]")
  .forEach((b) => (b.onclick = () => openMenu(b.dataset.dialog)));
window.addEventListener("keydown", (e) => {
  if (e.repeat || e.isComposing || e.ctrlKey || e.altKey || e.metaKey) return;
  if (chat.isOpen && e.code === "Escape") {
    e.preventDefault(); chat.close(); return;
  }
  if(e.target.closest?.("input:not([type=radio]),textarea,[contenteditable=true]"))return;
  if(dialog.open){
    const closeKey={map:"KeyM",controls:"KeyH",student:"KeyP",credits:"KeyC"}[menu];
    if(e.code===closeKey){e.preventDefault();closeMenu();}
    return;
  }
  if (playing && e.code === "Enter" && !(e.target instanceof HTMLButtonElement)) {
    e.preventDefault(); chat.open();
  } else if (e.code === "KeyM") {
    e.preventDefault();
    openMenu("map");
  } else if (e.code === "KeyH") {
    e.preventDefault();openMenu("controls");
  } else if (e.code === "KeyP") {
    e.preventDefault();openMenu("student");
  } else if (!playing && e.code === "KeyS") {
    e.preventDefault();sound();
  } else if (!playing && e.code === "KeyC") {
    e.preventDefault();openMenu("credits");
  } else if (playing && e.code === "KeyE") {
    e.preventDefault();world?.interact();
  } else if (playing && e.code === "KeyB") {
    togglePace();
  } else if (playing && e.code === "KeyT") {
    togglePerspective();
  } else if (playing && e.code === "Escape" && !document.pointerLockElement) {
    title();
  } else if (
    !playing &&
    e.code === "Enter" &&
    !(e.target instanceof HTMLButtonElement)
  ) {
    e.preventDefault();
    play();
  }
});
const stick = $("#stick"),
  thumb = stick.firstElementChild;
let stickId = null;
function steer(e) {
  if (e.pointerId !== stickId) return;
  const r = stick.getBoundingClientRect(),
    dx = e.clientX - r.left - r.width / 2,
    dy = e.clientY - r.top - r.height / 2,
    k = Math.max(1, Math.hypot(dx, dy) / 29);
  thumb.style.transform = `translate(${dx / k}px,${dy / k}px)`;
  world?.joystick(dx / k / 29, dy / k / 29);
}
stick.onpointerdown = (e) => {
  stickId = e.pointerId;
  stick.setPointerCapture(e.pointerId);
  steer(e);
};
stick.onpointermove = steer;
stick.onlostpointercapture = () => {
  stickId = null;
  thumb.style.transform = "";
  world?.joystick(0, 0);
};
watchCampusConditions(updateConditions);
choose(0);
async function previewCampus() {
  const session = await tab.acquire();
  if (!pageActive || wantsPlay || playing) return;
  if (!session) { loadStatus(otherTabMessage); return; }
  if (!session.online) { loadStatus(""); return; }
  if (world) {
    world.preview(places[selected], {renderNow: true});
    still.classList.add("ready");
    loadStatus("");
  } else bootWorld();
}
window.addEventListener("pagehide", () => {
  pageActive = false;
  world?.stop();
  tab.release();
});
window.addEventListener("pageshow", e => {
  if (e.persisted) {
    pageActive = true;
    title();
    previewCampus();
  }
});
previewCampus();
