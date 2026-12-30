const ONLINE_WINDOW_MS = 3 * 60 * 1000;

type PresenceStore = Map<string, number>;

function store(): PresenceStore {
  const globalStore = (globalThis as { __avantagePresence?: PresenceStore }).__avantagePresence;
  if (globalStore) return globalStore;
  const created: PresenceStore = new Map();
  (globalThis as { __avantagePresence?: PresenceStore }).__avantagePresence = created;
  return created;
}

export function touchPresence(userId: string) {
  store().set(userId, Date.now());
}

export function onlineUserIds(): string[] {
  const now = Date.now();
  const map = store();
  const ids: string[] = [];
  for (const [id, at] of map) {
    if (now - at < ONLINE_WINDOW_MS) ids.push(id);
    else map.delete(id);
  }
  return ids;
}
