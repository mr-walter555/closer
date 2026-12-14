import { HugeiconsIcon } from '@hugeicons/react';
import * as H from '@hugeicons/core-free-icons';

/*
  The app's icon set: Hugeicons (free "Stroke Rounded" style).

  Hugeicons icons are data passed to <HugeiconsIcon>. To keep call sites simple, this file
  exports ready-made components under the names the app uses (Settings, Users, Search…),
  so `import { Search } from '@/lib/icons'` works like any icon component, including the
  size / strokeWidth / className / aria-* props.

  Default stroke is 1.5 (Hugeicons' native weight). Add new icons here, never import
  @hugeicons/* directly in components, so the whole app stays on one set.
  Naming note: in Hugeicons, ArrowX01 is a chevron and ArrowX02 is an arrow with a shaft.
*/

function make(icon, name) {
  const Icon = (props) => <HugeiconsIcon icon={icon} strokeWidth={1.5} {...props} />;
  Icon.displayName = name;
  return Icon;
}

/* ── Navigation & objects ─────────────────────────────────────────── */
export const Inbox = make(H.InboxIcon, 'Inbox');
export const MessagesSquare = make(H.BubbleChatIcon, 'MessagesSquare');
export const Receipt = make(H.Invoice01Icon, 'Receipt');
export const Package = make(H.PackageIcon, 'Package');
export const Users = make(H.UserGroupIcon, 'Users');
export const User = make(H.UserIcon, 'User');
export const CircleUser = make(H.UserCircleIcon, 'CircleUser');
export const ChartColumn = make(H.ChartHistogramIcon, 'ChartColumn');
export const Settings = make(H.Settings01Icon, 'Settings');
export const CreditCard = make(H.CreditCardIcon, 'CreditCard');
export const ShoppingBag = make(H.ShoppingBag01Icon, 'ShoppingBag');
export const Keyboard = make(H.KeyboardIcon, 'Keyboard');
export const Bell = make(H.Notification01Icon, 'Bell');
export const Sparkles = make(H.SparklesIcon, 'Sparkles');
export const Hand = make(H.CustomerSupportIcon, 'Hand'); // "take over" / "needs you": a person stepping in
export const FlaskConical = make(H.TestTube01Icon, 'FlaskConical');
export const Monitor = make(H.ComputerIcon, 'Monitor');
export const Moon = make(H.Moon02Icon, 'Moon');
export const Sun = make(H.Sun03Icon, 'Sun');
export const Lock = make(H.LockIcon, 'Lock');
export const Clock = make(H.Clock01Icon, 'Clock');
export const Link2 = make(H.Link01Icon, 'Link2');
export const Copy = make(H.Copy01Icon, 'Copy');
export const Download = make(H.Download04Icon, 'Download');
export const LogOut = make(H.Logout01Icon, 'LogOut');
export const WifiOff = make(H.WifiDisconnected01Icon, 'WifiOff');
export const PanelLeft = make(H.SidebarLeftIcon, 'PanelLeft');
export const Truck = make(H.DeliveryTruck01Icon, 'Truck');
export const Shield = make(H.Shield01Icon, 'Shield');
export const Database = make(H.DatabaseIcon, 'Database');

/* ── Actions & controls ───────────────────────────────────────────── */
export const Search = make(H.Search01Icon, 'Search');
export const ListFilter = make(H.FilterHorizontalIcon, 'ListFilter');
export const Plus = make(H.PlusSignIcon, 'Plus');
export const Minus = make(H.MinusSignIcon, 'Minus');
export const X = make(H.Cancel01Icon, 'X');
export const Check = make(H.Tick02Icon, 'Check');
export const CheckCheck = make(H.TickDouble02Icon, 'CheckCheck');
export const Ellipsis = make(H.MoreHorizontalIcon, 'Ellipsis');
export const RotateCw = make(H.RefreshIcon, 'RotateCw');
export const Loader2 = make(H.Loading03Icon, 'Loader2');
export const Circle = make(H.CircleIcon, 'Circle');
export const CircleCheck = make(H.CheckmarkCircle02Icon, 'CircleCheck');
export const CircleAlert = make(H.AlertCircleIcon, 'CircleAlert');
export const TriangleAlert = make(H.Alert02Icon, 'TriangleAlert');
export const OctagonX = make(H.CancelCircleIcon, 'OctagonX');
export const Info = make(H.InformationCircleIcon, 'Info');

/* ── Chevrons (ArrowX01) and arrows (ArrowX02) ────────────────────── */
export const ChevronDown = make(H.ArrowDown01Icon, 'ChevronDown');
export const ChevronUp = make(H.ArrowUp01Icon, 'ChevronUp');
export const ChevronLeft = make(H.ArrowLeft01Icon, 'ChevronLeft');
export const ChevronRight = make(H.ArrowRight01Icon, 'ChevronRight');
export const ChevronsUpDown = make(H.UnfoldMoreIcon, 'ChevronsUpDown');
export const ArrowDown = make(H.ArrowDown02Icon, 'ArrowDown');
export const ArrowUp = make(H.ArrowUp02Icon, 'ArrowUp');
export const ArrowLeft = make(H.ArrowLeft02Icon, 'ArrowLeft');
export const ArrowRight = make(H.ArrowRight02Icon, 'ArrowRight');
export const ArrowUpRight = make(H.ArrowUpRight01Icon, 'ArrowUpRight');

/* ── "…Icon" names used inside the shadcn components ──────────────── */
export {
  X as XIcon,
  Check as CheckIcon,
  Circle as CircleIcon,
  ChevronDown as ChevronDownIcon,
  ChevronUp as ChevronUpIcon,
  ChevronRight as ChevronRightIcon,
  PanelLeft as PanelLeftIcon,
  CircleCheck as CircleCheckIcon,
  Info as InfoIcon,
  Loader2 as Loader2Icon,
  OctagonX as OctagonXIcon,
  TriangleAlert as TriangleAlertIcon,
};
