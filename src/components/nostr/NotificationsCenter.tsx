import { Bell, BellRing, Heart, MessageCircle, Repeat2, Zap } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { rememberPost } from '@/lib/noteEvents';
import { useState, type ComponentProps } from 'react';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useAuthor } from '@/hooks/useAuthor';
import { useMutedPubkeys } from '@/hooks/useMuteList';
import type { NostrEvent } from '@nostrify/nostrify';
import {
  useNotificationParents,
  useNotificationReadState,
  useNotifications,
  type Notification,
  type NotificationKind,
} from '@/hooks/useNotifications';
import { useWindowManager } from '@/os/useWindowManager';
import { notificationParentId, notificationTarget } from '@/lib/notifications';
import { displayName, relativeTime } from '@/lib/nostrUtils';
import { formatSats } from '@/hooks/useZaps';
import { cn } from '@/lib/utils';

const ICONS: Record<NotificationKind, typeof Bell> = {
  mention: MessageCircle,
  reply: MessageCircle,
  reaction: Heart,
  repost: Repeat2,
  zap: Zap,
};

const LABELS: Record<NotificationKind, string> = {
  mention: 'mentioned you',
  reply: 'replied to you',
  reaction: 'reacted to your note',
  repost: 'reposted your note',
  zap: 'sent you a zap',
};

/** A desktop popover and mobile sheet backed by the same notification feed. */
export function NotificationsPopover() {
  const state = useNotificationState();
  if (!state) return null;

  return (
    <Popover>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <NotificationButton unreadCount={state.unreadCount} />
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>Notifications</TooltipContent>
      </Tooltip>
      <PopoverContent align="end" sideOffset={8} className="w-[min(24rem,calc(100vw-1rem))] overflow-hidden p-0">
        <NotificationFeed state={state} />
      </PopoverContent>
    </Popover>
  );
}

/** On compact layouts a sheet gives notification rows room to breathe. */
export function NotificationsSheet() {
  const state = useNotificationState();
  const [open, setOpen] = useState(false);
  if (!state) return null;

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <NotificationButton unreadCount={state.unreadCount} />
      </SheetTrigger>
      <SheetContent side="bottom" className="h-[calc(100dvh-3rem)] max-h-none gap-0 rounded-t-xl p-0">
        <SheetHeader className="border-b px-5 py-4 pr-12">
          <SheetTitle>Notifications</SheetTitle>
          <SheetDescription>Recent activity around your notes and profile.</SheetDescription>
        </SheetHeader>
        <NotificationFeed state={state} onNavigate={() => setOpen(false)} showHeading={false} />
      </SheetContent>
    </Sheet>
  );
}

function useNotificationState() {
  const query = useNotifications();
  const { lastReadAt, markAllRead } = useNotificationReadState();
  const mutedPubkeys = useMutedPubkeys();
  const notifications = (query.data ?? []).filter(({ actor }) => !mutedPubkeys.includes(actor));
  const unreadCount = notifications.filter(({ event }) => event.created_at > lastReadAt).length;

  return query.isFetching || query.isError || notifications.length > 0 || query.isSuccess
    ? { ...query, notifications, unreadCount, lastReadAt, markAllRead }
    : null;
}

function NotificationButton({
  unreadCount,
  className,
  ...props
}: { unreadCount: number } & ComponentProps<'button'>) {
  const label = unreadCount > 0
    ? `Notifications, ${unreadCount > 99 ? '99 or more' : unreadCount} unread`
    : 'Notifications, no unread notifications';

  return (
    <button
      {...props}
      type={props.type ?? 'button'}
      className={cn(
        'relative flex h-7 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        unreadCount > 0 ? 'gap-1 px-1.5' : 'w-7',
        className,
      )}
      aria-label={props['aria-label'] ?? label}
    >
      {unreadCount > 0 ? <BellRing className="size-3.5" aria-hidden /> : <Bell className="size-3.5" aria-hidden />}
      {unreadCount > 0 && (
        <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold leading-4 text-primary-foreground tabular-nums">
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}
    </button>
  );
}

type NotificationState = NonNullable<ReturnType<typeof useNotificationState>>;

function NotificationFeed({
  state,
  onNavigate,
  showHeading = true,
}: {
  state: NotificationState;
  onNavigate?: () => void;
  showHeading?: boolean;
}) {
  const parents = useNotificationParents(state.notifications);
  // Only a settled query can prove a parent is missing; until then rows
  // optimistically open the parent. A failed lookup counts as "none found".
  const settledParents = parents.isSuccess ? parents.data : parents.isError ? EMPTY_PARENTS : undefined;

  return (
    <section className="flex min-h-0 flex-1 flex-col" aria-label="Notifications">
      {showHeading && (
        <div className="flex items-start justify-between gap-3 border-b px-4 py-3">
          <PopoverHeader>
            <PopoverTitle>Notifications</PopoverTitle>
            <PopoverDescription>Activity around your notes and profile.</PopoverDescription>
          </PopoverHeader>
          <MarkAllReadButton state={state} />
        </div>
      )}
      {!showHeading && (
        <div className="flex justify-end border-b px-4 py-2">
          <MarkAllReadButton state={state} />
        </div>
      )}

      <div className="os-scroll min-h-0 flex-1 overflow-y-auto">
        {state.isLoading ? <LoadingNotifications /> : null}
        {state.isError && !state.notifications.length ? <NotificationError /> : null}
        {state.isSuccess && state.notifications.length === 0 ? <EmptyNotifications /> : null}
        {state.notifications.map((notification) => (
          <NotificationRow
            key={notification.event.id}
            notification={notification}
            unread={notification.event.created_at > state.lastReadAt}
            parents={settledParents}
            parentsLoading={parents.isLoading}
            onNavigate={onNavigate}
          />
        ))}
      </div>
    </section>
  );
}

function MarkAllReadButton({ state }: { state: NotificationState }) {
  if (state.unreadCount === 0) return null;
  return (
    <Button variant="ghost" size="sm" className="h-7 shrink-0 text-xs" onClick={state.markAllRead}>
      Mark all read
    </Button>
  );
}

const EMPTY_PARENTS: ReadonlyMap<string, NostrEvent> = new Map();

function NotificationRow({
  notification,
  unread,
  parents,
  parentsLoading,
  onNavigate,
}: {
  notification: Notification;
  unread: boolean;
  parents?: ReadonlyMap<string, NostrEvent>;
  parentsLoading: boolean;
  onNavigate?: () => void;
}) {
  const client = useQueryClient();
  const { openApp } = useWindowManager();
  const { data } = useAuthor(notification.actor);
  const Icon = ICONS[notification.kind];
  const author = displayName(notification.actor, data?.metadata);
  const label = notification.zap
    ? `zapped you ${formatSats(notification.zap.amountSats)} sats`
    : LABELS[notification.kind];
  const preview = (notification.zap ? notification.zap.comment : notification.event.content).replace(/\s+/g, ' ').trim();
  const target = notificationTarget(notification, parents);
  const parentId = notificationParentId(notification);
  const parent = parentId ? parents?.get(parentId) : undefined;

  const openNotification = () => {
    rememberPost(client, notification.event);
    if (parent) rememberPost(client, parent);
    if (target) openApp('notes', target.highlight ? { id: target.id, highlight: target.highlight } : { id: target.id });
    else openApp('profile', { pubkey: notification.actor });
    onNavigate?.();
  };

  return (
    <button
      type="button"
      onClick={openNotification}
      className={cn(
        'flex w-full gap-3 border-b border-border px-4 py-3 text-left transition-colors hover:bg-muted/70 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-ring',
        unread && 'bg-primary/[0.06]',
      )}
    >
      <span className={cn('mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground', unread && 'bg-primary/15 text-primary')}>
        <Icon className="size-3.5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="truncate text-sm font-semibold">{author}</span>
          <time className="ml-auto shrink-0 text-xs text-muted-foreground" dateTime={new Date(notification.event.created_at * 1000).toISOString()}>
            {relativeTime(notification.event.created_at)}
          </time>
        </span>
        <span className="mt-0.5 block text-sm text-muted-foreground">{label}</span>
        {preview && <span className="mt-1 block line-clamp-2 text-sm text-foreground/80">{preview}</span>}
        {parentId && (parent || parentsLoading) && <ParentPreview parent={parent} />}
      </span>
      {unread && <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
    </button>
  );
}

/** A muted, quoted snippet of the note a reply is answering. */
function ParentPreview({ parent }: { parent?: NostrEvent }) {
  if (!parent) {
    return <Skeleton className="mt-1.5 h-3.5 w-3/4" aria-label="Loading the note this replies to" />;
  }
  const snippet = parent.content.replace(/\s+/g, ' ').trim();
  if (!snippet) return null;
  return (
    <span className="mt-1.5 flex min-w-0 gap-1 border-l-2 border-border pl-2 text-xs text-muted-foreground">
      <span aria-hidden>↳</span>
      <span className="shrink-0">replying to:</span>
      <span className="min-w-0 truncate italic">{snippet}</span>
    </span>
  );
}

function LoadingNotifications() {
  return <div className="space-y-4 p-4" aria-label="Loading notifications"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-4/5" /><Skeleton className="h-12 w-11/12" /></div>;
}

function EmptyNotifications() {
  return <div className="m-4 rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">No notifications yet. When someone interacts with your notes or profile, they’ll appear here.</div>;
}

function NotificationError() {
  return <div className="m-4 rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">Notifications could not be loaded. Check your relay connection and try again.</div>;
}
