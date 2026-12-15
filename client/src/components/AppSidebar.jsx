import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useClerk, useUser } from '@clerk/clerk-react';
import {
  ChartColumn,
  CircleHelp as LuHelp,
  Inbox as LuInbox,
  Keyboard,
  LayoutDashboard as LuDashboard,
  LogOut,
  Package as LuPackage,
  PanelLeft as LuPanelLeft,
  Settings as LuSettings,
  ShoppingBag as LuShoppingBag,
  Truck as LuTruck,
  Users as LuUsers,
} from 'lucide-react';
import { ChannelLogo } from './ChannelBadge';
import Logo from './Logo';
import { initials } from './ui';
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
  SidebarRail,
  useSidebar,
} from '@/components/shadcn/sidebar';
import { cn } from '@/lib/utils';
import { planById, planLabel } from '@/lib/plans';
import { CLERK_ENABLED } from '@/lib/api';
import { useFetch } from '@/lib/hooks';
import { isLowStock } from '@/lib/stock';

/* ───────────────────────────── Side nav ───────────────────────────── */

/**
 * Full-height white side nav (Maritime). Top: the business and its switcher, then chat search.
 * Middle: Menu and Channels. Bottom: who's signed in, with a gear for Settings.
 * Ctrl/⌘+B collapses it to a 56px icon rail.
 */
export function AppSidebar({ current, businesses, me, pathname, onShortcuts }) {
  const conversations = useFetch('/conversations', { interval: 10000 });
  const pendingOrders = useFetch('/orders?status=pending_payment', { interval: 10000 });
  const business = useFetch('/business', { interval: 30000 });
  const products = useFetch('/products', { interval: 60000 });

  // Settings fires this after saving, so a new name or logo shows here straight away.
  const { reload } = business;
  useEffect(() => {
    window.addEventListener('closer:business-updated', reload);
    return () => window.removeEventListener('closer:business-updated', reload);
  }, [reload]);
  // The live business record wins over the list loaded at sign-in.
  const shown = business.data ? { ...current, name: business.data.name, logo: business.data.logo } : current;
  const plan = business.data?.plan;

  const needsYou = (conversations.data || []).filter((c) => c.mode === 'human').length;
  const lowStock = (products.data || []).filter(isLowStock).length;
  const channels = business.data?.channels;
  const connected = (key) => Boolean(channels?.[key]?.enabled && (channels?.[key]?.hasToken ?? true));

  const isActive = (to) => pathname === to || pathname.startsWith(`${to}/`);

  const account = {
    current: shown,
    businesses,
    role: roleOf(me, current),
    plan,
    onShortcuts,
    // In Settings, the account block is highlighted (it's where Settings opens from).
    active: isActive('/settings'),
  };

  return (
    <Sidebar collapsible="icon" aria-label="Main navigation" className="border-sidebar-border">
      <SidebarHeader className="gap-3 px-3 pt-4 pb-2 group-data-[collapsible=icon]:px-2">
        <div className="flex items-center gap-1 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:items-center">
          <BusinessMenu current={shown} />
          <CollapseToggle />
        </div>
      </SidebarHeader>

      <SidebarContent className="gap-0 px-1">
        <NavGroup label="Menu">
          <NavItem to="/home" icon={LuDashboard} label="Dashboard" active={isActive('/home')} />
          <NavItem to="/brief" icon={ChartColumn} label="Money Brief" active={isActive('/brief')} />
          <NavItem
            to="/inbox"
            icon={LuInbox}
            label="Inbox"
            count={needsYou}
            countLabel="need you"
            urgent
            active={isActive('/inbox')}
          />
          <NavItem
            to="/orders"
            icon={LuShoppingBag}
            label="Orders"
            count={pendingOrders.data?.length}
            countLabel="awaiting payment"
            active={isActive('/orders')}
          />
          <NavItem to="/customers" icon={LuUsers} label="Customers" active={isActive('/customers')} />
          <NavItem
            to="/products"
            icon={LuPackage}
            label="Products"
            tag={lowStock > 0 ? `${lowStock} low` : null}
            active={isActive('/products')}
          />
          <NavItem to="/delivery" icon={LuTruck} label="Delivery zones" active={isActive('/delivery')} />
        </NavGroup>

        <NavGroup label="Channels">
          <ChannelRow channel="whatsapp" label="WhatsApp" on={connected('whatsapp')} />
          <ChannelRow channel="instagram" label="Instagram" on={connected('instagram')} />
          <ChannelRow channel="messenger" label="Messenger" on={connected('messenger')} />
          <ChannelRow channel="tiktok" label="TikTok" on={connected('tiktok')} />
        </NavGroup>
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border p-2">
        {CLERK_ENABLED ? (
          <ClerkAccount me={me} {...account} />
        ) : (
          <AccountFooter {...account} name={me?.user?.name || 'You'} email={me?.user?.email} />
        )}
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  );
}

function NavGroup({ label, children }) {
  return (
    <SidebarGroup className="py-2">
      {/* Rail mode: labels fade away, so a short divider separates the groups instead. */}
      <div
        aria-hidden="true"
        className="mx-auto mb-2 hidden h-px w-6 bg-border-strong group-data-[collapsible=icon]:block"
      />
      <SidebarGroupLabel className="h-7 text-caption font-semibold tracking-wide text-sidebar-muted uppercase">
        {label}
      </SidebarGroupLabel>
      <SidebarMenu className="gap-0.5">{children}</SidebarMenu>
    </SidebarGroup>
  );
}

// Active item = a soft navy tint with navy ink, in both rail and expanded mode.
const ACTIVE_TILE =
  'h-9 text-body text-sidebar-text data-[active=true]:bg-sidebar-active data-[active=true]:font-semibold data-[active=true]:text-sidebar-strong data-[active=true]:hover:bg-sidebar-active';
const PILL =
  'grid h-5 min-w-5 place-items-center rounded-xs px-1.5 text-caption leading-none font-semibold tabular-nums';
export const URGENT_PILL = cn(PILL, 'bg-warning-badge text-warning-on');
const COUNT_PILL = cn(PILL, 'bg-accent-subtle text-primary');

function NavItem({ to, icon: Icon, label, count, urgent, countLabel, tag, active }) {
  const tipText =
    count > 0 ? `${label} · ${count}${countLabel ? ` ${countLabel}` : ''}` : tag ? `${label} · ${tag}` : label;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={active} tooltip={tipText} className={ACTIVE_TILE}>
        <Link to={to} aria-label={tipText} aria-current={active ? 'page' : undefined}>
          <Icon strokeWidth={active ? 2 : 1.6} aria-hidden="true" />
          <span>{label}</span>
        </Link>
      </SidebarMenuButton>
      {count > 0 && (
        <SidebarMenuBadge className="top-2! bg-transparent px-0">
          <span className={urgent ? URGENT_PILL : COUNT_PILL}>{count}</span>
        </SidebarMenuBadge>
      )}
      {/* A short status pill, e.g. "2 low" on Products. */}
      {tag && !(count > 0) && (
        <SidebarMenuBadge className="top-2! h-5 rounded-xs bg-warning-subtle px-2 text-caption font-medium text-warning-text">
          {tag}
        </SidebarMenuBadge>
      )}
      {/* Rail mode hides the badge column, so urgent counts sit on the icon's corner instead. */}
      {urgent && count > 0 && (
        <span
          aria-hidden="true"
          className={cn(
            URGENT_PILL,
            'pointer-events-none absolute -top-1 -right-1 hidden h-4 min-w-4 px-1 ring-2 ring-sidebar group-data-[collapsible=icon]:grid'
          )}
        >
          {count > 9 ? '9+' : count}
        </span>
      )}
    </SidebarMenuItem>
  );
}

/** A channel and whether it's connected: a green dot when it is, a "Connect" link when it isn't. */
function ChannelRow({ channel, label, on }) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        tooltip={`${label} · ${on ? 'Connected' : 'Not connected'}`}
        className="h-9 text-body text-sidebar-text"
      >
        <Link to="/settings/channels" aria-label={`${label}: ${on ? 'connected' : 'not connected — connect'}`}>
          <ChannelLogo channel={channel} size={20} tile className={cn('shrink-0', !on && 'opacity-50 grayscale')} />
          <span className="flex-1 truncate">{label}</span>
          {on ? (
            <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-success ring-2 ring-success-subtle" />
          ) : (
            <span className="shrink-0 text-caption font-semibold text-accent-text">Connect</span>
          )}
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

/** Small icon button beside the business name: collapses or expands the side nav. */
function CollapseToggle() {
  const { toggleSidebar, state } = useSidebar();
  const open = state === 'expanded';
  const label = open ? 'Collapse sidebar' : 'Expand sidebar';
  return (
    <button
      type="button"
      onClick={toggleSidebar}
      aria-label={label}
      aria-expanded={open}
      title={`${label} (Ctrl+B)`}
      className="tap focus-ring grid size-8 shrink-0 place-items-center self-center rounded-md text-sidebar-muted transition-colors hover:bg-sidebar-hover hover:text-sidebar-strong"
    >
      <LuPanelLeft size={16} aria-hidden="true" />
    </button>
  );
}

/**
 * Ctrl/⌘+K, anywhere: focuses the page's search box (any input with id="global-search", e.g. the
 * Dashboard header's). On a page without one, it opens the Dashboard and focuses its box.
 */
export function useSearchShortcut() {
  const navigate = useNavigate();
  useEffect(() => {
    const onKey = (e) => {
      if (!((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k')) return;
      e.preventDefault();
      const box = document.getElementById('global-search');
      if (box) {
        box.focus();
        box.select?.();
      } else navigate('/home', { state: { focusSearch: true } });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate]);
}

/* ── Business & account ───────────────────────────────────────────── */

const ROLE_LABELS = { owner: 'Owner', admin: 'Admin', agent: 'Agent', member: 'Member' };

/** The server doesn't store roles yet: the business owner is "Owner", anyone else is a "Member". */
function roleOf(me, business) {
  if (me?.user?.role) return me.user.role;
  if (me?.userId && business?.ownerId) return business.ownerId === me.userId ? 'owner' : 'member';
  return null;
}

const MENU_ITEM = 'tap h-8 text-body focus:bg-surface-active';

/** Top of the side nav: the Closer mark and name, with the business you're working in underneath. */
function BusinessMenu({ current }) {
  const { state } = useSidebar();
  const collapsed = state === 'collapsed';

  return (
    <div
      title={collapsed ? current.name : undefined}
      className="flex h-10 min-w-0 flex-1 items-center gap-2.5 px-1 group-data-[collapsible=icon]:flex-none"
    >
      <Logo className="size-8 text-meta" />
      <span className="grid min-w-0 flex-1 leading-tight group-data-[collapsible=icon]:hidden">
        <span className="truncate text-body font-semibold text-sidebar-strong">Closer</span>
        <span className="truncate text-caption text-sidebar-muted">{current.name}</span>
      </span>
    </div>
  );
}

/** Signed-in (Clerk) version: real name, email and sign out. */
function ClerkAccount({ me, ...props }) {
  const { user } = useUser();
  const { signOut } = useClerk();
  return (
    <AccountFooter
      {...props}
      name={user?.fullName || user?.primaryEmailAddress?.emailAddress || 'You'}
      email={user?.primaryEmailAddress?.emailAddress}
      onSignOut={() => signOut({ redirectUrl: '/' })}
    />
  );
}

/** People are round (businesses are square — see Logo). */
function PersonAvatar({ name }) {
  return (
    <span
      className="grid size-8 shrink-0 place-items-center rounded-full bg-accent-subtle text-caption font-semibold text-primary"
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}

/**
 * Bottom of the side nav: who's signed in and their plan (opens the account menu), plus a gear
 * that opens Settings. In rail mode the two stack.
 */
function AccountFooter({ name, email, role, plan, onShortcuts, onSignOut, active }) {
  const navigate = useNavigate();
  const badge = planLabel(plan);
  // e.g. "Owner · Growth trial" or "Admin · Pro plan".
  const planName = planById(plan?.id)?.name;
  const planPart = planName ? `${planName} ${plan.status === 'trialing' ? 'trial' : 'plan'}` : null;
  const subtitle = [ROLE_LABELS[role], planPart].filter(Boolean).join(' · ') || 'Account';

  return (
    <div
      className={cn(
        'flex items-center gap-1 rounded-lg group-data-[collapsible=icon]:flex-col',
        active && 'bg-sidebar-active'
      )}
    >
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={`Account menu, signed in as ${name}`}
            className="tap focus-ring flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-lg px-1 text-left transition-colors hover:bg-sidebar-hover data-[state=open]:bg-sidebar-hover group-data-[collapsible=icon]:flex-none"
          >
            <PersonAvatar name={name} />
            <span className="grid min-w-0 flex-1 leading-tight group-data-[collapsible=icon]:hidden">
              <span className="truncate text-meta font-semibold text-sidebar-strong">{name}</span>
              <span className="truncate text-caption text-sidebar-muted">{subtitle}</span>
            </span>
          </button>
        </DropdownMenuTrigger>

        <DropdownMenuContent align="start" side="top" sideOffset={6} className="w-64 rounded-lg border-border">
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
            <DropdownMenuItem className={MENU_ITEM} onSelect={() => navigate('/settings/general')}>
              <LuSettings aria-hidden="true" /> Settings
            </DropdownMenuItem>
            <DropdownMenuItem className={MENU_ITEM} onSelect={onShortcuts}>
              <Keyboard aria-hidden="true" /> Keyboard shortcuts
            </DropdownMenuItem>
            <DropdownMenuItem className={MENU_ITEM} onSelect={() => navigate('/help')}>
              <LuHelp aria-hidden="true" /> Help
            </DropdownMenuItem>
            {/* BACKEND (disabled): with no server, there's no real data to exit demo to.
            {DEMO && (
              <DropdownMenuItem className={MENU_ITEM} onSelect={() => window.location.assign('/?demo=off')}>
                <FlaskConical aria-hidden="true" /> Exit demo
              </DropdownMenuItem>
            )} */}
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

      <Link
        to="/settings/general"
        aria-label="Settings"
        title="Settings"
        className="tap focus-ring grid size-8 shrink-0 place-items-center rounded-md text-sidebar-muted transition-colors hover:bg-sidebar-hover hover:text-sidebar-strong"
      >
        <LuSettings size={16} aria-hidden="true" />
      </Link>
    </div>
  );
}
