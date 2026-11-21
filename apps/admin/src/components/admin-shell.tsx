'use client';

import { useQueryClient } from '@tanstack/react-query';
import {
  BadgePercent,
  Boxes,
  ChevronsUpDown,
  ExternalLink,
  FileWarning,
  FolderTree,
  Gavel,
  Headset,
  IdCard,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Megaphone,
  PackageSearch,
  ScrollText,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Store,
  Truck,
  Undo2,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Fragment, useCallback, useEffect, useState, type ReactNode } from 'react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Kbd } from '@/components/ui/kbd';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar';
import { ApiError } from '@/lib/api';
import { authClient } from '@/lib/auth-client';
import { useOverview, type Overview } from '@/lib/hooks';
import { cn } from '@/lib/utils';

type Area = {
  href: string;
  label: string;
  icon: LucideIcon;
  roles: string[];
  group: string;
  count?: keyof Overview['queues'];
  overdue?: keyof Overview['overdue'];
};

/** One line per page for the command palette. */
const DESCRIPTIONS: Record<string, string> = {
  '/': 'Sales, growth and work queues at a glance',
  '/orders': 'Every order: search, filter, refund or release',
  '/sellers': 'Shops, trust, limits, suspensions',
  '/users': 'Accounts, staff roles and bans',
  '/listings': 'All listings and hashtags; take down',
  '/categories': 'Categories and their listing forms',
  '/moderation': 'New listings waiting for review',
  '/reports': 'Reports from buyers and sellers',
  '/kyc': 'Identity documents to verify',
  '/disputes': 'Buyer and seller disputes to decide',
  '/tickets': 'Support conversations',
  '/grievances': 'Formal complaints with deadlines',
  '/logistics': 'Orders waiting for courier pickup',
  '/couriers': 'Couriers, districts and delivery fees',
  '/refunds': 'Refunds to send to buyers',
  '/payouts': 'Payouts owed to sellers',
  '/ads': 'Boosts, banners and popup announcements',
  '/promos': 'Discount codes',
  '/settings': 'Service switches, payments, experiments',
  '/audit': 'Every staff action, who and when',
};

export const AREAS: Area[] = [
  {
    href: '/',
    label: 'Dashboard',
    icon: LayoutDashboard,
    roles: ['moderator', 'support', 'finance'],
    group: 'Overview',
  },
  { href: '/orders', label: 'Orders', icon: ShoppingBag, roles: ['support', 'finance'], group: 'Commerce' },
  { href: '/sellers', label: 'Sellers', icon: Store, roles: ['support'], group: 'Commerce' },
  { href: '/users', label: 'Users & roles', icon: Users, roles: ['support'], group: 'Commerce' },
  {
    href: '/listings',
    label: 'Listings & tags',
    icon: PackageSearch,
    roles: ['moderator'],
    group: 'Commerce',
  },
  { href: '/categories', label: 'Categories', icon: FolderTree, roles: ['admin'], group: 'Commerce' },
  {
    href: '/moderation',
    label: 'Moderation',
    icon: ShieldCheck,
    roles: ['moderator'],
    count: 'moderation',
    overdue: 'moderation',
    group: 'Trust & safety',
  },
  {
    href: '/reports',
    label: 'Reports',
    icon: FileWarning,
    roles: ['moderator'],
    count: 'reports',
    group: 'Trust & safety',
  },
  { href: '/kyc', label: 'KYC', icon: IdCard, roles: ['support'], count: 'kyc', group: 'Trust & safety' },
  {
    href: '/disputes',
    label: 'Disputes',
    icon: Gavel,
    roles: ['support'],
    count: 'disputes',
    overdue: 'disputes',
    group: 'Support',
  },
  {
    href: '/tickets',
    label: 'Help desk',
    icon: Headset,
    roles: ['support'],
    count: 'tickets',
    group: 'Support',
  },
  {
    href: '/grievances',
    label: 'Grievances',
    icon: LifeBuoy,
    roles: ['support'],
    count: 'grievances',
    overdue: 'grievances',
    group: 'Support',
  },
  { href: '/logistics', label: 'Pickups', icon: Boxes, roles: ['support', 'finance'], group: 'Operations' },
  { href: '/couriers', label: 'Couriers & zones', icon: Truck, roles: ['support'], group: 'Operations' },
  {
    href: '/refunds',
    label: 'Refunds',
    icon: Undo2,
    roles: ['finance', 'support'],
    count: 'refunds',
    overdue: 'refunds',
    group: 'Finance',
  },
  {
    href: '/payouts',
    label: 'Payouts',
    icon: Wallet,
    roles: ['finance'],
    count: 'payouts',
    group: 'Finance',
  },
  {
    href: '/ads',
    label: 'Ads & announcements',
    icon: Megaphone,
    roles: ['moderator'],
    count: 'ads',
    group: 'Growth',
  },
  { href: '/promos', label: 'Promo codes', icon: BadgePercent, roles: ['admin'], group: 'Growth' },
  { href: '/settings', label: 'Settings', icon: Settings, roles: ['admin'], group: 'Platform' },
  { href: '/audit', label: 'Audit log', icon: ScrollText, roles: ['admin'], group: 'Platform' },
];

const isActive = (pathname: string, href: string) =>
  href === '/' ? pathname === '/' : pathname.startsWith(href);

/** Staff sessions end after 30 minutes without input (shared counters, money actions). */
const IDLE_MS = 30 * 60_000;

function useIdleSignOut(enabled: boolean, onIdle: () => void) {
  useEffect(() => {
    if (!enabled) return;
    let t = setTimeout(onIdle, IDLE_MS);
    const bump = () => {
      clearTimeout(t);
      t = setTimeout(onIdle, IDLE_MS);
    };
    const events = ['pointerdown', 'keydown', 'scroll'] as const;
    for (const e of events) window.addEventListener(e, bump, { passive: true });
    return () => {
      clearTimeout(t);
      for (const e of events) window.removeEventListener(e, bump);
    };
  }, [enabled, onIdle]);
}

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const client = useQueryClient();
  const overview = useOverview();
  const [palette, setPalette] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement | null)?.closest(
        'input, textarea, select, [contenteditable=true]',
      );
      // Ctrl/Cmd+K, or "/" when not typing (some browsers keep Ctrl+K for their own search).
      if (((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing)) {
        e.preventDefault();
        setPalette((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const signOut = useCallback(async () => {
    await authClient.signOut().catch(() => undefined);
    // Nothing from this session stays in memory for the next person at this screen.
    client.clear();
    router.replace('/sign-in');
  }, [router, client]);
  const signedIn = pathname !== '/sign-in';
  useIdleSignOut(signedIn && overview.isSuccess, signOut);

  // Expired session → back to sign-in (the proxy only checks that a cookie exists).
  const status = overview.error instanceof ApiError ? overview.error.status : 0;
  useEffect(() => {
    if (signedIn && status === 401) router.replace('/sign-in');
  }, [signedIn, status, router]);

  if (!signedIn) return <>{children}</>;

  const roles = overview.data?.roles ?? [];
  const allowed = (area: Area) => roles.includes('admin') || area.roles.some((r) => roles.includes(r));
  const areas = AREAS.filter(allowed);
  const current = AREAS.find((a) => isActive(pathname, a.href));

  return (
    <SidebarProvider>
      <AppSidebar
        areas={areas}
        overview={overview.data}
        loading={!overview.data}
        roles={roles}
        onSignOut={signOut}
      />
      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background/80 px-3 backdrop-blur-md sm:px-5 lg:px-8">
          <SidebarTrigger className="-ml-1" />
          <Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem className="hidden sm:inline-flex">{current?.group ?? 'Admin'}</BreadcrumbItem>
              <BreadcrumbSeparator className="hidden sm:inline-flex" />
              <BreadcrumbItem>
                <BreadcrumbPage>{current?.label ?? 'Admin'}</BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
          <div className="ml-auto flex items-center gap-1">
            <Button
              variant="outline"
              onClick={() => setPalette(true)}
              className="hidden h-9 w-64 justify-start gap-2 text-muted-foreground md:inline-flex"
            >
              <Search />
              Jump to…
              <Kbd className="ml-auto">Ctrl K</Kbd>
              <Kbd>/</Kbd>
            </Button>
            <Button
              variant="ghost"
              size="icon-lg"
              aria-label="Jump to page"
              onClick={() => setPalette(true)}
              className="md:hidden"
            >
              <Search />
            </Button>
            <Button variant="ghost" asChild className="h-9 text-muted-foreground">
              <a
                href={process.env.NEXT_PUBLIC_WEB_URL ?? 'http://localhost:3000'}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink />
                <span className="hidden sm:inline">Storefront</span>
              </a>
            </Button>
          </div>
        </header>

        <main className="mx-auto w-full min-w-0 max-w-[1680px] flex-1 px-3 py-5 sm:px-5 lg:px-8 lg:py-7">
          {status === 403 ? (
            <div className="mx-auto mt-16 max-w-md rounded-xl border bg-card p-6 text-center">
              <ShieldCheck className="mx-auto mb-3 size-10 text-muted-foreground" aria-hidden />
              <h1 className="text-lg font-semibold">No staff access</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                This account has no admin role. Ask an admin to grant one.
              </p>
              <Button variant="outline" className="mt-4" onClick={signOut}>
                Sign out
              </Button>
            </div>
          ) : (
            children
          )}
        </main>
      </SidebarInset>

      <CommandPalette open={palette} onOpenChange={setPalette} areas={areas} />
    </SidebarProvider>
  );
}

function AppSidebar({
  areas,
  overview,
  loading,
  roles,
  onSignOut,
}: {
  areas: Area[];
  overview: Overview | undefined;
  loading: boolean;
  roles: string[];
  onSignOut(): void;
}) {
  const pathname = usePathname();
  const session = authClient.useSession();
  const { isMobile, setOpenMobile } = useSidebar();
  const user = session.data?.user;
  const groups = [...new Set(areas.map((a) => a.group))];

  // Close the mobile sheet after navigating.
  useEffect(() => {
    if (isMobile) setOpenMobile(false);
  }, [pathname, isMobile, setOpenMobile]);

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              asChild
              className="group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-1! group-data-[collapsible=icon]:[&>span]:hidden"
            >
              <Link href="/">
                <img src="/icon.svg" alt="" className="size-8 shrink-0 rounded-lg" />
                <span className="truncate text-base font-bold tracking-tight">
                  Pikzu <span className="font-medium text-muted-foreground">Admin</span>
                </span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        {loading && (
          <SidebarGroup>
            <SidebarMenu>
              {Array.from({ length: 10 }, (_, i) => (
                <SidebarMenuItem key={i}>
                  <SidebarMenuSkeleton showIcon />
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroup>
        )}
        {groups.map((group) => (
          <SidebarGroup key={group} className="px-3 py-2 group-data-[collapsible=icon]:px-2.5">
            <SidebarGroupLabel className="mb-1 px-3 text-[11px] font-medium uppercase tracking-wider text-sidebar-foreground/50">
              {group}
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu className="gap-1">
                {areas
                  .filter((a) => a.group === group)
                  .map((area) => {
                    const count = area.count ? (overview?.queues[area.count] ?? 0) : 0;
                    const late = area.overdue ? (overview?.overdue[area.overdue] ?? 0) : 0;
                    const Icon = area.icon;
                    return (
                      <Fragment key={area.href}>
                        <SidebarMenuItem>
                          <SidebarMenuButton
                            asChild
                            isActive={isActive(pathname, area.href)}
                            tooltip={
                              count
                                ? `${area.label} · ${count}${late ? ` (${late} overdue)` : ''}`
                                : area.label
                            }
                            className="h-10 gap-3 rounded-lg px-3 text-[14.5px] font-normal text-sidebar-foreground/80 hover:text-sidebar-foreground data-[active=true]:bg-primary/10 data-[active=true]:font-medium data-[active=true]:text-primary [&>svg]:size-[19px] group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0! group-data-[collapsible=icon]:[&>span]:hidden"
                          >
                            <Link href={area.href}>
                              <Icon />
                              <span>{area.label}</span>
                            </Link>
                          </SidebarMenuButton>
                          {count > 0 && (
                            <SidebarMenuBadge
                              className={cn(
                                'top-2! rounded-full',
                                late ? 'bg-destructive text-white' : 'bg-progress/20 text-progress',
                              )}
                            >
                              {count > 99 ? '99+' : count}
                            </SidebarMenuBadge>
                          )}
                        </SidebarMenuItem>
                      </Fragment>
                    );
                  })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton
                  size="lg"
                  className="data-[state=open]:bg-sidebar-accent group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-1! group-data-[collapsible=icon]:[&>:not(:first-child)]:hidden"
                >
                  <Avatar className="size-8 rounded-lg">
                    <AvatarFallback className="rounded-lg bg-lilac/20 text-lilac">
                      {(user?.name || user?.email || 'S').slice(0, 1).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="grid min-w-0 flex-1 text-left text-sm leading-tight">
                    <span className="truncate font-medium">{user?.name || 'Staff'}</span>
                    <span className="truncate text-xs capitalize text-muted-foreground">
                      {roles.join(', ') || user?.email}
                    </span>
                  </div>
                  <ChevronsUpDown className="ml-auto size-4" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent side={isMobile ? 'bottom' : 'right'} align="end" className="min-w-56">
                <DropdownMenuLabel className="font-normal">
                  <p className="truncate text-sm font-medium">{user?.name || 'Staff'}</p>
                  <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={onSignOut}>
                  <LogOut />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

function CommandPalette({
  open,
  onOpenChange,
  areas,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  areas: Area[];
}) {
  const router = useRouter();
  const groups = [...new Set(areas.map((a) => a.group))];
  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Jump to"
      description="Go to an admin page"
      className="top-[12vh] w-[min(680px,calc(100vw-2rem))] max-w-none! sm:max-w-none!"
    >
      <Command className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider">
        <CommandInput placeholder="Search pages: orders, payouts, settings…" className="h-12 text-[15px]" />
        <CommandList className="max-h-[min(62vh,560px)] p-1.5">
          <CommandEmpty>No page matches.</CommandEmpty>
          {groups.map((g) => (
            <CommandGroup key={g} heading={g}>
              {areas
                .filter((a) => a.group === g)
                .map((a) => {
                  const Icon = a.icon;
                  return (
                    <CommandItem
                      key={a.href}
                      value={`${a.label} ${a.group} ${DESCRIPTIONS[a.href] ?? ''}`}
                      onSelect={() => {
                        onOpenChange(false);
                        router.push(a.href);
                      }}
                      className="gap-3 rounded-lg px-3 py-2.5"
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-muted/60 text-muted-foreground">
                        <Icon className="size-[18px]" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-foreground">{a.label}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {DESCRIPTIONS[a.href]}
                        </span>
                      </span>
                    </CommandItem>
                  );
                })}
            </CommandGroup>
          ))}
        </CommandList>
        <div className="flex items-center gap-4 border-t px-4 py-2.5 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> move
          </span>
          <span className="flex items-center gap-1.5">
            <Kbd>Enter</Kbd> open
          </span>
          <span className="flex items-center gap-1.5">
            <Kbd>Esc</Kbd> close
          </span>
        </div>
      </Command>
    </CommandDialog>
  );
}
