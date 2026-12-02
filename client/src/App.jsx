import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { SignedIn, SignedOut, SignIn, useClerk, useUser } from '@clerk/clerk-react';
import {
  ChartColumn,
  ChevronsUpDown,
  CircleCheck,
  CreditCard,
  Ellipsis,
  FlaskConical,
  Hand,
  Inbox as InboxIcon,
  Keyboard,
  LogOut,
  MessagesSquare,
  Package,
  PanelLeft,
  Receipt,
  RotateCw,
  Settings as SettingsIcon,
  Sparkles,
  Users,
  WifiOff,
} from 'lucide-react';
import { ChannelLogo } from './components/ChannelBadge';
import { Button, Menu, Skeleton, initials } from './components/ui';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/shadcn/dropdown-menu';
import { Badge } from '@/components/shadcn/badge';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  useSidebar,
} from '@/components/shadcn/sidebar';
import { cn } from '@/lib/utils';
import PagePlaceholder from './components/PagePlaceholder';
import ShortcutsModal from './pages/inbox/ShortcutsModal';
import { planLabel } from './lib/plans';
import { CLERK_ENABLED, DEMO, businessStore, useApi } from './lib/api';
import { useFetch } from './lib/hooks';
import { toast } from './components/Toast';
import Onboarding from './pages/Onboarding';

// Loaded on demand so the first download stays small. Settings only loads when opened.
const Inbox = lazy(() => import('./pages/inbox/index.jsx'));
const Settings = lazy(() => import('./pages/settings/index.jsx'));

/** Shown for the moment a lazily-loaded page takes to arrive. */
function PageFallback() {
  return <div className="flex-1 bg-surface" role="status" aria-label="Loading" />;
}

// Pages still being redesigned show a calm placeholder instead of a blank screen.
const PLACEHOLDERS = [
  { path: '/brief', title: 'Money Brief', icon: ChartColumn, hint: 'Your daily summary of sales, unpaid links and busy hours is coming back soon.' },
  { path: '/orders', title: 'Orders', icon: Receipt, hint: 'Payment links still work from any chat. You can see each customer’s orders in the Inbox.' },
  { path: '/customers', title: 'Customers', icon: Users, hint: 'Customer details are still saved and shown next to every chat in the Inbox.' },
  { path: '/products', title: 'Products', icon: Package, hint: 'Your products are unchanged, and the AI keeps selling them while this page is rebuilt.' },
];

// Mobile bottom tab bar: three primary destinations plus "More".
const TABS = [
  { to: '/inbox', label: 'Inbox', icon: MessagesSquare },
  { to: '/orders', label: 'Orders', icon: Receipt },
  { to: '/customers', label: 'Customers', icon: Users },
];
const MORE = [
  { to: '/brief', label: 'Money Brief', icon: ChartColumn },
  { to: '/products', label: 'Products', icon: Package },
  { to: '/settings', label: 'Settings', icon: SettingsIcon },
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
// The icon rail is the default; the sidebar only starts expanded if you chose that before.
const sidebarCollapsed = () => storage.get('closer.sidebar') !== 'expanded';

/** Brand mark. */
function Logo({ className = 'size-8 text-meta' }) {
  return (
    <div aria-hidden="true" className={cn('grid shrink-0 place-items-center rounded-lg bg-accent font-semibold text-on-accent', className)}>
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
    <div className="flex h-full bg-sidebar" role="status" aria-label="Loading Closer">
      <div className={cn('hidden shrink-0 md:block', sidebarCollapsed() ? 'w-14' : 'w-64')} />
      <div className="w-full shrink-0 space-y-1 border-r border-border bg-surface px-2 py-16 md:mt-2 md:w-80 md:rounded-tl-2xl md:border-t md:border-l">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex gap-3 px-3 py-3">
            <Skeleton className="size-8 rounded-full" />
            <div className="flex-1 space-y-2 pt-1">
              <Skeleton className="h-3 w-2/5" />
              <Skeleton className="h-3 w-4/5" />
            </div>
          </div>
        ))}
      </div>
      <div className="hidden flex-1 bg-surface md:mt-2 md:block md:border-t" />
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
          <div className="mx-auto mb-4 grid size-12 place-items-center rounded-xl border border-border bg-surface text-icon shadow-xs">
            <WifiOff size={22} aria-hidden="true" />
          </div>
          <h1 className="text-body-lg font-semibold">Can't reach Closer's server</h1>
          <p className="mt-1 text-body text-secondary">Check that the backend is running, then try again. You can also explore with sample data.</p>
          <p className="mt-2 text-meta text-tertiary">{state.error}</p>
          <div className="mt-6 flex justify-center gap-2">
            <Button icon={RotateCw} onClick={load}>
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

// Shown behind Settings when it's opened straight from a link or bookmark.
const DEFAULT_PAGE = { pathname: '/inbox', search: '', hash: '', state: null, key: 'default' };

function Layout({ current, businesses, me }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [open, setOpen] = useState(() => !sidebarCollapsed());

  // Settings is a modal: while the URL is /settings/…, keep rendering the page you came
  // from underneath it. <Routes location> also makes useLocation/useSearchParams inside
  // that page see its own URL, so e.g. the Inbox keeps its ?mode= view.
  const inSettings = location.pathname.startsWith('/settings');
  const lastPage = useRef(DEFAULT_PAGE);
  if (!inSettings) lastPage.current = location;
  const page = inSettings ? lastPage.current : location;

  const closeSettings = () => {
    // Opened from inside the app: go Back, so the history has no extra entry.
    // Opened from a link/bookmark: there's nothing to go back to, so replace with the Inbox.
    if (lastPage.current.key !== 'default') navigate(-1);
    else navigate(`${DEFAULT_PAGE.pathname}`, { replace: true });
  };

  // Inside a chat on a phone, the chat gets the whole screen (no tab bar).
  const inThread = /^\/inbox\/[^/]+/.test(page.pathname);

  const onOpenChange = (next) => {
    setOpen(next);
    storage.set('closer.sidebar', next ? 'expanded' : 'collapsed');
  };

  return (
    <SidebarProvider open={open} onOpenChange={onOpenChange} className="h-full min-h-0 bg-sidebar">
      <AppSidebar current={current} businesses={businesses} me={me} onShortcuts={() => setShortcutsOpen(true)} />
      {/* The "bend": on wider screens the content is a panel resting on the warm frame,
          with a large rounded top-left corner, a hairline edge and a soft shadow. */}
      <main
        className={cn(
          'flex min-w-0 flex-1 flex-col bg-surface',
          'md:mt-2 md:overflow-hidden md:rounded-tl-2xl md:border-t md:border-l md:border-border md:shadow-sm',
          !inThread && 'pb-tabbar md:pb-0'
        )}
      >
        <Suspense fallback={<PageFallback />}>
          <Routes location={page}>
            <Route path="/" element={<Navigate to="/inbox" replace />} />
            <Route path="/inbox" element={<Inbox />} />
            <Route path="/inbox/:id" element={<Inbox />} />
            {PLACEHOLDERS.map((p) => (
              <Route key={p.path} path={p.path} element={<PagePlaceholder title={p.title} icon={p.icon} hint={p.hint} />} />
            ))}
            <Route path="*" element={<Navigate to="/inbox" replace />} />
          </Routes>
        </Suspense>
      </main>
      {!inThread && <MobileTabBar />}
      {inSettings && (
        <Suspense fallback={null}>
          <Routes>
            <Route path="/settings" element={<Navigate to="/settings/general" replace />} />
            <Route path="/settings/:section" element={<Settings onClose={closeSettings} />} />
          </Routes>
        </Suspense>
      )}
      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}
    </SidebarProvider>
  );
}

/* ───────────────────────────── Sidebar ───────────────────────────── */

const INBOX_VIEWS = [
  { mode: '', label: 'All', icon: InboxIcon },
  { mode: 'human', label: 'Needs you', icon: Hand, urgent: true },
  { mode: 'ai', label: 'AI handling', icon: Sparkles },
  { mode: 'closed', label: 'Closed', icon: CircleCheck },
];

function AppSidebar({ current, businesses, me, onShortcuts }) {
  const api = useApi();
  const location = useLocation();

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
  const isActive = (to) => location.pathname === to || location.pathname.startsWith(`${to}/`);

  return (
    // No border: the sidebar and the frame around the content panel are one warm surface.
    <Sidebar collapsible="icon" aria-label="Main navigation" className="group-data-[side=left]:border-r-0">
      <SidebarHeader>
        <BusinessSwitcher current={current} businesses={businesses} />
        <SidebarMenu>
          <AgentRow agent={agent} onToggle={toggleAgent} />
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <NavGroup label="Inbox" first>
          {INBOX_VIEWS.map((v) => (
            <NavItem
              key={v.label}
              to={v.mode ? `/inbox?mode=${v.mode}` : '/inbox'}
              icon={v.icon}
              label={v.label}
              count={counts[v.mode]}
              urgent={v.urgent}
              active={onInbox && (params.get('mode') || '') === v.mode}
            />
          ))}
        </NavGroup>

        <NavGroup label="Sell">
          <NavItem to="/orders" icon={Receipt} label="Orders" count={pendingOrders.data?.length} countLabel="awaiting payment" active={isActive('/orders')} />
          <NavItem to="/products" icon={Package} label="Products" active={isActive('/products')} />
          <NavItem to="/customers" icon={Users} label="Customers" active={isActive('/customers')} />
        </NavGroup>

        <NavGroup label="Insights">
          <NavItem to="/brief" icon={ChartColumn} label="Money Brief" active={isActive('/brief')} />
        </NavGroup>

        <NavGroup label="Channels">
          <ChannelRow channel="whatsapp" label="WhatsApp" on={channels?.whatsapp?.enabled && channels?.whatsapp?.hasToken} />
          <ChannelRow channel="instagram" label="Instagram" on={channels?.instagram?.enabled && channels?.instagram?.hasToken} />
        </NavGroup>

        {/* Settings is navigation, so it lives with the nav — pushed to the bottom, no divider. */}
        <SidebarGroup className="mt-auto">
          <SidebarMenu>
            <NavItem to="/settings" icon={SettingsIcon} label="Settings" active={isActive('/settings')} />
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>

      {/* The footer holds only the signed-in person. Spacing separates it; no border. */}
      <SidebarFooter>
        <SidebarMenu>
          {CLERK_ENABLED ? (
            <ClerkAccount me={me} current={current} plan={business.data?.plan} onShortcuts={onShortcuts} />
          ) : (
            <AccountMenu name={me?.user?.name || 'You'} email={me?.user?.email} role={roleOf(me, current)} plan={business.data?.plan} onShortcuts={onShortcuts} />
          )}
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

function NavGroup({ label, children, first = false }) {
  return (
    <SidebarGroup>
      {/* Rail mode: labels fade away, so a short divider separates the groups instead. */}
      {!first && <div aria-hidden="true" className="mx-auto mb-2 hidden h-px w-6 bg-border-strong group-data-[collapsible=icon]:block" />}
      <SidebarGroupLabel>{label}</SidebarGroupLabel>
      <SidebarMenu>{children}</SidebarMenu>
    </SidebarGroup>
  );
}

// Active item = a white tile with a soft shadow, in both rail and expanded mode.
const ACTIVE_TILE = 'data-[active=true]:bg-surface data-[active=true]:text-sidebar-strong data-[active=true]:shadow-sm data-[active=true]:hover:bg-surface';
const COUNT_BADGE = 'grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-caption leading-none font-semibold text-on-accent tabular-nums';

function NavItem({ to, icon: Icon, label, count, urgent, countLabel, active }) {
  const showUrgent = urgent && count > 0;
  const tipText = count > 0 ? `${label} · ${count}${countLabel ? ` ${countLabel}` : ''}` : label;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={active} tooltip={tipText} className={ACTIVE_TILE}>
        <Link to={to} aria-label={tipText} aria-current={active ? 'page' : undefined}>
          <Icon strokeWidth={active ? 2.25 : 2} aria-hidden="true" />
          <span>{label}</span>
        </Link>
      </SidebarMenuButton>
      {count > 0 &&
        (showUrgent ? (
          <SidebarMenuBadge className="top-2! bg-transparent px-0">
            <span className={COUNT_BADGE}>{count}</span>
          </SidebarMenuBadge>
        ) : (
          <SidebarMenuBadge className="text-sidebar-muted">{count}</SidebarMenuBadge>
        ))}
      {/* Rail mode hides the count column, so urgent counts sit on the icon's corner instead. */}
      {showUrgent && (
        <span aria-hidden="true" className={cn(COUNT_BADGE, 'pointer-events-none absolute -top-1 -right-1 hidden ring-2 ring-sidebar group-data-[collapsible=icon]:grid')}>
          {count > 9 ? '9+' : count}
        </span>
      )}
    </SidebarMenuItem>
  );
}

function BusinessSwitcher({ current, businesses }) {
  const multi = businesses.length > 1;
  const content = (
    <>
      <Logo />
      <span className="min-w-0 flex-1 truncate text-body font-semibold text-sidebar-strong">{current.name}</span>
      {multi && <ChevronsUpDown className="ml-auto text-sidebar-muted" aria-hidden="true" />}
    </>
  );

  return (
    <SidebarMenu>
      <SidebarMenuItem className="flex items-center gap-1">
        <div className="min-w-0 flex-1">
        {multi ? (
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <SidebarMenuButton size="lg" aria-label={`Business: ${current.name}. Switch business`} className="data-[state=open]:bg-sidebar-accent">
                {content}
              </SidebarMenuButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" side="bottom" className="w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg border-border">
              <DropdownMenuLabel className="text-caption font-medium text-tertiary">Businesses</DropdownMenuLabel>
              {businesses.map((b) => (
                <DropdownMenuItem
                  key={b._id}
                  onSelect={() => {
                    if (b._id === current._id) return;
                    businessStore.set(b._id);
                    window.location.reload();
                  }}
                  className="gap-2 focus:bg-surface-active"
                >
                  <Logo className="size-6 text-caption" />
                  <span className="flex-1 truncate">{b.name}</span>
                  {b._id === current._id && <CircleCheck className="text-primary!" aria-hidden="true" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <SidebarMenuButton size="lg" asChild className="hover:bg-transparent active:bg-transparent">
            <div>{content}</div>
          </SidebarMenuButton>
        )}
        </div>
        <CollapseToggle />
      </SidebarMenuItem>
      {/* Collapsed rail: the toggle can't sit beside the logo, so it gets its own icon row. */}
      <ExpandItem />
    </SidebarMenu>
  );
}

function AgentRow({ agent, onToggle }) {
  const on = Boolean(agent?.enabled);
  const name = agent?.displayName || 'AI agent';
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        onClick={onToggle}
        disabled={!agent}
        role="switch"
        aria-checked={on}
        aria-label={`${name} is ${on ? 'replying to customers' : 'paused'}. ${on ? 'Pause' : 'Resume'}.`}
        tooltip={`${name} · ${on ? 'On' : 'Paused'}`}
        className={cn('disabled:cursor-wait', on ? 'text-sidebar-strong' : 'text-sidebar-muted')}
      >
        <Sparkles aria-hidden="true" className={on ? 'text-sidebar-strong' : ''} />
        <span className="flex-1 truncate">
          {name} <span className="text-sidebar-muted">· {agent ? (on ? 'On' : 'Paused') : '…'}</span>
        </span>
        {/* Visual-only switch (the whole row is the switch); matches shadcn's Switch. */}
        <span
          aria-hidden="true"
          className={cn(
            'inline-flex h-[1.15rem] w-8 shrink-0 items-center rounded-full shadow-xs transition-colors group-data-[collapsible=icon]:hidden',
            on ? 'bg-accent' : 'bg-input'
          )}
        >
          <span className={cn('size-4 rounded-full bg-background transition-transform', on ? 'translate-x-[calc(100%-2px)]' : 'translate-x-px')} />
        </span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

function ChannelRow({ channel, label, on }) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild tooltip={`${label} · ${on ? 'Connected' : 'Off'}`}>
        <Link to="/settings" aria-label={`${label}: ${on ? 'connected' : 'not connected'}`}>
          <ChannelLogo channel={channel} size={16} className={cn('shrink-0', !on && 'opacity-40 grayscale')} />
          <span className="flex-1 truncate">{label}</span>
          {!on && <span className="text-caption font-medium text-sidebar-muted">Off</span>}
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

/** Small icon button beside the business name (expanded sidebar only). */
function CollapseToggle() {
  const { toggleSidebar } = useSidebar();
  return (
    <button
      type="button"
      onClick={toggleSidebar}
      aria-label="Collapse sidebar"
      aria-expanded={true}
      title="Collapse sidebar (Ctrl+B)"
      className="tap focus-ring grid size-7 shrink-0 place-items-center rounded-md text-sidebar-muted transition-colors hover:bg-sidebar-accent hover:text-sidebar-strong group-data-[collapsible=icon]:hidden"
    >
      <PanelLeft size={16} aria-hidden="true" />
    </button>
  );
}

/** In the collapsed rail: an icon row under the logo that expands the sidebar again. */
function ExpandItem() {
  const { toggleSidebar } = useSidebar();
  return (
    <SidebarMenuItem className="hidden group-data-[collapsible=icon]:block">
      <SidebarMenuButton onClick={toggleSidebar} aria-label="Expand sidebar" aria-expanded={false} tooltip="Expand sidebar · Ctrl+B" className="text-sidebar-muted">
        <PanelLeft aria-hidden="true" />
        <span>Expand</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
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

/** People are round (businesses are square — see Logo). Same 32px box as the logo so the column lines up. */
function PersonAvatar({ name }) {
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-sidebar-active text-caption font-semibold text-sidebar-strong" aria-hidden="true">
      {initials(name)}
    </span>
  );
}

const MENU_ITEM = 'tap h-8 text-body focus:bg-surface-active';

function AccountMenu({ name, email, role, plan, onShortcuts, onSignOut }) {
  const navigate = useNavigate();
  const { isMobile } = useSidebar();
  const badge = planLabel(plan);
  // The role only says something once there's a team: owners see their email instead.
  const sub = role && role !== 'owner' ? ROLE_LABELS[role] : email;

  return (
    <SidebarMenuItem>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <SidebarMenuButton size="lg" aria-label={`Account: ${name}${role ? `, ${ROLE_LABELS[role]}` : ''}`} className="data-[state=open]:bg-sidebar-accent">
            <PersonAvatar name={name} />
            <span className="grid min-w-0 flex-1 text-left leading-tight">
              <span className="truncate text-meta font-medium text-sidebar-strong">{name}</span>
              {sub && <span className="truncate text-caption text-sidebar-muted">{sub}</span>}
            </span>
            <ChevronsUpDown className="ml-auto text-sidebar-muted" aria-hidden="true" />
          </SidebarMenuButton>
        </DropdownMenuTrigger>

        {/* Opens beside the sidebar (shadcn's NavUser pattern), starting with who is signed in. */}
        <DropdownMenuContent side={isMobile ? 'bottom' : 'right'} align="end" sideOffset={8} className="w-64 rounded-lg border-border">
          <DropdownMenuLabel className="p-0 font-normal">
            <div className="flex items-center gap-2 px-1 py-1.5">
              <PersonAvatar name={name} />
              <div className="grid min-w-0 flex-1 leading-tight">
                <span className="truncate text-meta font-semibold text-primary">{name}</span>
                {email && <span className="truncate text-caption text-tertiary">{email}</span>}
              </div>
              {badge && (
                <Badge variant="secondary" className="shrink-0">
                  {badge}
                </Badge>
              )}
            </div>
            {role && role !== 'owner' && <p className="px-1 pb-1 text-caption text-tertiary">{ROLE_LABELS[role]}</p>}
          </DropdownMenuLabel>
          <DropdownMenuSeparator className="bg-border" />
          <DropdownMenuGroup>
            <DropdownMenuItem className={MENU_ITEM} onSelect={() => navigate('/settings/team')}>
              <Users aria-hidden="true" /> Team
            </DropdownMenuItem>
            <DropdownMenuItem className={MENU_ITEM} onSelect={() => navigate('/settings/billing')}>
              <CreditCard aria-hidden="true" /> Billing
            </DropdownMenuItem>
            <DropdownMenuItem className={MENU_ITEM} onSelect={onShortcuts}>
              <Keyboard aria-hidden="true" /> Keyboard shortcuts
            </DropdownMenuItem>
            {DEMO && (
              <DropdownMenuItem className={MENU_ITEM} onSelect={() => window.location.assign('/?demo=off')}>
                <FlaskConical aria-hidden="true" /> Exit demo
              </DropdownMenuItem>
            )}
          </DropdownMenuGroup>
          {onSignOut && (
            <>
              <DropdownMenuSeparator className="bg-border" />
              <DropdownMenuItem className={MENU_ITEM} onSelect={onSignOut}>
                <LogOut aria-hidden="true" /> Sign out
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </SidebarMenuItem>
  );
}

/* ── Phone tab bar ────────────────────────────────────────────────── */

const TAB = 'focus-ring relative flex h-full flex-1 flex-col items-center justify-center gap-1 rounded-md text-caption font-medium transition-colors duration-(--dur-fast)';

/** Translucent bottom tab bar for phones (the sidebar is hidden below md). */
function MobileTabBar() {
  const navigate = useNavigate();
  const location = useLocation();
  const waiting = useFetch('/conversations?mode=human', { interval: 15000 }).data?.length || 0;
  const moreActive = MORE.some((m) => location.pathname.startsWith(m.to));

  return (
    <nav aria-label="Main navigation" className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/90 pb-safe backdrop-blur md:hidden">
      <div className="flex h-14 items-stretch gap-1 px-2 py-1">
        {TABS.map(({ to, label, icon: Icon }) => {
          const active = location.pathname.startsWith(to);
          return (
            <Link key={to} to={to} aria-current={active ? 'page' : undefined} className={cn(TAB, active ? 'text-primary' : 'text-tertiary hover:text-primary')}>
              <span className="relative">
                <Icon size={22} strokeWidth={active ? 2.25 : 1.75} aria-hidden="true" />
                {to === '/inbox' && waiting > 0 && (
                  <span className="absolute -top-1 -right-2 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-caption leading-none font-semibold text-on-accent">{waiting}</span>
                )}
              </span>
              {label}
              {to === '/inbox' && waiting > 0 && <span className="sr-only">, {waiting} waiting for you</span>}
            </Link>
          );
        })}
        <Menu
          side="top"
          className="flex flex-1"
          trigger={(props) => (
            <button {...props} type="button" className={cn(TAB, moreActive ? 'text-primary' : 'text-tertiary hover:text-primary')}>
              <Ellipsis size={22} strokeWidth={moreActive ? 2.25 : 1.75} aria-hidden="true" />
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
            <Logo className="mb-4 size-10 text-body-lg" />
            <h1 className="text-heading font-semibold tracking-tight">Closer</h1>
            <p className="mt-1 mb-8 text-body text-tertiary">Your AI sales agent for WhatsApp and Instagram</p>
            <SignIn routing="hash" />
          </div>
        </FullScreen>
      </SignedOut>
    </>
  );
}
