import { useRef, useState } from 'react';
import { Flag, Link2, Loader2, RefreshCw, ToggleRight } from 'lucide-react';
import { DEMO, useApi } from '../../lib/api';
import { fakeMetaWindow, launchPagesLogin } from '../../lib/meta';
import { FlowModal } from '../../components/ui';
import { ChannelLogo } from '../../components/ChannelBadge';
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

/* ── Messenger + Instagram ────────────────────────────────────────── */

const FB_STEPS = ['Before you start', 'Facebook', 'Choose Page', 'Test'];
const FB_META_STEPS = [
  'Log in to Facebook',
  'Choose your business portfolio',
  'Tick the Facebook Page customers message',
  'Tick the Instagram account linked to it',
  'Allow Closer to manage and reply to messages',
];

const initials = (name = '') =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');

/** `focus`: the channel whose Connect button opened this ('messenger' | 'instagram'). */
export function ConnectMeta({ business, agentName, focus = 'messenger', onClose, onChange }) {
  const api = useApi();
  const sdk = useMetaSdk();
  const ch = business.channels || {};
  const alreadyOn = Boolean(ch.messenger?.hasToken || ch.instagram?.hasToken);
  const [step, setStep] = useState(alreadyOn ? 'done' : 'intro');
  const [want, setWant] = useState({ messenger: true, instagram: true });
  const [pages, setPages] = useState(null);
  const [pageId, setPageId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [testSince] = useState(() => new Date());
  const hit = useTestMessage(['messenger', 'instagram'], testSince);
  const firstFocus = useRef(focus);

  const openFacebook = async () => {
    setStep('facebook');
    try {
      const code = DEMO ? await fakeMetaWindow('demo') : await launchPagesLogin({ configId: sdk.config.pagesConfigId });
      setBusy(true);
      const res = await api('/channels/meta/connect', { method: 'POST', body: { code } });
      setPages(res.pages);
      const best = res.pages.find((p) => p.instagram) || res.pages[0];
      setPageId(best?.id || null);
      setStep('page');
    } catch (e) {
      setStep(pages ? 'page' : 'intro');
      if (!e.cancelled) toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const page = pages?.find((p) => p.id === pageId);
  const useInstagram = want.instagram && Boolean(page?.instagram);
  const useMessenger = want.messenger || !useInstagram; // a Page without Instagram can still do Messenger

  const select = async () => {
    setBusy(true);
    try {
      onChange(
        await api('/channels/meta/select', {
          method: 'POST',
          body: { pageId, messenger: useMessenger, instagram: useInstagram },
        })
      );
      setStep('done');
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const recheck = async () => {
    setBusy(true);
    try {
      const fresh = await api('/channels/instagram/check', { method: 'POST' });
      onChange(fresh);
      if (fresh.channels.instagram.status === 'connected') toast.success('Instagram messages are coming through');
      else toast.error('Still blocked. Turn on Allow access to messages in the Instagram app, then check again.');
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const stepIndex = { intro: 0, facebook: 1, page: 2, done: 3 }[step];
  let body;
  let footer;

  if (step === 'intro') {
    body = (
      <>
        <SectionTitle>You'll need</SectionTitle>
        <ul className="space-y-3.5">
          <Need icon={Flag} title="Full control of your Facebook Page">
            Customers message this Page on Messenger. You need full access to it, not just partial access.
          </Need>
          <Need icon={Link2} title="An Instagram business or creator account, linked to that Page">
            A personal Instagram account can't be connected. Switch it in the Instagram app first.
          </Need>
          <Need icon={ToggleRight} warn title="Instagram set to share messages with tools">
            In the Instagram app: Settings › Messages and story replies › Message controls › Connected tools › turn on
            Allow access to messages.
          </Need>
        </ul>
        <div className="space-y-2.5 pt-1">
          <SectionTitle>Where should {agentName} reply?</SectionTitle>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {[
              ['messenger', 'Messenger'],
              ['instagram', 'Instagram'],
            ].map(([key, label]) => (
              <ChoiceCard
                key={key}
                role="checkbox"
                checked={want[key]}
                onClick={() => setWant((w) => ({ ...w, [key]: !w[key] }))}
                title={label}
                leading={<ChannelLogo channel={key} size={18} />}
              />
            ))}
          </div>
        </div>
        <Note>
          Next, Facebook opens its own window. You'll pick the Page and Instagram account Closer can use, then come back
          here.
        </Note>
        {sdk.problem && <Note warn>{sdk.problem}</Note>}
      </>
    );
    footer = (
      <>
        <span className="flex-1" />
        <button type="button" className="btn-secondary" onClick={onClose}>
          Cancel
        </button>
        <FacebookButton disabled={!sdk.ready || (!want.messenger && !want.instagram)} onClick={openFacebook} />
      </>
    );
  } else if (step === 'facebook') {
    body = busy ? (
      <div className="flex items-center gap-3 rounded-xl border border-border bg-surface p-4 text-body text-primary">
        <Loader2 size={20} className="animate-spin" aria-hidden="true" /> Getting your Pages from Facebook…
      </div>
    ) : (
      <WaitingForFacebook
        steps={FB_META_STEPS}
        onReopen={openFacebook}
        note="These screens belong to Meta, so Closer can't change them. Closer never sees your Facebook password."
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
  } else if (step === 'page') {
    body = (
      <>
        <div>
          <SectionTitle>Which Page should {agentName} answer for?</SectionTitle>
          <p className="mt-1 text-meta leading-[19px] text-secondary">
            {pages?.length
              ? 'These are the Pages you allowed in Facebook. Pick one.'
              : "Facebook didn't share any Pages. Change what Closer can use and tick your Page."}
          </p>
        </div>
        <div className="space-y-2.5" role="radiogroup" aria-label="Facebook Page">
          {(pages || []).map((p) => (
            <ChoiceCard
              key={p.id}
              checked={p.id === pageId}
              onClick={() => setPageId(p.id)}
              title={p.name}
              detail={`Facebook Page · ${p.instagram ? `Instagram @${p.instagram.username}` : 'No Instagram linked'}`}
              badge={p.instagram ? 'Both ready' : 'Messenger only'}
              badgeTone={p.instagram ? 'success' : 'warning'}
              leading={
                p.picture ? (
                  <img src={p.picture} alt="" className="size-9 shrink-0 rounded-full object-cover" />
                ) : (
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-border text-meta font-semibold text-secondary">
                    {initials(p.name)}
                  </span>
                )
              }
            />
          ))}
        </div>
        <button
          type="button"
          onClick={openFacebook}
          className="flex items-center gap-2 pt-1 text-meta font-medium text-accent-text hover:underline"
        >
          <RefreshCw size={16} aria-hidden="true" /> Page not here? Change what Closer can use
        </button>
        {page && want.instagram && !page.instagram && (
          <Note warn>
            {page.name} has no Instagram professional account linked, so only Messenger will be connected. Link one in
            Meta Business Suite, then choose this Page again.
          </Note>
        )}
      </>
    );
    footer = (
      <>
        <span className="flex-1" />
        <button type="button" className="btn-secondary" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn-primary" disabled={!pageId || busy} onClick={select}>
          {busy && <Loader2 size={16} className="animate-spin" aria-hidden="true" />} Connect
        </button>
      </>
    );
  } else {
    const fb = ch.messenger || {};
    const ig = ch.instagram || {};
    const pageName = fb.pageName || page?.name || business.name;
    body = (
      <>
        <CheckList>
          {fb.hasToken && <CheckRow state="done" title="Messenger connected" detail={`${pageName} · Facebook Page`} />}
          {ig.hasToken &&
            (ig.status === 'messages_blocked' ? (
              <CheckRow
                state="error"
                title="Instagram is blocking messages"
                detail={`@${ig.username} is linked, but Allow access to messages is off. Turn it on in the Instagram app, then check again.`}
                action={
                  <button type="button" className="btn-secondary btn-sm shrink-0" onClick={recheck} disabled={busy}>
                    Check again
                  </button>
                }
              />
            ) : (
              <CheckRow state="done" title="Instagram connected" detail={`@${ig.username}`} />
            ))}
        </CheckList>
        <div className="space-y-3">
          <div>
            <SectionTitle>Send yourself a test</SectionTitle>
            <p className="mt-1 text-meta leading-[19px] text-secondary">
              From your personal Facebook or Instagram account, message {pageName}. {agentName} will reply within
              seconds.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {fb.pageId && (
              <a href={`https://m.me/${fb.pageId}`} target="_blank" rel="noreferrer" className="btn-secondary">
                <span className="size-2 rounded-full bg-[#0866FF]" aria-hidden="true" /> Open Messenger
              </a>
            )}
            {ig.username && (
              <a href={`https://ig.me/m/${ig.username}`} target="_blank" rel="noreferrer" className="btn-secondary">
                <span className="size-2 rounded-full bg-[#D62976]" aria-hidden="true" /> Open Instagram
              </a>
            )}
            <span className="ml-auto">
              <TestStatus hit={hit} agentName={agentName} />
            </span>
          </div>
        </div>
        <Note>
          <strong className="font-semibold text-primary">Good to know:</strong> {agentName} can reply for 24 hours after
          a customer's last message. After that, only someone on your team can reply, for up to 7 days. That's Meta's
          rule for both apps.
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
      icon={
        <span className="flex shrink-0 items-center gap-1">
          <ChannelLogo channel="messenger" size={36} tile />
          <ChannelLogo channel="instagram" size={36} tile />
        </span>
      }
      title={firstFocus.current === 'instagram' ? 'Connect Instagram and Messenger' : 'Connect Messenger and Instagram'}
      subtitle="About 2 minutes · Log in with the Facebook account that manages your Page"
      stepper={<Stepper steps={FB_STEPS} current={stepIndex} />}
      onClose={onClose}
      footer={footer}
    >
      {body}
    </FlowModal>
  );
}
