// Sample in local monotonic seconds. Peers do not need synchronized clocks.
export function remoteMotion() {
  let pose, receivedAt, predictionWindow = .42;
  const offset = {x:0, y:0, z:0, facing:0};
  const position = {x:0, y:0, z:0, facing:0, speed:0, turn:0};
  function sample(now) {
    const age = Math.max(0, now - receivedAt);
    // Continue through a late packet, then wait for the next confirmed position.
    const travel = Math.min(age, predictionWindow);
    const yaw = pose.turn * travel;
    const direction = pose.facing + yaw / 2;
    const distance = pose.speed * travel * (Math.abs(yaw) < .001 ? 1 : Math.sin(yaw / 2) / (yaw / 2));
    const correction = Math.exp(-15 * age);
    position.x = pose.x - Math.sin(direction) * distance + offset.x * correction;
    position.z = pose.z - Math.cos(direction) * distance + offset.z * correction;
    position.y = pose.y + offset.y * correction;
    position.facing = pose.facing + yaw + offset.facing * correction;
    const activity = Math.max(0, 1 - Math.max(0, age - travel) / .12);
    position.speed = pose.speed * activity;
    position.turn = pose.turn * activity;
    return position;
  }
  return {
    receive(next, now) {
      if (pose) sample(now);
      const separation = Math.hypot(position.x-next.x, position.y-next.y, position.z-next.z);
      const continuous = pose && next.deck === pose.deck && separation < 4;
      if (pose && pose.deck === next.deck && (pose.speed || pose.turn) && now-receivedAt < 2.1) {
        predictionWindow = Math.min(1.8, Math.max(.22, now-receivedAt + .12));
      } else predictionWindow = .42;
      offset.x = continuous ? position.x - next.x : 0;
      offset.y = continuous ? position.y - next.y : 0;
      offset.z = continuous ? position.z - next.z : 0;
      const angle = position.facing - next.facing;
      offset.facing = continuous ? Math.atan2(Math.sin(angle), Math.cos(angle)) : 0;
      pose = next;
      receivedAt = now;
    },
    sample,
  };
}
