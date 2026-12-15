import { useId } from 'react';
import { Link } from 'react-router-dom';
import { Input } from '@/components/shadcn/input';
import { Textarea } from '@/components/shadcn/textarea';
import { Label } from '@/components/shadcn/label';
import { money } from '../../lib/hooks';
import { cn } from '@/lib/utils';
import { SettingsRow, SwitchRow, KeywordChips, TONES, MAX_DISCOUNT } from './parts';

export function AgentSection({ form, set, agentName }) {
  const a = form.agent || {};
  const when = a.handoffWhen || {};
  const discount = Math.min(MAX_DISCOUNT, Number(a.maxDiscountPercent) || 0);
  const nameId = useId();
  const personaId = useId();
  const knowId = useId();
  const discountId = useId();

  const CHECKS = [
    { key: 'upset', label: 'Customer seems upset' },
    { key: 'bigOrder', label: `Order over ${money(a.handoffOrderOver ?? 100000, form.currency || 'NGN')}` },
    { key: 'asksHuman', label: 'Customer asks for a human' },
  ];

  return (
    <div>
      {/* ── Name and personality ── */}
      <SettingsRow title="Name and personality" description="What customers call her and how she sounds.">
        <div className="grid gap-4 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
          <div>
            <Label htmlFor={nameId} className="mb-1.5 text-meta">
              Agent name
            </Label>
            <Input
              id={nameId}
              value={a.displayName || ''}
              onChange={(e) => set('agent.displayName', e.target.value)}
              placeholder="e.g. Ada"
            />
          </div>
          <div>
            <p className="mb-1.5 text-meta font-medium text-primary" id={`${nameId}-tone`}>
              Tone
            </p>
            <div
              role="radiogroup"
              aria-labelledby={`${nameId}-tone`}
              className="grid grid-cols-2 gap-1 rounded-control bg-surface-active p-1 sm:grid-cols-4"
            >
              {TONES.map((t) => {
                const on = (a.tone || 'warm') === t.value;
                return (
                  <button
                    key={t.value}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => set('agent.tone', t.value)}
                    className={cn(
                      'focus-ring h-7 truncate rounded-[calc(var(--radius-control)-2px)] px-2 text-meta transition-colors duration-(--dur-fast)',
                      on ? 'bg-surface font-semibold text-primary shadow-xs' : 'text-secondary hover:text-primary'
                    )}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        <div>
          <Label htmlFor={personaId} className="mb-1.5 text-meta">
            Personality
          </Label>
          <Input
            id={personaId}
            value={a.persona || ''}
            onChange={(e) => set('agent.persona', e.target.value)}
            placeholder="Warm, upbeat and helpful. Never pushy."
          />
        </div>
      </SettingsRow>

      {/* ── What the agent should know ── */}
      <SettingsRow
        title={`What ${agentName} should know`}
        description="Store policies, delivery, hours. Write it like you’d brief a new salesgirl."
      >
        <div>
          <Textarea
            id={knowId}
            aria-label={`What ${agentName} should know`}
            className="min-h-28 resize-y text-meta"
            rows={5}
            value={a.instructions || ''}
            onChange={(e) => set('agent.instructions', e.target.value)}
            placeholder={'No refunds on sale items. Exchanges within 7 days.\nOpening hours: Mon–Sat 9am–6pm.'}
          />
          <p className="mt-2 text-caption text-tertiary">
            Delivery prices come from{' '}
            <Link to="/delivery" className="focus-ring rounded-sm text-accent-text hover:underline">
              Delivery zones
            </Link>{' '}
            automatically.
          </p>
        </div>
      </SettingsRow>

      {/* ── Selling rules ── */}
      <SettingsRow title="Selling rules" description={`How far ${agentName} can go to close a sale.`}>
        <div className="max-w-md">
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor={discountId} className="text-meta font-medium text-primary">
              Biggest discount {agentName} can give
            </label>
            <span className="text-meta font-semibold text-primary tabular-nums">{discount}%</span>
          </div>
          <input
            id={discountId}
            type="range"
            min={0}
            max={MAX_DISCOUNT}
            step={1}
            value={discount}
            onChange={(e) => set('agent.maxDiscountPercent', Number(e.target.value))}
            aria-valuetext={`${discount}%`}
            className="focus-ring mt-2 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-surface-active [&::-moz-range-thumb]:size-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-surface [&::-moz-range-thumb]:bg-accent [&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-surface [&::-webkit-slider-thumb]:bg-accent [&::-webkit-slider-thumb]:shadow-sm"
            style={{
              background: `linear-gradient(to right, var(--accent) ${(discount / MAX_DISCOUNT) * 100}%, var(--surface-active) 0)`,
            }}
          />
          <div className="mt-1 flex justify-between text-caption text-tertiary tabular-nums" aria-hidden="true">
            <span>0%</span>
            <span>{MAX_DISCOUNT}%</span>
          </div>
          <div className="mt-5 space-y-3">
            <SwitchRow
              label="Send payment links on her own"
              checked={a.autoPaymentLinks}
              onChange={(v) => set('agent.autoPaymentLinks', v)}
            />
            <SwitchRow
              label="Review her replies before sending"
              checked={a.requireApproval}
              onChange={(v) => set('agent.requireApproval', v)}
            />
            <SwitchRow
              label="Follow up on unpaid payment links"
              checked={a.followUpsEnabled !== false}
              onChange={(v) => set('agent.followUpsEnabled', v)}
            />
            {a.followUpsEnabled !== false && (
              <div className="flex items-center gap-2 pl-8 text-meta text-secondary">
                <label htmlFor={`${discountId}-followup`}>Send one reminder after</label>
                <Input
                  id={`${discountId}-followup`}
                  type="number"
                  min={1}
                  max={168}
                  value={a.followUpAfterHours ?? 4}
                  onChange={(e) =>
                    set('agent.followUpAfterHours', Math.min(168, Math.max(1, Number(e.target.value) || 1)))
                  }
                  className="h-8 w-20 text-center"
                />
                <span>hour{Number(a.followUpAfterHours ?? 4) === 1 ? '' : 's'}</span>
              </div>
            )}
          </div>
          <p className="mt-2 text-caption text-tertiary">
            When review is on, {agentName} writes a draft and hands the chat to you; nothing is sent until you press
            Send reply.
          </p>
        </div>
      </SettingsRow>

      {/* ── Birthday greetings ── */}
      <SettingsRow
        title="Birthday greetings"
        description="Send a WhatsApp template message when a saved customer's birthday comes around."
      >
        <div className="space-y-3">
          <SwitchRow
            label="Send birthday message on WhatsApp"
            checked={Boolean(a.birthdayEnabled)}
            onChange={(v) => set('agent.birthdayEnabled', v)}
          />
          {a.birthdayEnabled && (
            <div>
              <Label htmlFor={`${discountId}-birthday`} className="mb-1.5 text-meta">
                Template name
              </Label>
              <Input
                id={`${discountId}-birthday`}
                value={a.birthdayTemplate || ''}
                onChange={(e) => set('agent.birthdayTemplate', e.target.value)}
                placeholder="birthday_greeting"
                className="max-w-sm"
              />
            </div>
          )}
          <p className="text-caption text-tertiary">
            Needs an approved template in your WhatsApp account. Each customer is greeted once a year.
          </p>
        </div>
      </SettingsRow>

      {/* ── When to hand a chat to you ── */}
      <SettingsRow title="When to hand a chat to you" description={`${agentName} stops replying and notifies you.`}>
        <div>
          <p className="mb-2 text-meta font-medium text-primary">When a customer uses these words</p>
          <KeywordChips words={a.handoffKeywords || []} onChange={(w) => set('agent.handoffKeywords', w)} />
        </div>
        <fieldset>
          <legend className="mb-2 text-meta font-medium text-primary">Or when</legend>
          <div className="flex flex-col gap-2">
            {CHECKS.map((c) => (
              <label key={c.key} className="inline-flex cursor-pointer items-center gap-2 text-meta text-secondary">
                <input
                  type="checkbox"
                  checked={Boolean(when[c.key])}
                  onChange={(e) => set(`agent.handoffWhen.${c.key}`, e.target.checked)}
                  className="focus-ring size-3.5 cursor-pointer rounded-sm [accent-color:var(--accent)]"
                />
                {c.label}
              </label>
            ))}
          </div>
        </fieldset>
      </SettingsRow>
    </div>
  );
}
