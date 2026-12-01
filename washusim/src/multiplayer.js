// The room belongs to this installation, so a local preview has its own campus.
const appId = `washusim/${new URL("../", import.meta.url).href}`;
const relays = ["wss://relay.primal.net", "wss://nos.lol", "wss://relay.nostr.net"];
const presenceTimeout = 12000;
const directTimeout = 4500;
export const chatRadius = 25;
const chatPoseAge = 6500;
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
function inChatRange(a, b) {
  return a.deck === b.deck && Math.hypot(a.x-b.x, a.y-b.y, a.z-b.z) <= chatRadius;
}
function chatText(value) {
  if (typeof value !== "string" || value.length > 320) return "";
  const text = value.normalize("NFC").replace(/\s+/gu, " ")
    .replace(/[\p{Cc}\u061c\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff]/gu, "").trim();
  return Array.from(text).length <= 160 ? text : "";
}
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

export function joinCampus({getPose, onPose, onLeave, onStatus, onChat = () => {}}, load = loadTransport) {
  const peers = new Set(), present = new Map();
  const directKeys = new Map();
  const started = Date.now();
  let closed = false, room, relay, chat, tick, lastStatus = "", limited = false;
  let chatId = 0, lastChatSent = -Infinity;
  const wirePose = () => ({...getPose(), chat:1});
  function nearby(peer, local, now) {
    return peer && now-peer.lastPose < chatPoseAge && inChatRange(local, peer.pose);
  }
  function receiveChat(id, msg) {
    const peer = present.get(id), now = Date.now();
    if (closed || !peer) return;
    const local = getPose();
    if (!nearby(peer, local, now) || !msg ||
        !Number.isSafeInteger(msg.id) || msg.id <= peer.lastChatId ||
        now-peer.lastChatAt < 350 || !within(msg.x,-4096,4096) || !within(msg.y,-500,500) ||
        !within(msg.z,-4096,4096) || !inChatRange(local, msg)) return;
    const text = chatText(msg.text);
    if (!text) return;
    peer.lastChatId = msg.id;
    peer.lastChatAt = now;
    onChat(peer.pose.name, text);
  }
  async function sendChat(value) {
    const text = chatText(value);
    if (!text) return "empty";
    if (closed || !chat) return "offline";
    const now = Date.now(), local = getPose();
    if (now-lastChatSent < 750) return "wait";
    const nearbyIds = [...present].filter(([,peer]) => peer.canChat && nearby(peer,local,now)).map(([id])=>id);
    if (!nearbyIds.length) return "alone";
    lastChatSent = now;
    const {x,y,z,deck} = local;
    const msg = {id:++chatId,x,y,z,deck,text};
    const relayTargets = [], directSends = [];
    for (const id of nearbyIds) {
      const peerId = present.get(id).directPeer;
      if (peerId && peers.has(peerId) && !relay?.needsFallback(id)) {
        directSends.push(chat.send(msg,{target:peerId}).then(() => true, () => {
          relayTargets.push(id);
          return false;
        }));
      } else relayTargets.push(id);
    }
    const sent = await Promise.all(directSends);
    if (closed) return "offline";
    const relayed = relayTargets.length && relay?.sendChat(relayTargets,msg);
    return relayed || sent.includes(true) ? "sent" : "offline";
  }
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
    chat = room.makeAction("nearby-chat");
    chat.onReceive(({byteLength}) => byteLength <= 1400);
    chat.onMessage((msg, {peerId}) => {
      if (peers.has(peerId)) receiveChat(directKeys.get(peerId) || peerId, msg);
    });
    let lastPacket = "", lastSent = 0, sending = false, needsSnapshot = false;
    function report() {
      const connected = Object.values(transport.getRelaySockets()).some(s => s.readyState === 1);
      if (present.size) status(`${present.size + 1} online`);
      else if (relay && connected) status("1 online");
      else if (limited) status("Solo · connection limited");
      else if (connected) status("1 online");
      else status(Date.now() - started > 12000 ? "Solo · reconnecting" : "Connecting…");
    }
    async function publish() {
      if (closed || sending || !peers.size) return;
      const pose = wirePose();
      if (relay) pose.proof = relay.proof;
      const packet = JSON.stringify(pose), now = Date.now();
      if (!needsSnapshot && packet === lastPacket && now - lastSent < 2500) return;
      needsSnapshot = false;
      sending = true;
      try {
        await action.send(pose);
        lastPacket = packet; lastSent = now;
      } catch { needsSnapshot = true; }
      finally { sending = false; }
    }
    function receive(id, payload, directPeer) {
      if (closed || (!present.has(id) && present.size >= 31)) return;
      const pose = readPose(payload);
      if (!pose) return;
      let peer = present.get(id);
      const joined = !peer;
      if (joined) {
        peer = {avatarId:id, lastChatAt:-Infinity, lastChatId:0};
        present.set(id,peer);
      }
      peer.lastSeen = peer.lastPose = Date.now();
      peer.pose = pose;
      peer.canChat = payload.chat === 1;
      if (directPeer) {
        peer.directPeer = directPeer;
        peer.lastDirect = peer.lastPose;
      }
      onPose(peer.avatarId, pose);
      if (joined) report();
    }
    function remove(id) {
      const peer = present.get(id);
      if (!peer) return;
      present.delete(id);
      limited = false;
      onLeave(peer.avatarId);
      report();
    }
    action.onReceive(({byteLength}) => byteLength <= 1024);
    action.onMessage((payload, {peerId}) => {
      if (closed || !peers.has(peerId)) return;
      let key = directKeys.get(peerId);
      if (!key && relay && payload?.proof) {
        key = relay.identify(peerId, payload.proof);
        if (key) {
          directKeys.set(peerId,key);
          const provisional = present.get(peerId);
          if (provisional && !present.has(key)) {
            // Keep the same rendered student when its first signed pose arrives.
            present.delete(peerId);
            present.set(key,provisional);
          } else if (provisional) remove(peerId);
        }
      }
      receive(key || peerId, payload, peerId);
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
      // A WebRTC channel can close while the same student is still active on the relay.
      const peer = key && present.get(key);
      if (peer && relay) {
        if (peer.directPeer === peerId) peer.directPeer = null;
      } else remove(key || peerId);
    });
    room.onError(({code}) => {
      if (code === "peer-connect-failed" || code === "room-full") limited = true;
      report();
    });
    let lastReport = 0;
    tick = setInterval(() => {
      const now = Date.now();
      if (now - lastReport >= 1000) {
        for (const [id, peer] of present) {
          if (now - peer.lastSeen < presenceTimeout) continue;
          remove(id);
        }
        report();
        lastReport = now;
      }
      publish();
    }, 100);
    await room.ready;
    if (closed || !room.getSelf) return;
    try {
      const [{openCampusRelay}, self] = await Promise.all([import("./campus-relay.js"), room.getSelf()]);
      if (closed) return;
      const opened = await openCampusRelay({
        namespace:`${appId}/${self.roomId}/poses-v1`, selfId:self.peerId,
        getSockets:transport.getRelaySockets, getPose:wirePose,
        isDirect:key=>{
          const peer = present.get(key);
          return Boolean(peer?.directPeer && Date.now()-peer.lastDirect < directTimeout);
        },
        onAlive:key=>{
          const peer = present.get(key);
          if (peer) peer.lastSeen = Date.now();
        },
        onPose:receive, onChat:receiveChat, onLeave:(key, signedDeparture)=>{
          if (signedDeparture) remove(key);
        },
      });
      if (closed) { opened.close(); return; }
      relay = opened;
      needsSnapshot = true;
    } catch { /* WebRTC remains usable if the fallback cannot initialize. */ }
  }
  connect().catch(() => status("Solo · multiplayer unavailable"));
  function leave() {
    if (closed) return;
    closed = true;
    clearInterval(tick);
    relay?.close();
    for (const peer of present.values()) onLeave(peer.avatarId);
    present.clear();
    if (room) previousLeave = room.leave().catch(() => {});
  }
  return Object.assign(leave, {sendChat});
}
