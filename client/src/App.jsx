import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { SignedIn, SignedOut, SignIn, useClerk, useUser } from '@clerk/clerk-react';
import {
  ArrowClockwise,
  CaretUpDown,
  ChartBar,
  ChatsCircle,
  CheckCircle,
  CreditCard,
  DotsThreeCircle,
  Flask,
  GearSix,
  Hand,
  Keyboard,
  Package,
  Receipt,
  SignOut,
  Sparkle,
  SidebarSimple,
  Tray,
  Users,
  WifiSlash,
} from '@phosphor-icons/react';
import { ChannelLogo } from './components/ChannelBadge';
import { Button, Menu, Skeleton, initials } from './components/ui';
import PagePlaceholder from './components/PagePlaceholder';
import Settings from './pages/settings/index.jsx';
import ShortcutsModal from './pages/inbox/ShortcutsModal';
import { planLabel } from './lib/plans';
import { CLERK_ENABLED, DEMO, businessStore, useApi } from './lib/api';
import { useFetch } from './lib/hooks';
import { toast } from './components/Toast';
import Inbox from './pages/inbox/index.jsx';
import Onboarding from './pages/Onboarding';

// Pages still being redesigned show a calm placeholder instead of a blank screen.
const PLACEHOLDERS = [
  { path: '/brief', title: 'Money Brief', icon: ChartBar, hint: 'Your daily summary of sales, unpaid links and busy hours is coming back soon.' },
  { path: '/orders', title: 'Orders', icon: Receipt, hint: 'Payment links still work from any chat. You can see each customer’s orders in the Inbox.' },
  { path: '/customers', title: 'Customers', icon: Users, hint: 'Customer details are still saved and shown next to every chat in the Inbox.' },
  { path: '/products', title: 'Products', icon: Package, hint: 'Your products are unchanged, and the AI keeps selling them while this page is rebuilt.' },
];

// Mobile bottom tab bar: three primary destinations plus "More".
const TABS = [
  { to: '/inbox', label: 'Inbox', icon: ChatsCircle },
  { to: '/orders', label: 'Orders', icon: Receipt },
  { to: '/customers', label: 'Customers', icon: Users },
];
const MORE = [
  { to: '/brief', label: 'Money Brief', icon: ChartBar },
  { to: '/products', label: 'Products', icon: Package },
  { to: '/settings', label: 'Settings', icon: GearSix },
];

const storage = {
  get: (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* ignore */
    }
  },
};
const sidebarCollapsed = () => storage.get('closer.sidebar') === 'collapsed';

/** Brand mark — the one place the accent appears in the chrome. */
function Logo({ className = 'h-7 w-7 text-meta' }) {
  return (
    <div aria-hidden="true" className={`grid ${className} shrink-0 place-items-center rounded-chip bg-accent font-semibold text-on-accent`}>
      C
    </div>
  );
}

function FullScreen({ children }) {
  return <div className="grid h-full place-items-center bg-bg p-6">{children}</div>;
}

/** Mirrors the real layout so nothing jumps when the app finishes loading. */
function AppSkeleton() {
  return (
    <div className="flex h-full" role="status" aria-label="Loading Closer">
      <div className={`hidden shrink-0 border-r border-sidebar-border bg-sidebar md:block ${sidebarCollapsed() ? 'w-16' : 'w-60'}`} />
      <div className="w-full shrink-0 space-y-1 border-r border-border bg-surface px-2 py-16 md:w-80">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex gap-3 px-3 py-3">
            <Skeleton className="h-8 w-8 rounded-full" />
            <div className="flex-1 space-y-2 pt-1">
              <Skeleton className="h-3 w-2/5" />
              <Skeleton className="h-3 w-4/5" />
            </div>
          </div>
        ))}
      </div>
      <div className="hidden flex-1 bg-surface md:block" />
    </div>
  );
}

function Shell() {
  const api = useApi();
  const [state, setState] = useState({ loading: true, businesses: [] });

  const load = async () => {
    setState((s) => ({ ...s, loading: true, error: undefined }));
    try {
      const me = await api('/me');
      if (me.businesses.length && !me.businesses.some((b) => b._id === businessStore.get())) businessStore.set(me.businesses[0]._id);
      setState({ loading: false, businesses: me.businesses, me });
    } catch (e) {
      setState({ loading: false, businesses: [], error: e.message });
    }
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (state.loading) return <AppSkeleton />;
  if (state.error)
    return (
      <FullScreen>
        <div className="card w-full max-w-sm p-6 text-center">
          <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-control bg-surface-active text-icon">
            <WifiSlash size={24} weight="duotone" aria-hidden="true" />
          </div>
          <h1 className="text-body-lg font-semibold">Can't reach Closer's server</h1>
          <p className="mt-1 text-body text-secondary">Check that the backend is running, then try again. You can also explore with sample data.</p>
          <p className="mt-2 text-meta text-tertiary">{state.error}</p>
          <div className="mt-6 flex justify-center gap-2">
            <Button icon={ArrowClockwise} onClick={load}>
              Try again
            </Button>
            <a className="btn-primary" href="/?demo">
              Open demo
            </a>
          </div>
        </div>
      </FullScreen>
    );
  if (!state.businesses.length) return <Onboarding onCreated={load} />;

  const current = state.businesses.find((b) => b._id === businessStore.get()) || state.businesses[0];

  return <Layout current={current} businesses={state.businesses} me={state.me} />;
}

function Layout({ current, businesses, me }) {
  const location = useLocation();
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  // Inside a chat on a phone, the chat gets the whole screen (no tab bar).
  const inThread = /^\/inbox\/[^/]+/.test(location.pathname);

  return (
    <div className="flex h-full">
      <Sidebar current={current} businesses={businesses} me={me} onShortcuts={() => setShortcutsOpen(true)} />
      <main className={`flex min-w-0 flex-1 flex-col ${inThread ? '' : 'pb-tabbar md:pb-0'}`}>
        <Routes>
          <Route path="/" element={<Navigate to="/inbox" replace />} />
          <Route path="/inbox" element={<Inbox />} />
          <Route path="/inbox/:id" element={<Inbox />} />
          <Route path="/settings" element={<Navigate to="/settings/general" replace />} />
          <Route path="/settings/:section" element={<Settings />} />
          {PLACEHOLDERS.map((p) => (
            <Route key={p.path} path={p.path} element={<PagePlaceholder title={p.title} icon={p.icon} hint={p.hint} />} />
          ))}
          <Route path="*" element={<Navigate to="/inbox" replace />} />
        </Routes>
      </main>
      {!inThread && <MobileTabBar />}
      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}
    </div>
  );
}

/* ───────────────────────────── Sidebar ─────────────────────────────
   Geometry: the rail is 64px wide with 8px side padding, and every row
   puts its icon in a 32px box after 8px of left padding. That centres
   icons at x=32 in BOTH states, so nothing moves when collapsing —
   only the width animates and the text fades. */

const INBOX_VIEWS = [
  { mode: '', label: 'All', icon: Tray },
  { mode: 'human', label: 'Needs you', icon: Hand, urgent: true },
  { mode: 'ai', label: 'AI handling', icon: Sparkle },
  { mode: 'closed', label: 'Closed', icon: CheckCircle },
];

// Stacked rows grow to 44px on touch screens instead of using an overlapping tap area.
const ROW_BASE = 'sb-focus flex w-full items-center overflow-hidden rounded-control px-2 text-meta font-medium transition-colors duration-(--dur-fast) ease-out active:bg-sidebar-active';
const ROW = `${ROW_BASE} h-8 pointer-coarse:h-11`;
const IDLE = 'text-sidebar-text hover:bg-sidebar-hover hover:text-sidebar-strong';
const ACTIVE = 'bg-sidebar-active text-sidebar-strong';
// Every count uses the same box so the numbers line up in one column.
const COUNT = 'sb-fade ml-auto grid h-5 min-w-5 shrink-0 place-items-center rounded-chip px-1 text-caption tabular-nums';

/* Tooltips for the collapsed rail: one fixed-position label, shown after
   300ms; moving between items while one is visible switches instantly. */
const TipContext = createContext({ show: () => {}, hide: () => {} });

function useRailTooltip(enabled) {
  const [tip, setTip] = useState(null);
  const timer = useRef();
  const visible = useRef(false);

  const hide = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      visible.current = false;
      setTip(null);
    }, 80);
  }, []);

  const show = useCallback(
    (e, text) => {
      if (!enabled) return;
      clearTimeout(timer.current);
      const r = e.currentTarget.getBoundingClientRect();
      const next = { text, top: r.top + r.height / 2 };
      if (visible.current) setTip(next);
      else
        timer.current = setTimeout(() => {
          visible.current = true;
          setTip(next);
        }, 300);
    },
    [enabled]
  );

  useEffect(() => {
    if (!enabled) {
      clearTimeout(timer.current);
      visible.current = false;
      setTip(null);
    }
  }, [enabled]);

  return { tip, show, hide };
}

function useTip(text) {
  const { show, hide } = useContext(TipContext);
  return { onMouseEnter: (e) => show(e, text), onMouseLeave: hide, onFocus: (e) => show(e, text), onBlur: hide };
}

function Sidebar({ current, businesses, me, onShortcuts }) {
  const api = useApi();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(sidebarCollapsed);
  const { tip, show, hide } = useRailTooltip(collapsed);

  const conversations = useFetch('/conversations', { interval: 10000 });
  const pendingOrders = useFetch('/orders?status=pending_payment', { interval: 10000 });
  const business = useFetch('/business', { interval: 30000 });

  const counts = { '': 0, human: 0, ai: 0, closed: 0 };
  for (const c of conversations.data || []) {
    counts[''] += 1;
    counts[c.mode] = (counts[c.mode] || 0) + 1;
  }
  const agent = business.data?.agent;
  const channels = business.data?.channels;

  const toggleCollapsed = () => {
    setCollapsed((c) => {
      storage.set('closer.sidebar', c ? 'expanded' : 'collapsed');
      return !c;
    });
  };

  const toggleAgent = async () => {
    if (!agent) return;
    const next = { ...agent, enabled: !agent.enabled };
    business.setData({ ...business.data, agent: next });
    try {
      await api('/business', { method: 'PATCH', body: { agent: next } });
    } catch (e) {
      business.setData({ ...business.data, agent });
      toast.error(`Couldn't ${next.enabled ? 'resume' : 'pause'} ${agent.displayName || 'the AI agent'}. ${e.message}`);
    }
  };

  const params = new URLSearchParams(location.search);
  const onInbox = location.pathname.startsWith('/inbox');

  return (
    <TipContext.Provider value={{ show, hide }}>
      <aside
        data-collapsed={collapsed}
        aria-label="Main navigation"
        className={`sidebar relative z-30 hidden shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-text md:flex ${collapsed ? 'w-16' : 'w-60'}`}
      >
        <div className="px-2">
          <BusinessRow current={current} businesses={businesses} />
        </div>

        <div className="px-2">
          <AgentRow agent={agent} onToggle={toggleAgent} />
        </div>

        <nav className="flex-1 overflow-y-auto overflow-x-hidden px-2 pb-2">
          <Group label="Inbox">
            {INBOX_VIEWS.map((v) => (
              <Item
                key={v.label}
                to={v.mode ? `/inbox?mode=${v.mode}` : '/inbox'}
                icon={v.icon}
                label={v.label}
                count={counts[v.mode]}
                urgent={v.urgent}
                active={onInbox && (params.get('mode') || '') === v.mode}
              />
            ))}
          </Group>

          <Group label="Sell">
            <Item to="/orders" icon={Receipt} label="Orders" count={pendingOrders.data?.length} countLabel="awaiting payment" />
            <Item to="/products" icon={Package} label="Products" />
            <Item to="/customers" icon={Users} label="Customers" />
          </Group>

          <Group label="Insights">
            <Item to="/brief" icon={ChartBar} label="Money Brief" />
          </Group>

          <Group label="Channels">
            <ChannelRow channel="whatsapp" label="WhatsApp" on={channels?.whatsapp?.enabled && channels?.whatsapp?.hasToken} />
            <ChannelRow channel="instagram" label="Instagram" on={channels?.instagram?.enabled && channels?.instagram?.hasToken} />
          </Group>
        </nav>

        <div className="space-y-1 border-t border-sidebar-border p-2">
          <Item to="/settings" icon={GearSix} label="Settings" />
          {CLERK_ENABLED ? (
            <ClerkAccount me={me} current={current} plan={business.data?.plan} onShortcuts={onShortcuts} />
          ) : (
            <AccountMenu name={me?.user?.name || 'You'} email={me?.user?.email} role={roleOf(me, current)} plan={business.data?.plan} onShortcuts={onShortcuts} />
          )}
          <div className="flex h-8 items-center px-2">
            <IconBox>
              <CollapseButton collapsed={collapsed} onClick={toggleCollapsed} />
            </IconBox>
          </div>
        </div>

        {tip && (
          <div
            key={tip.text}
            role="tooltip"
            className="sb-tooltip pointer-events-none fixed left-18 z-50 -translate-y-1/2 whitespace-nowrap rounded-chip bg-inverse px-2 py-1 text-caption font-medium text-inverse-text shadow-md"
            style={{ top: tip.top }}
          >
            {tip.text}
          </div>
        )}
      </aside>
    </TipContext.Provider>
  );
}

function IconBox({ children }) {
  return <span className="relative grid w-8 shrink-0 place-items-center">{children}</span>;
}

function BusinessRow({ current, businesses }) {
  const tipProps = useTip(current.name);
  const multi = businesses.length > 1;
  return (
    <div className="relative flex h-14 items-center px-2" {...tipProps}>
      <IconBox>
        <Logo />
      </IconBox>
      <span className="sb-fade ml-2 min-w-0 flex-1 truncate text-body font-semibold text-sidebar-strong">{current.name}</span>
      {multi && <CaretUpDown size={14} aria-hidden="true" className="sb-fade shrink-0 text-sidebar-muted" />}
      {multi && (
        <select
          aria-label="Switch business"
          className="sb-focus absolute inset-0 cursor-pointer rounded-control opacity-0"
          value={current._id}
          onChange={(e) => {
            businessStore.set(e.target.value);
            window.location.reload();
          }}
        >
          {businesses.map((b) => (
            <option key={b._id} value={b._id}>
              {b.name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

function Group({ label, children }) {
  return (
    <div className="mt-6">
      <div className="sb-group-label">
        <div>
          <div className="mb-1 whitespace-nowrap pl-4 text-caption font-medium text-sidebar-muted">{label}</div>
        </div>
      </div>
      <div className="space-y-px">{children}</div>
    </div>
  );
}

function Item({ to, icon: Icon, label, count, urgent, countLabel, active }) {
  const showUrgent = urgent && count > 0;
  const tipText = count > 0 ? `${label} · ${count}${countLabel ? ` ${countLabel}` : ''}` : label;
  const tipProps = useTip(tipText);

  const render = (isActive) => (
    <>
      <IconBox>
        <span className="relative inline-flex">
          <Icon size={17} weight={isActive ? 'fill' : 'regular'} aria-hidden="true" className={`sb-icon ${isActive ? 'sb-icon-on text-sidebar-strong' : ''}`} />
          {showUrgent && <span className="sb-rail-dot absolute -right-1 -top-1 h-2 w-2 rounded-full bg-warning-badge ring-2 ring-sidebar" />}
        </span>
      </IconBox>
      <span className="sb-fade ml-2 truncate">{label}</span>
      {count > 0 &&
        (showUrgent ? (
          <span className={`${COUNT} bg-warning-badge font-semibold text-warning-on`}>{count}</span>
        ) : (
          <span className={`${COUNT} font-medium text-sidebar-muted`}>{count}</span>
        ))}
    </>
  );

  // Inbox views decide their own active state (based on ?mode=).
  if (active !== undefined) {
    return (
      <Link to={to} aria-label={tipText} aria-current={active ? 'page' : undefined} className={`${ROW} ${active ? ACTIVE : IDLE}`} {...tipProps}>
        {render(active)}
      </Link>
    );
  }
  return (
    <NavLink to={to} aria-label={tipText} className={({ isActive }) => `${ROW} ${isActive ? ACTIVE : IDLE}`} {...tipProps}>
      {({ isActive }) => render(isActive)}
    </NavLink>
  );
}

function AgentRow({ agent, onToggle }) {
  const on = Boolean(agent?.enabled);
  const name = agent?.displayName || 'AI agent';
  const tipProps = useTip(`${name} · ${on ? 'On' : 'Paused'}`);
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={!agent}
      role="switch"
      aria-checked={on}
      aria-label={`${name} is ${on ? 'replying to customers' : 'paused'}. ${on ? 'Pause' : 'Resume'}.`}
      className={`${ROW} ${on ? 'text-sidebar-text' : 'text-sidebar-muted'} hover:bg-sidebar-hover hover:text-sidebar-strong disabled:cursor-wait`}
      {...tipProps}
    >
      <IconBox>
        <Sparkle size={17} weight={on ? 'fill' : 'regular'} aria-hidden="true" className={`sb-icon ${on ? 'sb-icon-on text-sidebar-strong' : ''}`} />
      </IconBox>
      <span className="sb-fade ml-2 truncate">
        {name} <span className="text-sidebar-muted">· {agent ? (on ? 'On' : 'Paused') : '…'}</span>
      </span>
      <span aria-hidden="true" className={`sb-fade ml-auto inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors duration-(--dur-fast) ${on ? 'bg-sidebar-strong' : 'bg-sidebar-track'}`}>
        <span className={`h-3 w-3 rounded-full bg-sidebar shadow-xs transition-transform duration-(--dur-base) ease-out ${on ? 'translate-x-3.5' : 'translate-x-0.5'}`} />
      </span>
    </button>
  );
}

function ChannelRow({ channel, label, on }) {
  const tipProps = useTip(`${label} · ${on ? 'Connected' : 'Off'}`);
  return (
    <Link to="/settings" aria-label={`${label}: ${on ? 'connected' : 'not connected'}`} className={`${ROW} ${IDLE}`} {...tipProps}>
      <IconBox>
        <ChannelLogo channel={channel} size={16} className={`sb-icon ${on ? '' : 'opacity-40 grayscale'}`} />
      </IconBox>
      <span className="sb-fade ml-2 truncate">{label}</span>
      {!on && <span className="sb-fade ml-auto text-caption font-medium text-sidebar-muted">Off</span>}
    </Link>
  );
}

/* ── Account ──────────────────────────────────────────────────────── */

const ROLE_LABELS = { owner: 'Owner', admin: 'Admin', agent: 'Agent', member: 'Member' };

/** The server doesn't store roles yet: the business owner is "Owner", anyone else is a "Member". */
function roleOf(me, business) {
  if (me?.user?.role) return me.user.role;
  if (me?.userId && business?.ownerId) return business.ownerId === me.userId ? 'owner' : 'member';
  return null;
}

/** Signed-in (Clerk) version: real name, email and sign out. */
function ClerkAccount({ me, current, plan, onShortcuts }) {
  const { user } = useUser();
  const { signOut } = useClerk();
  return (
    <AccountMenu
      name={user?.fullName || user?.primaryEmailAddress?.emailAddress || 'You'}
      email={user?.primaryEmailAddress?.emailAddress}
      role={roleOf(me, current)}
      plan={plan}
      onShortcuts={onShortcuts}
      onSignOut={() => signOut({ redirectUrl: '/' })}
    />
  );
}

function AccountMenu({ name, email, role, plan, onShortcuts, onSignOut }) {
  const navigate = useNavigate();
  const badge = planLabel(plan);
  const sub = [ROLE_LABELS[role], badge].filter(Boolean).join(' · ');
  const tipProps = useTip(sub ? `${name} · ${sub}` : name);

  return (
    <Menu
      side="top"
      align="left"
      className="w-full"
      trigger={(props) => (
        <button {...props} type="button" className={`${ROW_BASE} ${IDLE} h-12`} aria-label={`Account: ${name}${sub ? `, ${sub}` : ''}`} {...tipProps}>
          <IconBox>
            <span className="grid h-7 w-7 place-items-center rounded-full bg-sidebar-active text-caption font-semibold text-sidebar-strong" aria-hidden="true">
              {initials(name)}
            </span>
          </IconBox>
          <span className="sb-fade ml-2 min-w-0 flex-1 text-left">
            <span className="block truncate text-meta font-medium text-sidebar-strong">{name}</span>
            {sub && <span className="block truncate text-caption text-sidebar-muted">{sub}</span>}
          </span>
          <CaretUpDown size={14} aria-hidden="true" className="sb-fade shrink-0 text-sidebar-muted" />
        </button>
      )}
      items={[
        ...(email ? [{ heading: email }] : []),
        { label: 'Settings', icon: GearSix, onClick: () => navigate('/settings/general') },
        { label: 'Team', icon: Users, onClick: () => navigate('/settings/team') },
        { label: 'Billing', icon: CreditCard, onClick: () => navigate('/settings/billing') },
        { label: 'Keyboard shortcuts', icon: Keyboard, onClick: onShortcuts },
        ...(DEMO ? [{ label: 'Exit demo', icon: Flask, onClick: () => window.location.assign('/?demo=off') }] : []),
        ...(onSignOut ? [{ label: 'Sign out', icon: SignOut, onClick: onSignOut }] : []),
      ]}
    />
  );
}

function CollapseButton({ collapsed, onClick }) {
  const tipProps = useTip('Expand sidebar');
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
      aria-expanded={!collapsed}
      className="tap sb-focus grid h-8 w-8 place-items-center rounded-control text-sidebar-muted transition-colors duration-(--dur-fast) hover:bg-sidebar-hover hover:text-sidebar-strong active:bg-sidebar-active"
      {...tipProps}
    >
      <SidebarSimple size={17} aria-hidden="true" className="sb-icon" />
    </button>
  );
}

const TAB = 'focus-ring relative flex h-full flex-1 flex-col items-center justify-center gap-1 rounded-control text-caption font-medium transition-colors duration-(--dur-fast)';

/** Translucent bottom tab bar for phones (the sidebar is hidden below md). */
function MobileTabBar() {
  const navigate = useNavigate();
  const location = useLocation();
  const waiting = useFetch('/conversations?mode=human', { interval: 15000 }).data?.length || 0;
  const moreActive = MORE.some((m) => location.pathname.startsWith(m.to));

  return (
    <nav aria-label="Main navigation" className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/90 pb-safe backdrop-blur md:hidden">
      <div className="flex h-14 items-stretch gap-1 px-2 py-1">
        {TABS.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} className={({ isActive }) => `${TAB} ${isActive ? 'text-accent-text' : 'text-secondary hover:text-primary'}`}>
            {({ isActive }) => (
              <>
                <span className="relative">
                  <Icon size={22} weight={isActive ? 'fill' : 'regular'} aria-hidden="true" />
                  {to === '/inbox' && waiting > 0 && (
                    <span className="absolute -right-2 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-warning-badge px-1 text-caption font-semibold leading-none text-warning-on">{waiting}</span>
                  )}
                </span>
                {label}
                {to === '/inbox' && waiting > 0 && <span className="sr-only">, {waiting} waiting for you</span>}
              </>
            )}
          </NavLink>
        ))}
        <Menu
          side="top"
          className="flex flex-1"
          trigger={(props) => (
            <button {...props} type="button" className={`${TAB} ${moreActive ? 'text-accent-text' : 'text-secondary hover:text-primary'}`}>
              <DotsThreeCircle size={22} weight={moreActive ? 'fill' : 'regular'} aria-hidden="true" />
              More
            </button>
          )}
          items={MORE.map((m) => ({ label: m.label, icon: m.icon, onClick: () => navigate(m.to) }))}
        />
      </div>
    </nav>
  );
}

export default function App() {
  if (!CLERK_ENABLED) return <Shell />;
  return (
    <>
      <SignedIn>
        <Shell />
      </SignedIn>
      <SignedOut>
        <FullScreen>
          <div className="flex flex-col items-center text-center">
            <Logo className="mb-4 h-10 w-10 text-body-lg" />
            <h1 className="text-heading font-semibold">Closer</h1>
            <p className="mb-8 mt-1 text-body text-secondary">Your AI sales agent for WhatsApp and Instagram</p>
            <SignIn routing="hash" />
          </div>
        </FullScreen>
      </SignedOut>
    </>
  );
}
