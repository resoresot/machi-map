const BACKOFF_MS = [240, 750, 1800];
const RECOVERY_COOLDOWN_MS = 15_000;
const MAX_PARALLEL = 6;

/** One pending request per style image. A dropped request never delays creation of the map layers. */
export function loadSpotImages(
  spots: string[],
  scenery: string[],
  load: (id: string) => Promise<void>,
  hasImage: (id: string) => boolean,
  refresh: (id: string) => void,
  deferred: string[] = [],
) {
  const priority = new Set(spots);
  const inView = new Set<string>();
  const known = new Set([...spots, ...scenery, ...deferred]);
  const pending = new Set<string>();
  const retryAfter = new Map<string, number>();
  const queue: { id: string; attempt: number }[] = [];
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let active = 0;
  let activeSpots = 0;
  let disposed = false;

  function pump() {
    while (!disposed && active < MAX_PARALLEL && queue.length) {
      const firstVisible = queue.findIndex(({ id }) => inView.has(id));
      const firstSpot = firstVisible >= 0 ? firstVisible : queue.findIndex(({ id }) => priority.has(id));
      if (firstSpot < 0 && activeSpots > 0) break;
      const [{ id, attempt }] = queue.splice(Math.max(0, firstSpot), 1);
      const spot = priority.has(id);
      if (hasImage(id)) { pending.delete(id); continue; }
      active++;
      if (spot) activeSpots++;
      void load(id).then(() => {
        pending.delete(id);
        if (!disposed && hasImage(id)) refresh(id);
      }, () => {
        if (disposed) return;
        const delay = BACKOFF_MS[attempt];
        if (delay === undefined) {
          pending.delete(id);
          retryAfter.set(id, Date.now() + RECOVERY_COOLDOWN_MS);
          // MapLibre only reports a missing image when it lays symbols out again, so keep trying on our own.
          enqueue(id);
          return;
        }
        // Keep scenery behind spot retries, including the backoff interval.
        if (spot) activeSpots++;
        const timer = setTimeout(() => {
          timers.delete(timer);
          if (spot) activeSpots--;
          queue.push({ id, attempt: attempt + 1 });
          pump();
        }, delay);
        timers.add(timer);
      }).finally(() => {
        active--;
        if (spot) activeSpots--;
        pump();
      });
    }
  }

  function enqueue(id: string) {
    if (disposed || !known.has(id) || pending.has(id) || hasImage(id)) return;
    const cooldown = (retryAfter.get(id) ?? 0) - Date.now();
    pending.add(id);
    if (cooldown <= 0) queue.push({ id, attempt: 0 });
    else {
      const timer = setTimeout(() => {
        timers.delete(timer);
        queue.push({ id, attempt: 0 });
        pump();
      }, cooldown);
      timers.add(timer);
    }
  }

  for (const id of [...spots, ...scenery]) enqueue(id);
  pump();
  return {
    missing(id: string, visible = false) {
      if (visible && known.has(id)) {
        inView.add(id);
        priority.add(id);
      }
      enqueue(id);
      pump();
    },
    dispose() {
      disposed = true;
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
      queue.length = 0;
    },
  };
}
