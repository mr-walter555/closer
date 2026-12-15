import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Link2, Lock } from '@/lib/icons';
import TemplateModal from './TemplateModal';
import { CHANNEL_NAMES } from './helpers';

/* ─────────────── Composer ─────────────── */

// Meta lets a business reply freely for 24 hours after the customer's last message.
const REPLY_WINDOW_MS = 24 * 3600000;

/** "23h 56m" left in the reply window, or null once it has closed / is unknown. */
function windowLeft(lastInboundAt) {
  if (!lastInboundAt) return null;
  const ms = new Date(lastInboundAt).getTime() + REPLY_WINDOW_MS - Date.now();
  if (ms <= 0) return null;
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return h ? `${h}h ${m}m` : `${m}m`;
}

export default function Composer({
  data,
  mode,
  channel,
  lastInboundAt,
  agentName,
  paymentLabel,
  onSend,
  onPaymentLink,
  onReload,
  inputRef,
}) {
  const [text, setText] = useState('');
  const [showTemplate, setShowTemplate] = useState(false);
  const localRef = useRef(null);
  const ref = inputRef || localRef;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text, ref]);

  const templateModal = showTemplate && (
    <TemplateModal
      conversationId={data.conversation?._id}
      onClose={() => setShowTemplate(false)}
      onDone={() => {
        setShowTemplate(false);
        onReload?.();
      }}
    />
  );

  if (!data.canReply) {
    return (
      <footer className="border-t border-border bg-surface px-4 pt-3 pb-safe sm:px-6">
        <div className="pb-4">
          <div className="mx-auto flex max-w-3xl items-start gap-2 rounded-control border border-border bg-bg p-3 text-meta text-secondary">
            <span className="flex h-5 items-center">
              <Lock size={16} className="text-icon" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p>{data.replyBlockedReason}</p>
              {channel === 'whatsapp' && (
                <button type="button" onClick={() => setShowTemplate(true)} className="btn-secondary btn-sm mt-2">
                  Send an approved template
                </button>
              )}
            </div>
          </div>
        </div>
        {templateModal}
      </footer>
    );
  }

  const submit = (e) => {
    e?.preventDefault();
    const t = text.trim();
    if (!t) return;
    onSend(t);
    setText('');
  };

  const left = windowLeft(lastInboundAt);
  const channelName = CHANNEL_NAMES[channel] || 'Reply';
  const hint = [left && `${channelName} reply window open for ${left}`, mode === 'ai' && 'Press T to take over']
    .filter(Boolean)
    .join(' · ');

  return (
    <footer className="border-t border-border bg-surface px-4 pt-3 pb-safe sm:px-6">
      <div className="mx-auto max-w-3xl pb-3">
        <form
          onSubmit={submit}
          className="flex items-end gap-2 rounded-control border border-border bg-surface p-1.5 shadow-xs transition-colors focus-within:border-accent focus-within:shadow-[0_0_0_3px_var(--accent-subtle-border)]"
        >
          <label htmlFor="reply" className="sr-only">
            Reply to customer
          </label>
          <textarea
            id="reply"
            ref={ref}
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) submit(e);
              else if (e.key === 'Escape') e.currentTarget.blur();
            }}
            placeholder={mode === 'ai' ? `${agentName} is handling this chat. Type to take over…` : 'Write a reply…'}
            className="max-h-40 min-h-8 flex-1 resize-none bg-transparent px-2 py-1 text-body leading-6 text-primary outline-none placeholder:text-tertiary"
          />
          {channel === 'whatsapp' && (
            <button
              type="button"
              onClick={() => setShowTemplate(true)}
              className="btn-secondary btn-sm shrink-0"
              title="Send an approved WhatsApp template"
            >
              Template
            </button>
          )}
          <button
            type="button"
            onClick={onPaymentLink}
            className="btn-secondary btn-sm shrink-0"
            title={paymentLabel === 'Send bank details' ? 'Send bank transfer details' : 'Request payment'}
          >
            <Link2 size={14} aria-hidden="true" />
            {paymentLabel}
          </button>
          <button type="submit" disabled={!text.trim()} className="btn-primary size-9 shrink-0 px-0" aria-label="Send">
            <ArrowUp size={16} strokeWidth={2} />
          </button>
        </form>
        {data.humanAgentTag ? (
          <p className="mt-2 px-1 text-caption text-secondary">
            It's been over 24 hours, so your reply will go out with Instagram's Human Agent tag (allowed up to 7 days).
          </p>
        ) : (
          hint && <p className="mt-2 px-1 text-caption text-tertiary">{hint}</p>
        )}
      </div>
      {templateModal}
    </footer>
  );
}
