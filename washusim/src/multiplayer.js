// The room belongs to this installation, so a local preview has its own campus.
const appId = `washusim/${new URL("../", import.meta.url).href}`;
const relays = ["wss://relay.primal.net", "wss://nos.lol", "wss://relay.nostr.net"];
async function loadTransport() {
  if (!globalThis.RTCPeerConnection || !globalThis.crypto?.subtle) throw new Error("WebRTC unavailable");
  return import("../vendor/trystero-nostr-0.27.0.js");
}
let previousLeave = Promise.resolve();

export function username(text) {
  if (typeof text !== "string") return "";
  const clean = text.slice(0, 96).normalize("NFC")
    .replace(/[\p{Cc}\u061c\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff]/gu, "")
    .trim().replace(/\s+/gu, " ");
  return Array.from(clean).slice(0, 20).join("").trim();
}

export function guestName() {
  const [id] = crypto.getRandomValues(new Uint32Array(1));
  return `Guest-${id.toString(36).padStart(7, "0").slice(-4).toUpperCase()}`;
}

const within = (n, low, high) => Number.isFinite(n) && n >= low && n <= high;
export function readPose(p) {
  if (!p || !within(p.x, -4096, 4096) || !within(p.z, -4096, 4096) ||
      !within(p.y, -500, 500) || !within(p.facing, -3.15, 3.15) ||
      !within(p.speed, -14, 14) || !within(p.turn, -3, 3) ||
      !within(p.crouch, 0, 1) || !within(p.progress, 0, 1) ||
      ![null, 0, 1].includes(p.deck) || !["male", "female"].includes(p.student) ||
      !["ground", "load", "air", "land"].includes(p.phase) ||
      typeof p.bike !== "boolean") return null;
  const name = username(p.name);
  if (!name) return null;
  const {x, y, z, facing, speed, turn, crouch, phase, progress, bike, student, deck} = p;
  return {name, x, y, z, facing, speed, turn, crouch, phase, progress, bike, student, deck};
}

export function joinCampus({getPose, onPose, onLeave, onStatus}, load = loadTransport) {
  const peers = new Set(), present = new Set();
  const directKeys = new Map(), direct = new Set();
  const started = Date.now();
  let closed = false, room, relay, tick, lastStatus = "", limited = false;
  function status(text) {
    if (!closed && text !== lastStatus) { lastStatus = text; onStatus(text); }
  }
  status("Connecting…");
  async function connect() {
    const [transport] = await Promise.all([load(), previousLeave]);
    if (closed) return;
    room = transport.joinRoom({
      appId, identity: "none", maxUsers: 32, maxReceiveBytes: 16384,
      relayConfig: {urls: relays, redundancy: relays.length},
    }, "danforth-v1");
    const action = room.makeAction("student");
    let lastPacket = "", lastSent = 0, sending = false, needsSnapshot = false;
    function report() {
      const connected = Object.values(transport.getRelaySockets()).some(s => s.readyState === 1);
      if (present.size) status(`${present.size + 1} online`);
      else if (limited && relay && connected) status("Looking for players via relay…");
      else if (limited) status("Solo · connection limited");
      else if (connected) status("1 online");
      else status(Date.now() - started > 12000 ? "Solo · reconnecting" : "Connecting…");
    }
    async function publish() {
      if (closed || sending || !peers.size) return;
      const pose = relay ? {...getPose(), proof:relay.proof} : getPose();
      const packet = JSON.stringify(pose), now = Date.now();
      if (!needsSnapshot && packet === lastPacket && now - lastSent < 3000) return;
      needsSnapshot = false;
      sending = true;
      try {
        await action.send(pose);
        lastPacket = packet; lastSent = now;
      } catch { needsSnapshot = true; }
      finally { sending = false; }
    }
    function receive(id, payload) {
      if (closed || (!present.has(id) && present.size >= 31)) return;
      const pose = readPose(payload);
      if (!pose) return;
      onPose(id, pose);
      if (!present.has(id)) { present.add(id); report(); }
    }
    function remove(id) {
      if (present.delete(id)) { limited = false; onLeave(id); report(); }
    }
    action.onReceive(({byteLength}) => byteLength <= 1024);
    action.onMessage((payload, {peerId}) => {
      if (closed || !peers.has(peerId)) return;
      let key = directKeys.get(peerId);
      if (!key && relay && payload?.proof) {
        key = relay.identify(peerId, payload.proof);
        if (key) {
          directKeys.set(peerId,key);
          direct.add(key);
          remove(peerId);
        }
      }
      receive(key || peerId, payload);
    });
    room.onPeerJoin(({peerId}) => {
      if (closed) return;
      peers.add(peerId);
      limited = false;
      needsSnapshot = true;
      publish();
    });
    room.onPeerLeave(({peerId}) => {
      if (closed) return;
      peers.delete(peerId);
      const key = directKeys.get(peerId);
      directKeys.delete(peerId);
      direct.delete(key);
      remove(key || peerId);
    });
    room.onError(({code}) => {
      if (code === "peer-connect-failed" || code === "room-full") limited = true;
      report();
    });
    let lastReport = 0;
    tick = setInterval(() => {
      if (Date.now() - lastReport >= 1000) { report(); lastReport = Date.now(); }
      publish();
    }, 100);
    await room.ready;
    if (closed || !room.getSelf) return;
    try {
      const [{openCampusRelay}, self] = await Promise.all([import("./campus-relay.js"), room.getSelf()]);
      if (closed) return;
      const opened = await openCampusRelay({
        namespace:`${appId}/${self.roomId}/poses-v1`, selfId:self.peerId,
        getSockets:transport.getRelaySockets, getPose, isDirect:key=>direct.has(key),
        onPose:receive, onLeave:key=>{ if (!direct.has(key)) remove(key); },
      });
      if (closed) { opened.close(); return; }
      relay = opened;
      needsSnapshot = true;
    } catch { /* WebRTC remains usable if the fallback cannot initialize. */ }
  }
  connect().catch(() => status("Solo · multiplayer unavailable"));
  return () => {
    if (closed) return;
    closed = true;
    clearInterval(tick);
    relay?.close();
    for (const id of present) onLeave(id);
    present.clear();
    if (room) previousLeave = room.leave().catch(() => {});
  };
}
