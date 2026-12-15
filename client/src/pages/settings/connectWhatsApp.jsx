import { useState } from 'react';
import { ExternalLink, Smartphone, TriangleAlert, User } from 'lucide-react';
import { DEMO, useApi } from '../../lib/api';
import { fakeMetaWindow, launchWhatsAppSignup } from '../../lib/meta';
import { FlowModal } from '../../components/ui';
import { ChannelLogo } from '../../components/ChannelBadge';
import { Input } from '@/components/shadcn/input';
import { toast } from '../../components/Toast';
import {
  Stepper,
  SectionTitle,
  Need,
  Note,
  ChoiceCard,
  CheckRow,
  CheckList,
  FacebookButton,
  WaitingForFacebook,
  useTestMessage,
  TestStatus,
  errorText,
  useMetaSdk,
} from './connectParts';

/* ── WhatsApp ─────────────────────────────────────────────────────── */

const WA_STEPS = ['Before you start', 'Facebook', 'Set up', 'Test'];
const WA_META_STEPS = [
  'Log in to Facebook',
  'Enter the business phone number',
  'Type the 6-digit code Meta sends by text or call',
  'Pick or create your business portfolio',
  'Pick or create a WhatsApp Business account',
  'Set the name customers see, and your category',
  'Allow Closer to manage and send messages for it',
];

export function ConnectWhatsApp({ business, agentName, onClose, onChange }) {
  const api = useApi();
  const sdk = useMetaSdk();
  const wa = business.channels?.whatsapp || {};
  const initial =
    wa.lastError?.step === 'on_app'
      ? 'on_app'
      : wa.status === 'needs_attention'
        ? 'setup'
        : wa.status === 'connected'
          ? 'test'
          : 'intro';
  const [step, setStep] = useState(initial);
  const [numberKind, setNumberKind] = useState('new');
  const [busy, setBusy] = useState(false);
  const [pin, setPin] = useState('');
  const [testSince] = useState(() => new Date());
  const hit = useTestMessage(['whatsapp'], testSince);

  const apply = (fresh) => {
    onChange(fresh);
    const w = fresh.channels.whatsapp;
    if (w.status === 'connected') setStep('setup-done');
    else if (w.lastError?.step === 'on_app') setStep('on_app');
    else setStep('setup');
  };

  const openFacebook = async () => {
    setStep('facebook');
    try {
      const result = DEMO
        ? await fakeMetaWindow({ code: 'demo', wabaId: 'demo_waba', phoneNumberId: 'demo_pn', businessId: 'demo_biz' })
        : await launchWhatsAppSignup({ configId: sdk.config.whatsappConfigId });
      setStep('setup');
      setBusy(true);
      apply(await api('/channels/whatsapp/connect', { method: 'POST', body: result }));
    } catch (e) {
      if (e.onApp) return setStep('on_app');
      setStep('intro');
      if (!e.cancelled) toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const retry = async () => {
    setBusy(true);
    setStep('setup');
    try {
      apply(await api('/channels/whatsapp/retry', { method: 'POST', body: pin ? { pin } : {} }));
      setPin('');
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const err = wa.lastError || {};
  const stepIndex = { intro: 0, facebook: 1, setup: 2, 'setup-done': 2, on_app: 2, test: 3 }[step];
  const phone = wa.displayPhone || 'your number';
  const waLink = wa.displayPhone ? `https://wa.me/${wa.displayPhone.replace(/\D/g, '')}` : null;

  let body;
  let footer;
  if (step === 'intro') {
    body = (
      <>
        <SectionTitle>You'll need</SectionTitle>
        <ul className="space-y-3.5">
          <Need icon={User} title="The Facebook account that runs your business">
            You'll log in to Facebook to pick or create your Meta business account. Closer never sees your password.
          </Need>
          <Need icon={Smartphone} title="A number that can get a text or a call">
            Meta sends a 6-digit code to prove it's yours. Customers will message this number.
          </Need>
          <Need icon={TriangleAlert} warn title="That number can't be on the WhatsApp app">
            In Nigeria a number can't be on WhatsApp or WhatsApp Business and on Closer at the same time.
          </Need>
        </ul>
        <div className="space-y-2.5 pt-1" role="radiogroup" aria-label="Which number will you use?">
          <SectionTitle>Which number will you use?</SectionTitle>
          <ChoiceCard
            checked={numberKind === 'new'}
            onClick={() => setNumberKind('new')}
            title="A new number"
            detail="A SIM or line that isn't on WhatsApp yet. Nothing to move."
            badge="Easiest"
          />
          <ChoiceCard
            checked={numberKind === 'existing'}
            onClick={() => setNumberKind('existing')}
            title="A number already on WhatsApp"
            detail="You'll delete WhatsApp from it first. Back up your chats, because they won't move to Closer."
            badge="Needs moving"
            badgeTone="warning"
          />
        </div>
        {numberKind === 'existing' ? (
          <MoveSteps />
        ) : (
          <Note>
            Next, Facebook opens its own window. You'll verify the number and pick your business there, then come back
            here.
          </Note>
        )}
        {sdk.problem && <Note warn>{sdk.problem}</Note>}
      </>
    );
    footer = (
      <>
        <span className="flex-1" />
        <button type="button" className="btn-secondary" onClick={onClose}>
          Cancel
        </button>
        <FacebookButton disabled={!sdk.ready} onClick={openFacebook} />
      </>
    );
  } else if (step === 'facebook') {
    body = (
      <WaitingForFacebook
        steps={WA_META_STEPS}
        onReopen={openFacebook}
        note="These screens belong to Meta, so Closer can't change them, and Meta sometimes changes their order. Closer never sees your Facebook password."
      />
    );
    footer = (
      <>
        <span className="flex-1" />
        <button type="button" className="btn-secondary" onClick={onClose}>
          Cancel
        </button>
      </>
    );
  } else if (step === 'setup' || step === 'setup-done') {
    const failed = !busy && wa.status === 'needs_attention';
    const numberState = busy
      ? 'busy'
      : failed && err.step === 'register'
        ? 'error'
        : wa.status === 'connected'
          ? 'done'
          : failed && err.step === 'subscribe'
            ? 'todo'
            : 'busy';
    const listenState = busy
      ? 'todo'
      : wa.status === 'connected'
        ? 'done'
        : failed && err.step === 'subscribe'
          ? 'error'
          : 'done';
    const pinProblem = failed && err.step === 'register' && /PIN/i.test(err.message || '');
    body = (
      <>
        <div>
          <SectionTitle>Setting up {phone}</SectionTitle>
          <p className="mt-1 text-meta leading-[19px] text-secondary">
            {failed
              ? 'Facebook is done, but one step needs you.'
              : 'Facebook is done. Closer is finishing the rest. This takes a few seconds.'}
          </p>
        </div>
        <CheckList>
          <CheckRow
            state="done"
            title="Meta gave Closer access"
            detail={wa.verifiedName ? `Business: ${wa.verifiedName}` : null}
          />
          <CheckRow
            state={numberState}
            title="Number turned on for messaging"
            detail={
              numberState === 'error'
                ? err.message
                : numberState === 'done'
                  ? 'We set a 6-digit PIN for two-step verification. You can see it in Settings.'
                  : 'Connecting…'
            }
          />
          <CheckRow
            state={listenState}
            title="Listening for customer messages"
            detail={listenState === 'error' ? err.message : listenState === 'done' ? null : 'Connecting…'}
          />
        </CheckList>
        {pinProblem && (
          <label className="block max-w-xs space-y-1.5">
            <span className="text-meta font-medium text-primary">Your existing two-step verification PIN</span>
            <Input
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              placeholder="6 digits"
              className="tabular-nums"
            />
          </label>
        )}
        {wa.status === 'connected' && (
          <div className="rounded-xl border border-border bg-surface px-4 py-3.5">
            <p className="text-meta leading-[18px] text-secondary">Name customers see</p>
            <p className="text-[15px] leading-5 font-semibold text-primary">{wa.verifiedName || business.name}</p>
            <p className="pt-1 text-meta leading-[19px] text-secondary">
              Customers can message you now. Meta checks the name, usually within a few days. Until then, they may see
              only your number.
            </p>
          </div>
        )}
      </>
    );
    footer = (
      <>
        <span className="flex-1" />
        {failed ? (
          <>
            <button type="button" className="btn-secondary" onClick={onClose}>
              Finish later
            </button>
            <button type="button" className="btn-primary" onClick={retry} disabled={pinProblem && pin.length !== 6}>
              Try again
            </button>
          </>
        ) : (
          <button
            type="button"
            className="btn-primary"
            disabled={wa.status !== 'connected' || busy}
            onClick={() => setStep('test')}
          >
            Continue
          </button>
        )}
      </>
    );
  } else if (step === 'on_app') {
    body = (
      <>
        <div>
          <SectionTitle>This number is still on WhatsApp</SectionTitle>
          <p className="mt-1 text-meta leading-[19px] text-secondary">
            {wa.displayPhone || 'This number'} is active in the WhatsApp Business app on a phone, so it can't be
            connected yet. Move it in three steps:
          </p>
        </div>
        <MoveSteps withWarning />
      </>
    );
    footer = (
      <>
        <span className="flex-1" />
        <button type="button" className="btn-secondary" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn-primary" onClick={wa.hasToken ? retry : () => setStep('intro')}>
          Try again
        </button>
      </>
    );
  } else {
    body = (
      <>
        <div>
          <SectionTitle>Send yourself a test</SectionTitle>
          <p className="mt-1 text-meta leading-[19px] text-secondary">
            From your personal phone, send any message to your business number. {agentName} will reply within seconds.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-5 rounded-xl border border-border bg-surface p-4">
          <div className="min-w-0 flex-1 space-y-2.5">
            <div>
              <p className="text-meta leading-[18px] text-secondary">Your business number</p>
              <p className="text-title leading-[26px] font-semibold tracking-tight text-primary tabular-nums">
                {wa.displayPhone || '—'}
              </p>
            </div>
            <TestStatus hit={hit} agentName={agentName} />
          </div>
          {waLink && (
            <a href={waLink} target="_blank" rel="noreferrer" className="btn-secondary btn-sm">
              Open chat <ExternalLink size={14} aria-hidden="true" />
            </a>
          )}
        </div>
        <Note>
          <strong className="font-semibold text-primary">Good to know:</strong> {agentName} can reply freely for 24
          hours after a customer's last message. To message customers first, like order updates, Meta needs approved
          message templates and a payment method on your Meta account.
        </Note>
      </>
    );
    footer = (
      <>
        <span className="flex-1" />
        <button type="button" className="btn-primary" onClick={onClose}>
          Done
        </button>
      </>
    );
  }

  return (
    <FlowModal
      icon={<ChannelLogo channel="whatsapp" size={36} tile />}
      title="Connect WhatsApp Business"
      subtitle="About 3 minutes · Keep your phone nearby for a code"
      stepper={<Stepper steps={WA_STEPS} current={stepIndex} />}
      onClose={onClose}
      footer={footer}
    >
      {body}
    </FlowModal>
  );
}

/** How to move a number off the WhatsApp app (from "WhatsApp · Error: number still on the app"). */
function MoveSteps({ withWarning = false }) {
  const steps = [
    ['Back up the chats you need', 'WhatsApp Business › Settings › Chats › Chat backup'],
    ['Delete the WhatsApp account on that number', 'WhatsApp Business › Settings › Account › Delete account'],
    ['Wait a few minutes, then try again', "You won't need to go through Facebook again."],
  ];
  return (
    <>
      <ol className="rounded-xl border border-border bg-surface">
        {steps.map(([title, detail], i) => (
          <li key={title} className="flex items-start gap-3 border-b border-border px-4 py-3.5 last:border-b-0">
            <span className="w-6 shrink-0 text-meta leading-5 font-semibold text-accent-text tabular-nums">
              {String(i + 1).padStart(2, '0')}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-body leading-5 font-semibold text-primary">{title}</p>
              <p className="mt-0.5 text-meta leading-[18px] text-secondary">{detail}</p>
            </div>
          </li>
        ))}
      </ol>
      {withWarning && (
        <Note warn>
          Deleting the account removes your chats from that phone and takes you out of your WhatsApp groups. It can't be
          undone.
        </Note>
      )}
    </>
  );
}
