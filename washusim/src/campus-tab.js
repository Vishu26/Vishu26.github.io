// The browser arbitrates this lock across tabs and releases it if the owner closes or crashes.
export function campusTab(locks = globalThis.navigator?.locks) {
  let current;
  return {
    get session() { return current?.session; },
    acquire() {
      if (current) return current.ready;
      const entry = {};
      current = entry;
      entry.ready = new Promise(resolve => {
        function grant(online) {
          if (current !== entry) { resolve(null); return; }
          entry.session = {online};
          resolve(entry.session);
        }
        if (!locks?.request) { grant(false); return; }
        locks.request("washusim-active-campus", {ifAvailable: true}, lock => {
          if (!lock || current !== entry) {
            if (current === entry) current = null;
            resolve(null);
            return;
          }
          grant(true);
          return new Promise(unlock => { entry.unlock = unlock; });
        }).catch(() => grant(false));
      });
      return entry.ready;
    },
    release() {
      const entry = current;
      current = null;
      entry?.unlock?.();
    },
  };
}
