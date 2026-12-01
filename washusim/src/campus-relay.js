import { finalizeEvent, generateSecretKey, getPublicKey, nip44, verifyEvent } from "../vendor/nostr-tools-2.17.0.js";

const kind = 24726; // NIP-01 ephemeral events
const maxPeers = 31, discoveryMs = 4500, timeoutMs = 30000;
// Leave room beneath a relay's 60 events/minute quota for discovery, chat and departures.
const poseIntervalMs = 1500;
const hexKey = /^[0-9a-f]{64}$/;

export async function openCampusRelay({namespace, selfId, getSockets, getPose, isDirect, onPose, onLeave, onChat = () => {}, onAlive = () => {}}) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(namespace));
  const topic = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2,"0")).join("");
  const secret = generateSecretKey(), pubkey = getPublicKey(secret);
  const subscription = `washu-${pubkey.slice(0,12)}`;
  const sockets = new Set(), peers = new Map(), departures = new Map();
  const sentIds = new Set(), readRetry = new WeakMap(), writeRetry = new WeakMap(), lastPoseAt = new WeakMap();
  let seq = 0, lastHello = 0, helloRequested = true, closed = false;
  function event(content, tags = [["x", topic]]) {
    return finalizeEvent({kind, tags, created_at:Math.floor(Date.now()/1000), content}, secret);
  }
  // A direct connection proves it owns the same key as the relayed avatar.
  const binding = event(selfId);
  const proof = [pubkey, binding.created_at, binding.id, binding.sig];
  function identify(peerId, value) {
    if (!Array.isArray(value) || value.length !== 4) return null;
    const [key, created_at, id, sig] = value;
    if (!hexKey.test(key) || !Number.isSafeInteger(created_at) || !hexKey.test(id) || !/^[0-9a-f]{128}$/.test(sig)) return null;
    return verifyEvent({kind, tags:[["x",topic]], content:peerId, created_at, pubkey:key, id, sig}) ? key : null;
  }
  function writers(type, now) {
    const writable = [...sockets].filter(s => s.readyState === 1 && s.bufferedAmount < 65536 && !(writeRetry.get(s) > now));
    if (type !== "poses") return writable;
    const age = s => now - (lastPoseAt.get(s) ?? -Infinity);
    // Rotate moving updates across relays. Mirror infrequent updates so stationary
    // students stay visible even when two browsers share only one reachable relay.
    return writable.filter(s => age(s) >= poseIntervalMs)
      .sort((a,b) => (lastPoseAt.get(a) ?? 0) - (lastPoseAt.get(b) ?? 0))
      .filter((s,i) => i === 0 || age(s) >= 2400);
  }
  function send(type, body, targets = writers(type, Date.now())) {
    if (!targets.length) return false;
    const message = event(JSON.stringify([++seq, type, body]));
    if (sentIds.size >= 32) sentIds.delete(sentIds.values().next().value);
    sentIds.add(message.id);
    const packet = JSON.stringify(["EVENT", message]);
    for (const socket of targets) {
      socket.send(packet);
      if (type === "poses") lastPoseAt.set(socket, Date.now());
    }
    return true;
  }
  function conversation(key, peer) {
    return peer.conversation ??= nip44.v2.utils.getConversationKey(secret, key);
  }
  function forget(key, signedDeparture = false) {
    if (peers.delete(key)) onLeave(key, signedDeparture);
  }
  function receive({data, currentTarget}) {
    if (closed || typeof data !== "string" || data.length > 50000) return;
    try {
      const [command, sub, e, reason] = JSON.parse(data);
      if (command === "CLOSED" && sub === subscription) {
        readRetry.set(currentTarget, Date.now()+60000);
        return;
      }
      if (command === "OK" && !e && sentIds.has(sub) && /^(rate-limited|blocked|restricted|auth-required):/.test(reason)) {
        writeRetry.set(currentTarget, Date.now()+60000);
        return;
      }
      if (command !== "EVENT" || sub !== subscription || !e || e.kind !== kind || e.pubkey === pubkey || departures.has(e.pubkey) ||
          !hexKey.test(e.pubkey) || e.tags?.[0]?.[0] !== "x" || e.tags[0][1] !== topic ||
          !Number.isSafeInteger(e.created_at) || Math.abs(Date.now()/1000-e.created_at) > 90) return;
      const [number, type, body] = JSON.parse(e.content);
      let peer = peers.get(e.pubkey);
      // A pose from a faster relay can overtake a chat message. Track the two independently.
      if (type === "chat") {
        const cipher = body?.[pubkey];
        if (!peer || !Number.isSafeInteger(number) || number <= (peer.chatSeq ?? 0) ||
            typeof cipher !== "string" || cipher.length > 1700 || !verifyEvent(e)) return;
        const msg = JSON.parse(nip44.v2.decrypt(cipher, conversation(e.pubkey,peer)));
        peer.chatSeq = number;
        onChat(e.pubkey,msg);
        return;
      }
      if (!Number.isSafeInteger(number) || number <= ((type === "hello" ? peer?.helloSeq : peer?.poseSeq) ?? 0)) return;
      const cipher = type === "poses" && body?.[pubkey];
      if (type !== "hello" && type !== "leave" && (typeof cipher !== "string" || cipher.length > 1700)) return;
      if ((!peer && (peers.size >= maxPeers || type === "leave")) || !verifyEvent(e)) return;
      if (type === "leave") {
        // Other relays can still deliver older events after this signed departure.
        if (departures.size >= 128) departures.delete(departures.keys().next().value);
        departures.set(e.pubkey, Date.now());
        forget(e.pubkey, true);
        return;
      }
      const now = Date.now();
      if (!peer) {
        peer = {first:now, lastSent:0, lastPose:""};
        peers.set(e.pubkey, peer);
        helloRequested = true;
      }
      peer.lastSeen = now;
      if (type === "hello") {
        peer.helloSeq = number;
        if (Array.isArray(body) && body.length <= maxPeers) {
          peer.directUntil = body.includes(pubkey) ? now + discoveryMs*2 + 1000 : 0;
        }
        onAlive(e.pubkey);
      } else if (cipher) {
        peer.poseSeq = number;
        if (isDirect(e.pubkey)) return;
        const plain = nip44.v2.decrypt(cipher, conversation(e.pubkey, peer));
        onPose(e.pubkey, JSON.parse(plain));
      }
    } catch { /* Ignore malformed or unauthenticated relay messages. */ }
  }
  function tick() {
    const now = Date.now();
    for (const [key,leftAt] of departures) if (now-leftAt > 90000) departures.delete(key);
    const current = new Set(Object.values(getSockets()).filter(s => s.readyState === 1));
    for (const socket of sockets) {
      if (!current.has(socket)) { socket.removeEventListener("message",receive); sockets.delete(socket); }
    }
    for (const socket of current) {
      if (sockets.has(socket)) {
        if (!readRetry.has(socket) || now < readRetry.get(socket)) continue;
        readRetry.delete(socket);
      } else {
        sockets.add(socket);
        socket.addEventListener("message", receive);
      }
      socket.send(JSON.stringify(["REQ",subscription,{kinds:[kind],"#x":[topic],limit:0}]));
      helloRequested = true;
    }
    if (now-lastHello >= discoveryMs || (helloRequested && now-lastHello >= 3000)) {
      // Tell each sender whether *we* are getting its direct poses. WebRTC can stall in one direction.
      if (send("hello", [...peers.keys()].filter(isDirect))) { helloRequested = false; lastHello = now; }
    }
    const targets = writers("poses",now);
    const recipients = [];
    let pose;
    for (const [key, peer] of peers) {
      if (now-peer.lastSeen > timeoutMs) { forget(key); continue; }
      const receivesDirect = peer.directUntil === undefined ? isDirect(key) : peer.directUntil > now;
      if (receivesDirect) { peer.lastSent = 0; continue; }
      if (!targets.length || now-peer.first < 4500) continue;
      if (peers.size > 8 && now-peer.lastSent < 600) continue;
      pose ??= JSON.stringify(getPose());
      if (pose === peer.lastPose && now-peer.lastSent < 2500) continue;
      recipients.push([key, peer]);
    }
    if (!recipients.length) return;
    const encrypted = Object.fromEntries(recipients.map(([key,peer]) =>
      [key, nip44.v2.encrypt(pose, conversation(key,peer))]));
    if (send("poses",encrypted,targets)) {
      for (const [,peer] of recipients) { peer.lastSent = now; peer.lastPose = pose; }
    }
  }
  tick();
  const timer = setInterval(tick, 300);
  return {
    proof, identify,
    needsFallback(key) {
      const until = peers.get(key)?.directUntil;
      return until !== undefined && until <= Date.now();
    },
    sendChat(keys, msg) {
      if (closed) return false;
      const plain = JSON.stringify(msg), encrypted = {};
      for (const key of keys) {
        const peer = peers.get(key);
        if (peer) encrypted[key] = nip44.v2.encrypt(plain, conversation(key,peer));
      }
      return Object.keys(encrypted).length > 0 && send("chat",encrypted);
    },
    close() {
      if (closed) return;
      closed = true;
      clearInterval(timer);
      send("leave");
      for (const socket of sockets) {
        socket.removeEventListener("message",receive);
        if (socket.readyState === 1) socket.send(JSON.stringify(["CLOSE",subscription]));
      }
      sockets.clear();
      peers.clear();
      secret.fill(0);
    },
  };
}
