/**
 * Per-conversation queue for AI replies.
 * - Debounces bursts ("hi" / "I want the red one" / "how much") into one reply.
 * - Never runs two replies for the same conversation at the same time.
 * In-memory: fine for a single server process. For several instances, move this to a job queue (e.g. BullMQ + Redis).
 */
const timers = new Map();
const running = new Map();
let runner = null;

export const debounceMs = () => Number(process.env.AGENT_DEBOUNCE_MS ?? 2000);

export function setAgentRunner(fn) {
  runner = fn;
}

export function scheduleAgentReply(conversationId) {
  const id = String(conversationId);
  clearTimeout(timers.get(id));
  timers.set(
    id,
    setTimeout(() => {
      timers.delete(id);
      const prev = running.get(id) || Promise.resolve();
      const next = prev
        .catch(() => {})
        .then(() => runner?.(id))
        .catch((err) => console.error(`[agent] conversation ${id}:`, err.message))
        .finally(() => {
          if (running.get(id) === next) running.delete(id);
        });
      running.set(id, next);
    }, debounceMs())
  );
}

/** For tests: wait until nothing is pending. */
export async function drainAgentQueue() {
  for (let i = 0; i < 50 && (timers.size || running.size); i++) {
    await new Promise((r) => setTimeout(r, Math.max(debounceMs(), 10) + 5));
    await Promise.allSettled([...running.values()]);
  }
}
