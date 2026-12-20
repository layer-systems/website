import { useEffect, useMemo, useState } from 'react';
import { FileText, Loader2, RotateCw } from 'lucide-react';
import { useLiveEvents } from '@/hooks/useLiveEvents';
import { AppBody, AppLayout, AppToolbar, EmptyState } from '@/components/os/AppChrome';
import { FeedScopeSelect } from '@/components/nostr/FeedScopeSelect';
import { NoteCard } from '@/components/nostr/NoteCard';
import { Composer } from './Composer';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { type FeedScopeState, useFeedScope } from '@/hooks/useFeedScope';
import { useMutedPubkeys } from '@/hooks/useMuteList';
import { useWindowManager } from '@/os/useWindowManager';
import { isTimelineNote } from '@/lib/noteEvents';
import type { AppProps } from '@/os/types';

const PAGE_SIZE = 50;

function useFeed({ authors }: FeedScopeState, live: boolean) {
  return useLiveEvents('feed', {
    filters: authors === null || authors?.length
      ? [{ kinds: [1], authors: authors ?? undefined, limit: PAGE_SIZE * 2 }] : [],
    accept: isTimelineNote,
    limit: PAGE_SIZE,
    live,
  });
}

export default function FeedApp({ setTitle, windowId }: AppProps) {
  const { user } = useCurrentUser();
  const { openApp, focusedId } = useWindowManager();
  const [atTop, setAtTop] = useState(true);
  const feedScope = useFeedScope('feed:scope');
  const { scope, setScope, authors, label } = feedScope;

  useEffect(() => {
    setTitle(`Feed — ${label}`);
  }, [label, setTitle]);

  const query = useFeed(feedScope, atTop && focusedId === windowId);
  const mutedPubkeys = useMutedPubkeys();
  const visibleNotes = useMemo(
    () => (query.data ?? []).filter((event) => !mutedPubkeys.includes(event.pubkey)),
    [query.data, mutedPubkeys],
  );

  // A disabled query (authors still resolving) is pending, not loading.
  const isLoading = query.isPending;
  const hasNoFollows = scope === 'following' && authors?.length === 0;
  const allMuted = (query.data?.length ?? 0) > 0 && visibleNotes.length === 0;

  return (
    <AppLayout>
      <AppToolbar className="gap-1">
        <FeedScopeSelect state={feedScope} />
        <div className="ml-auto flex items-center gap-2">
          {query.isFetching && <Loader2 className="size-3.5 animate-spin text-muted-foreground" aria-hidden />}
          <Button
            size="sm"
            className="gap-1.5"
            onClick={() => openApp('notes')}
          >
            <FileText className="size-3.5" aria-hidden />
            New note
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="size-9"
            aria-label="Refresh"
            title="Refresh"
            onClick={() => {
              if (scope === 'following') void feedScope.refetchFollows();
              void query.refetch();
            }}
            disabled={query.isFetching || (scope === 'following' && feedScope.followsFetching)}
          >
            <RotateCw aria-hidden />
          </Button>
        </div>
      </AppToolbar>

      <AppBody className="app-canvas space-y-3 p-3 @lg:p-4" onScroll={(event) => setAtTop(event.currentTarget.scrollTop <= 0)}>
        {query.isPaused && (
          <p role="status" className="bg-muted px-4 py-2 text-sm">Offline. Feed updates will resume when you reconnect.</p>
        )}
        {user && <Composer />}

        {feedScope.followsError ? (
          <EmptyState
            title="Couldn't load your follow list"
            hint="Check your relay connections and try again."
            action={<Button size="sm" onClick={() => void feedScope.refetchFollows()} disabled={feedScope.followsFetching}>Retry</Button>}
          />
        ) : hasNoFollows ? (
          <EmptyState
            title="You are not following anyone yet"
            hint="Switch to Global to find people, then follow them from their profile."
            action={
              <Button size="sm" onClick={() => setScope('global')}>
                Browse Global
              </Button>
            }
          />
        ) : isLoading ? (
          <FeedSkeleton />
        ) : query.isError ? (
          <EmptyState title="Couldn’t load notes" action={<Button onClick={query.refetch}>Try again</Button>} />
        ) : allMuted ? (
          <EmptyState
            title="Nothing to show"
            hint="Every note on this page is from an account you muted or blocked."
          />
        ) : visibleNotes.length > 0 ? (
          visibleNotes.map((event) => <NoteCard key={event.id} event={event} className="app-panel" />)
        ) : (
          <EmptyState
            title="No notes yet"
            hint="Your relays returned no notes. Try again or check your connections."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="outline" onClick={() => openApp('relays')}>Check relays</Button>
                <Button disabled={query.isFetching} onClick={() => query.refetch()}>
                  <RotateCw className={query.isFetching ? 'motion-safe:animate-spin' : undefined} aria-hidden />
                  Try again
                </Button>
              </div>
            }
          />
        )}
      </AppBody>
    </AppLayout>
  );
}

function FeedSkeleton() {
  return (
    <div className="divide-y divide-border">
      {Array.from({ length: 6 }).map((_, index) => (
        <div key={index} className="flex gap-3 px-4 py-3">
          <Skeleton className="size-9 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-32" />
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-4/5" />
          </div>
        </div>
      ))}
    </div>
  );
}
