import { Suspense, lazy, useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { SignedIn, SignedOut, SignIn } from '@clerk/clerk-react';
import { ChartColumn, ChevronDown, Package, RotateCw, Users, WifiOff } from '@/lib/icons';
// The side nav uses Lucide (matching the Maritime design); the rest of the app uses Hugeicons
// from '@/lib/icons'. The "Lu" prefix keeps the two sets apart in this file.
import {
  CircleHelp as LuHelp,
  Ellipsis as LuEllipsis,
  Inbox as LuInbox,
  Layers as LuLayers,
  LayoutDashboard as LuDashboard,
  Settings as LuSettings,
  ShoppingBag as LuShoppingBag,
  Truck as LuTruck,
} from 'lucide-react';
import { Button, Menu, Skeleton } from './components/ui';
import { SidebarProvider } from '@/components/shadcn/sidebar';
import { cn } from '@/lib/utils';
import PagePlaceholder from './components/PagePlaceholder';
import ShortcutsModal from './pages/inbox/ShortcutsModal';
import { API_URL, CLERK_ENABLED, businessStore, useApi, useLiveStream } from './lib/api';
import { useFetch } from './lib/hooks';
import Onboarding from './pages/Onboarding';
import Logo from './components/Logo';
import { AppSidebar, URGENT_PILL, useSearchShortcut } from './components/AppSidebar';

// Loaded on demand so the first download stays small. Settings only loads when opened.
const Home = lazy(() => import('./pages/home/index.jsx'));
const Inbox = lazy(() => import('./pages/inbox/index.jsx'));
const Orders = lazy(() => import('./pages/orders/index.jsx'));
const Customers = lazy(() => import('./pages/customers/index.jsx'));
const Products = lazy(() => import('./pages/products/index.jsx'));
const Delivery = lazy(() => import('./pages/delivery/index.jsx'));
const Settings = lazy(() => import('./pages/settings/index.jsx'));
const Brief = lazy(() => import('./pages/brief/index.jsx'));

/** Shown for the moment a lazily-loaded page takes to arrive. */
function PageFallback() {
  return <div className="flex-1" role="status" aria-label="Loading" />;
}

// Pages still being redesigned show a calm placeholder instead of a blank screen.
const PLACEHOLDERS = [
  {
    path: '/stock',
    title: 'Stock',
    icon: LuLayers,
    hint: 'Track what’s running low across your products. Coming soon.',
  },
  { path: '/help', title: 'Help', icon: LuHelp, hint: 'Guides and support are coming soon.' },
];

// Phone bottom tab bar: three primary destinations plus "More".
const TABS = [
  { to: '/home', label: 'Dashboard', icon: LuDashboard },
  { to: '/inbox', label: 'Inbox', icon: LuInbox },
  { to: '/orders', label: 'Orders', icon: LuShoppingBag },
];
const MORE = [
  { to: '/brief', label: 'Money Brief', icon: ChartColumn },
  { to: '/customers', label: 'Customers', icon: Users },
  { to: '/products', label: 'Products', icon: Package },
  { to: '/delivery', label: 'Delivery zones', icon: LuTruck },
  { to: '/settings', label: 'Settings', icon: LuSettings },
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
// The side nav starts expanded unless you collapsed it to the icon rail before.
const sidebarCollapsed = () => storage.get('closer.sidebar') === 'collapsed';

function FullScreen({ children }) {
  return <div className="grid h-full place-items-center bg-bg p-6">{children}</div>;
}

/** Mirrors the real layout (white side nav, fog canvas) so nothing jumps when the app finishes loading. */
function AppSkeleton() {
  const collapsed = sidebarCollapsed();
  return (
    <div className="flex h-full bg-bg" role="status" aria-label="Loading Closer">
      <aside
        className={cn(
          'hidden shrink-0 border-r border-sidebar-border bg-sidebar md:flex md:flex-col',
          collapsed ? 'w-14' : 'w-64'
        )}
      >
        <div className={cn('flex items-center gap-2 px-3 pt-4 pb-5', collapsed && 'flex-col px-2')}>
          <Skeleton className="size-8 shrink-0 rounded-control" />
          {!collapsed && (
            <div className="min-w-0 flex-1 space-y-1">
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-3 w-28" />
            </div>
          )}
          <Skeleton className="size-8 shrink-0 rounded-md" />
        </div>
        <nav className={cn('min-h-0 flex-1 space-y-4 overflow-hidden px-3', collapsed && 'px-2')}>
          <div>
            {!collapsed && <Skeleton className="mb-2 h-3 w-12" />}
            <div className={cn('space-y-1', collapsed && 'space-y-2')}>
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className={cn('flex h-9 items-center gap-3 rounded-md px-2', collapsed && 'justify-center px-0')}
                >
                  <Skeleton className="size-[18px] shrink-0 rounded-sm" />
                  {!collapsed && <Skeleton className={cn('h-3.5', i === 1 ? 'w-20' : i === 5 ? 'w-28' : 'w-16')} />}
                  {!collapsed && (i === 1 || i === 2) && <Skeleton className="ml-auto h-5 w-7 rounded-full" />}
                </div>
              ))}
            </div>
          </div>
          <div className={cn(!collapsed && 'border-t border-sidebar-border pt-3')}>
            {!collapsed && <Skeleton className="mb-2 h-3 w-16" />}
            <div className={cn('space-y-2', collapsed && 'space-y-3 pt-3')}>
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className={cn('flex h-8 items-center gap-3 px-2', collapsed && 'justify-center px-0')}>
                  <Skeleton className={cn('size-5 shrink-0', collapsed ? 'rounded-md' : 'rounded-sm')} />
                  {!collapsed && <Skeleton className="h-3.5 w-20" />}
                  {!collapsed && <Skeleton className="ml-auto size-2 rounded-full" />}
                </div>
              ))}
            </div>
          </div>
        </nav>
        <div className={cn('flex items-center gap-2 border-t border-sidebar-border p-3', collapsed && 'flex-col p-2')}>
          <Skeleton className="size-8 shrink-0 rounded-full" />
          {!collapsed && (
            <div className="min-w-0 flex-1 space-y-1">
              <Skeleton className="h-3.5 w-20" />
              <Skeleton className="h-3 w-24" />
            </div>
          )}
          <Skeleton className="size-8 shrink-0 rounded-md" />
        </div>
      </aside>

      <div className="min-w-0 flex-1 overflow-y-auto">
        <div className="page-wrap px-4 pt-6 pb-16 sm:px-6 lg:px-8">
          <header className="flex flex-wrap items-center justify-between gap-4 pb-6">
            <div className="space-y-2">
              <Skeleton className="h-8 w-52" />
              <Skeleton className="h-4 w-72 max-w-full" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Skeleton className="h-10 w-64 max-w-full rounded-xs" />
              <Skeleton className="h-10 w-32 rounded-xs" />
              <Skeleton className="h-10 w-36 rounded-xs" />
            </div>
          </header>

          <section aria-label="Loading dashboard metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="relative rounded-card border border-border bg-surface p-5 shadow-xs">
                <Skeleton className="absolute top-5 right-5 size-[18px] rounded-sm" />
                <Skeleton className="h-4 w-24" />
                <Skeleton className="mt-3 h-8 w-32" />
                <div className="mt-3 flex items-center gap-2">
                  <Skeleton className="h-5 w-12 rounded-full" />
                  <Skeleton className="h-3.5 w-28" />
                </div>
              </div>
            ))}
          </section>

          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <section
              aria-label="Loading revenue chart"
              className="rounded-card border border-border bg-surface p-5 shadow-xs lg:col-span-2"
            >
              <div className="mb-4 flex items-center justify-between gap-4">
                <Skeleton className="h-5 w-32" />
                <div className="flex gap-4">
                  <Skeleton className="h-4 w-12" />
                  <Skeleton className="h-4 w-32" />
                </div>
              </div>
              <div className="relative h-64 pl-12 pb-7 pt-2">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="absolute inset-x-12 border-t border-border-subtle"
                    style={{ top: `${12 + i * 22}%` }}
                  />
                ))}
                <div className="absolute inset-y-2 left-0 flex flex-col justify-between pb-7">
                  <Skeleton className="h-3 w-8" />
                  <Skeleton className="h-3 w-8" />
                  <Skeleton className="h-3 w-8" />
                  <Skeleton className="h-3 w-8" />
                </div>
                <div className="relative flex h-full items-end justify-around gap-2 px-2 pb-1">
                  {[48, 66, 38, 79, 54, 88, 62].map((height, i) => (
                    <div key={i} className="flex h-full w-full max-w-12 items-end justify-center">
                      <div
                        className="flex w-6 flex-col justify-end overflow-hidden rounded-t-sm"
                        style={{ height: `${height}%` }}
                      >
                        <Skeleton className="h-1/3 w-full rounded-none" />
                        <Skeleton className="h-2/3 w-full rounded-none bg-surface-active" />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="absolute inset-x-12 bottom-0 flex justify-between">
                  <Skeleton className="h-3 w-7" />
                  <Skeleton className="h-3 w-7" />
                  <Skeleton className="h-3 w-7" />
                  <Skeleton className="h-3 w-7" />
                  <Skeleton className="h-3 w-7" />
                  <Skeleton className="h-3 w-7" />
                  <Skeleton className="h-3 w-7" />
                </div>
              </div>
            </section>
            <section
              aria-label="Loading items needing attention"
              className="rounded-card border border-border bg-surface p-5 shadow-xs"
            >
              <div className="mb-4 flex items-center justify-between">
                <Skeleton className="h-5 w-20" />
                <Skeleton className="h-4 w-20" />
              </div>
              <div className="space-y-1">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="flex gap-3 rounded-control p-3">
                    <Skeleton className="size-8 shrink-0 rounded-full" />
                    <div className="min-w-0 flex-1 space-y-2 pt-0.5">
                      <div className="flex justify-between gap-3">
                        <Skeleton className="h-3.5 w-24" />
                        <Skeleton className="h-3 w-12" />
                      </div>
                      <Skeleton className="h-3.5 w-full" />
                      <Skeleton className="h-3.5 w-3/4" />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <section
            aria-label="Loading recent orders"
            className="mt-4 rounded-card border border-border bg-surface p-5 shadow-xs"
          >
            <div className="mb-4 flex items-center justify-between">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-4 w-16" />
            </div>
            <div className="-mx-5 overflow-hidden">
              <div className="grid grid-cols-[1.1fr_1fr_1.6fr_1fr_1fr_.8fr] gap-3 border-y border-border bg-surface-sunken px-5 py-3">
                {[20, 22, 18, 24, 16, 14].map((width, i) => (
                  <Skeleton key={i} className="h-3.5" style={{ width: `${width * 4}px` }} />
                ))}
              </div>
              <div className="divide-y divide-border-subtle">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="grid grid-cols-[1.1fr_1fr_1.6fr_1fr_1fr_.8fr] items-center gap-3 px-5 py-3.5">
                    <Skeleton className="h-3.5 w-24" />
                    <div className="flex items-center gap-2">
                      <Skeleton className="size-7 rounded-full" />
                      <Skeleton className="h-3.5 w-20" />
                    </div>
                    <Skeleton className="h-3.5 w-32 max-w-full" />
                    <Skeleton className="h-3.5 w-16" />
                    <Skeleton className="h-6 w-24 rounded-full" />
                    <Skeleton className="ml-auto h-3.5 w-16" />
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

const RETRY_SECONDS = 5;

/**
 * Shown when the first request fails. If the server didn't answer at all, it quietly retries every
 * few seconds, so starting the backend is enough: the app loads on its own. On a developer's
 * machine it also says how to start the server.
 */
function ServerError({ error, unreachable, onRetry }) {
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(RETRY_SECONDS);
  const [details, setDetails] = useState(false);

  const retry = async () => {
    setBusy(true);
    await onRetry(); // on success, Shell swaps this card out; on failure we stay and count down again
    setBusy(false);
    setLeft(RETRY_SECONDS);
  };

  useEffect(() => {
    if (!unreachable || busy) return undefined;
    if (left <= 0) {
      retry();
      return undefined;
    }
    const t = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left, busy, unreachable]);

  const title = unreachable ? "Closer's server isn't responding" : "Closer couldn't load your account";
  const body = unreachable
    ? "We couldn't connect to the server. It may be starting up or offline. We'll keep trying."
    : 'The server answered with an error. Try again, and if it keeps happening, contact support.';

  return (
    <FullScreen>
      <div className="w-full max-w-md rounded-card border border-border bg-surface p-8 shadow-sm">
        <div className="mb-5 grid size-11 place-items-center rounded-xl bg-warning-subtle text-warning-text">
          <WifiOff size={20} aria-hidden="true" />
        </div>
        <h1 className="text-body-lg font-semibold text-primary">{title}</h1>
        <p className="mt-1.5 text-body text-secondary">{body}</p>

        {/* Only on a developer's machine: how to bring the backend up. */}
        {import.meta.env.DEV && unreachable && (
          <div className="mt-5 rounded-control border border-border bg-surface-sunken p-4 text-meta text-secondary">
            <p className="font-medium text-primary">Running Closer locally?</p>
            <p className="mt-1">
              Start the backend from the{' '}
              <code className="rounded-xs bg-surface px-1 py-0.5 font-mono text-caption">server</code> folder with{' '}
              <code className="rounded-xs bg-surface px-1 py-0.5 font-mono text-caption">npm run dev</code>. The app is
              trying{' '}
              <code className="rounded-xs bg-surface px-1 py-0.5 font-mono text-caption break-all">{API_URL}</code>.
            </p>
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Button variant="primary" icon={RotateCw} loading={busy} onClick={retry}>
            {busy ? 'Connecting…' : 'Try again'}
          </Button>
          {unreachable && !busy && (
            <span className="text-meta text-tertiary" aria-live="polite">
              Trying again in {left}s…
            </span>
          )}
        </div>

        <div className="mt-6 border-t border-border-subtle pt-4">
          <button
            type="button"
            onClick={() => setDetails((d) => !d)}
            aria-expanded={details}
            className="focus-ring inline-flex items-center gap-1 rounded-xs text-caption font-medium text-tertiary transition-colors hover:text-primary"
          >
            Technical details
            <ChevronDown size={14} aria-hidden="true" className={cn('transition-transform', details && 'rotate-180')} />
          </button>
          {details && <p className="mt-2 font-mono text-caption break-all text-tertiary">{error}</p>}
        </div>
      </div>
    </FullScreen>
  );
}

function Shell() {
  const api = useApi();
  useLiveStream();
  const navigate = useNavigate();
  const [state, setState] = useState({ loading: true, businesses: [] });
  // ?onboarding shows the setup flow even when a business exists (e.g. to preview it in demo mode).
  const [forceOnboarding, setForceOnboarding] = useState(() =>
    new URLSearchParams(window.location.search).has('onboarding')
  );

  // quiet: retry from the error card without swapping the screen to the loading skeleton.
  const load = async ({ quiet = false } = {}) => {
    if (!quiet) setState((s) => ({ ...s, loading: true, error: undefined }));
    try {
      const me = await api('/me');
      if (me.businesses.length && !me.businesses.some((b) => b._id === businessStore.get()))
        businessStore.set(me.businesses[0]._id);
      setState({ loading: false, businesses: me.businesses, me });
    } catch (e) {
      // No HTTP status = the request never got an answer (server down, wrong address, offline).
      setState({ loading: false, businesses: [], error: e.message, unreachable: !e.status });
    }
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (state.loading) return <AppSkeleton />;
  if (state.error)
    return <ServerError error={state.error} unreachable={state.unreachable} onRetry={() => load({ quiet: true })} />;
  if (!state.businesses.length || forceOnboarding) {
    const done = () => {
      setForceOnboarding(false);
      navigate('/inbox', { replace: true });
      load();
    };
    return <Onboarding onCreated={done} />;
  }

  const current = state.businesses.find((b) => b._id === businessStore.get()) || state.businesses[0];

  return <Layout current={current} businesses={state.businesses} me={state.me} />;
}

function Layout({ current, businesses, me }) {
  const location = useLocation();
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [open, setOpen] = useState(() => !sidebarCollapsed());
  useSearchShortcut();
  const page = location;

  // Inside a chat on a phone, the chat gets the whole screen (no tab bar).
  const inThread = /^\/inbox\/[^/]+/.test(page.pathname);

  const onOpenChange = (next) => {
    setOpen(next);
    storage.set('closer.sidebar', next ? 'expanded' : 'collapsed');
  };

  return (
    <SidebarProvider open={open} onOpenChange={onOpenChange} className="h-full min-h-0 bg-bg">
      <AppSidebar
        current={current}
        businesses={businesses}
        me={me}
        pathname={page.pathname}
        onShortcuts={() => setShortcutsOpen(true)}
      />
      <main
        className={cn('flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-bg', !inThread && 'pb-tabbar md:pb-0')}
      >
        <Suspense fallback={<PageFallback />}>
          <Routes location={page}>
            <Route path="/" element={<Navigate to="/home" replace />} />
            <Route path="/home" element={<Home />} />
            <Route path="/brief" element={<Brief />} />
            <Route path="/inbox" element={<Inbox />} />
            <Route path="/inbox/:id" element={<Inbox />} />
            <Route path="/orders" element={<Orders />} />
            <Route path="/customers" element={<Customers />} />
            <Route path="/products" element={<Products />} />
            <Route path="/delivery" element={<Delivery />} />
            <Route path="/settings" element={<Navigate to="/settings/general" replace />} />
            <Route path="/settings/:section" element={<Settings />} />
            {PLACEHOLDERS.map((p) => (
              <Route
                key={p.path}
                path={p.path}
                element={<PagePlaceholder title={p.title} icon={p.icon} hint={p.hint} />}
              />
            ))}
            <Route path="*" element={<Navigate to="/home" replace />} />
          </Routes>
        </Suspense>
      </main>
      {!inThread && <MobileTabBar />}
      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}
    </SidebarProvider>
  );
}

/* ── Phone tab bar ────────────────────────────────────────────────── */

const TAB =
  'focus-ring relative flex h-full flex-1 flex-col items-center justify-center gap-1 rounded-md text-caption font-medium transition-colors duration-(--dur-fast)';

/** Translucent bottom tab bar for phones (the side nav is hidden below md). */
function MobileTabBar() {
  const navigate = useNavigate();
  const location = useLocation();
  const waiting = useFetch('/conversations?mode=human', { interval: 15000 }).data?.length || 0;
  const moreActive = MORE.some((m) => location.pathname.startsWith(m.to));

  return (
    <nav
      aria-label="Main navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/90 pb-safe backdrop-blur md:hidden"
    >
      <div className="flex h-14 items-stretch gap-1 px-2 py-1">
        {TABS.map(({ to, label, icon: Icon }) => {
          const active = location.pathname.startsWith(to);
          return (
            <Link
              key={to}
              to={to}
              aria-current={active ? 'page' : undefined}
              className={cn(TAB, active ? 'text-primary' : 'text-tertiary hover:text-primary')}
            >
              <span className="relative">
                <Icon size={22} strokeWidth={active ? 2 : 1.6} aria-hidden="true" />
                {to === '/inbox' && waiting > 0 && (
                  <span className={cn(URGENT_PILL, 'absolute -top-1 -right-2 h-4 min-w-4 px-1')}>{waiting}</span>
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
            <button
              {...props}
              type="button"
              className={cn(TAB, moreActive ? 'text-primary' : 'text-tertiary hover:text-primary')}
            >
              <LuEllipsis size={22} strokeWidth={moreActive ? 2 : 1.6} aria-hidden="true" />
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
            <h1 className="text-heading font-bold tracking-tight">Closer</h1>
            <p className="mt-1 mb-8 text-body text-tertiary">Your AI sales agent for WhatsApp, Instagram and TikTok</p>
            <SignIn routing="hash" />
          </div>
        </FullScreen>
      </SignedOut>
    </>
  );
}
