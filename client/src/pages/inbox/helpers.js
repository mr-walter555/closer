const TYPING_WINDOW = 45000;

/** True when a key press should be ignored because the user is typing in a field. */
export function isTypingTarget(el) {
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

/**
 * Best guess at "the AI is writing a reply" without a server signal:
 * the chat is in AI mode, the agent is on, and the customer's message is
 * the latest one and arrived in the last 45 seconds.
 */
export function aiTypingFromList(c, agentOn) {
  if (!agentOn || c.mode !== 'ai' || !c.lastInboundAt || !c.lastMessageAt) return false;
  const inbound = new Date(c.lastInboundAt).getTime();
  const last = new Date(c.lastMessageAt).getTime();
  return Math.abs(last - inbound) < 1000 && Date.now() - inbound < TYPING_WINDOW;
}

export function aiTypingFromThread(mode, messages, agentOn) {
  if (!agentOn || mode !== 'ai') return false;
  const last = messages.filter((m) => m.direction !== 'system' && m.sender !== 'system').at(-1);
  return Boolean(last && last.direction === 'inbound' && Date.now() - new Date(last.createdAt).getTime() < TYPING_WINDOW);
}
