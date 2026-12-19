import { useEffect, useMemo, useState } from 'react';
import { useNostr } from '@nostrify/react';
import { useQuery } from '@tanstack/react-query';
import { FileText, Loader2, RotateCw } from 'lucide-react';
import type { NostrEvent } from '@nostrify/nostrify';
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
import { isReply } from '@/lib/nostrUtils';
import type { AppProps } from '@/os/types';

const PAGE_SIZE = 50;

/**
 * A kind 1 event is only worth rendering if it has something to render. Relays
 * happily return blanks and oddities, so the feed validates before it draws.
 * Replies (NIP-10 `e` tags) are excluded too: without their parent for
 * context they read as indistinguishable, orphaned root posts — open the
 * thread from the Note app instead.
 */
function isRenderableNote(event: NostrEvent): boolean {
  return (
    event.kind === 1 &&
    typeof event.content === 'string' &&
    event.content.trim().length > 0 &&
    !isReply(event)
  );
}

function useFeed({ authors, queryKey }: FeedScopeState, live: boolean) {
  const { nostr } = useNostr();

  return useQuery<NostrEvent[]>({
    queryKey: ['nostr', 'feed', ...queryKey],
    // Unresolved or empty author lists have nothing to ask relays for.
    enabled: authors === null || (authors?.length ?? 0) > 0,
    queryFn: async ({ signal }) => {
      const filter = authors
        ? { kinds: [1], authors, limit: PAGE_SIZE }
        : { kinds: [1], limit: PAGE_SIZE };

      const request = AbortSignal.any([signal, AbortSignal.timeout(6000)]);
      const events = await nostr.query([filter], { signal: request });
      // NPool can resolve with partial results on abort. Keep the last
      // successful page in the query cache until a refresh completes.
      request.throwIfAborted();

      return events
        .filter(isRenderableNote)
        .sort((a, b) => b.created_at - a.created_at);
    },
    staleTime: 30_000,
    refetchInterval: live ? 30_000 : false,
    refetchOnWindowFocus: live,
    refetchOnReconnect: live ? 'always' : false,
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
        {user && <Composer onPublished={() => query.refetch()} />}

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
        ) : allMuted ? (
          <EmptyState
            title="Nothing to show"
            hint="Every note on this page is from an account you muted or blocked."
          />
        ) : visibleNotes.length > 0 ? (
          visibleNotes.map((event) => <NoteCard key={event.id} event={event} className="app-panel" />)
        ) : (
          <EmptyState
            title="Nothing came back"
            hint="Your relays returned no notes. Check the Relays app or try again."
            action={
              <Button size="sm" variant="outline" onClick={() => query.refetch()}>
                Try again
              </Button>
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
