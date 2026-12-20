import { useEffect } from 'react';
import { useNostr } from '@nostrify/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { NostrEvent } from '@nostrify/nostrify';
import { AppBody, AppLayout, AppSectionTitle, EmptyState } from '@/components/os/AppChrome';
import { LoginRequired } from '@/components/nostr/LoginRequired';
import { mergeEvents, rememberPost } from '@/lib/noteEvents';
import { NoteCard } from '@/components/nostr/NoteCard';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuthor } from '@/hooks/useAuthor';
import { useBookmarkedNoteIds, useMyBookmarkedArticles } from '@/hooks/useBookmarks';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useWindowManager } from '@/os/useWindowManager';
import { displayName, relativeTime, tagValue } from '@/lib/nostrUtils';
import type { AppProps } from '@/os/types';

function useBookmarkedNotes(ids: string[]) {
  const { nostr } = useNostr();
  const client = useQueryClient();

  return useQuery<NostrEvent[]>({
    queryKey: ['nostr', 'bookmarked-notes', ids.join(',')],
    enabled: ids.length > 0,
    queryFn: async ({ signal }) => {
      const events = await nostr.query([{ ids, kinds: [1], limit: ids.length }], {
        signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
      });
      // Adding or removing one bookmark changes the query key. Reuse known
      // notes by id, in the new list's order, even if a relay only returns a subset.
      const wanted = new Set(ids);
      const known = ids.flatMap((id) => client.getQueryData<NostrEvent>(['nostr', 'note', id]) ?? []);
      const notes = mergeEvents(known, events).filter((event) => wanted.has(event.id) && event.kind === 1);
      const byId = new Map(notes.map((event) => [event.id, event]));
      for (const note of notes) rememberPost(client, note);
      return [...wanted].flatMap((id) => byId.get(id) ?? []);
    },
    staleTime: 60_000,
  });
}

export default function BookmarksApp({ setTitle }: AppProps) {
  const { user } = useCurrentUser();
  const { openApp } = useWindowManager();

  useEffect(() => setTitle('Bookmarks'), [setTitle]);

  const noteIds = useBookmarkedNoteIds();
  const notes = useBookmarkedNotes(noteIds);
  const articles = useMyBookmarkedArticles();

  if (!user) {
    return <LoginRequired action="see your bookmarks" />;
  }

  const isLoading = (noteIds.length > 0 && notes.isLoading) || articles.isLoading;
  // React Query leaves `data` undefined on a failed query too, so an error
  // must be checked before treating "no data" as "no bookmarks" — otherwise
  // a relay/network failure reads as an empty list.
  const isError = (notes.isError || articles.isError) && !notes.data?.length && !articles.data?.length;
  const isEmpty =
    !isLoading && !isError && (notes.data?.length ?? 0) === 0 && (articles.data?.length ?? 0) === 0;

  return (
    <AppLayout>
      <AppBody className="app-canvas space-y-3 px-3 pb-4">
        {isLoading ? (
          <div className="space-y-3 p-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-16 w-full" />
            ))}
          </div>
        ) : isError ? (
          <EmptyState
            title="Couldn't load your bookmarks"
            hint="None of your relays responded. Check the Relays app or try again."
            action={
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  notes.refetch();
                  articles.refetch();
                }}
              >
                Try again
              </Button>
            }
          />
        ) : isEmpty ? (
          <EmptyState
            title="No bookmarks yet"
            hint="Bookmark a note or an article and it will show up here."
          />
        ) : (
          <>
            {notes.data && notes.data.length > 0 && (
              <>
                <AppSectionTitle>Notes</AppSectionTitle>
                {notes.data.map((event) => (
                  <NoteCard className="app-panel" key={event.id} event={event} />
                ))}
              </>
            )}
            {articles.data && articles.data.length > 0 && (
              <>
                <AppSectionTitle>Articles</AppSectionTitle>
                {articles.data.map((event) => (
                  <ArticleRow
                    key={event.id}
                    event={event}
                    onOpen={() =>
                      openApp('articles', {
                        pubkey: event.pubkey,
                        identifier: tagValue(event, 'd') ?? '',
                        kind: String(event.kind),
                      })
                    }
                  />
                ))}
              </>
            )}
          </>
        )}
      </AppBody>
    </AppLayout>
  );
}

function ArticleRow({ event, onOpen }: { event: NostrEvent; onOpen: () => void }) {
  const author = useAuthor(event.pubkey);
  const title = tagValue(event, 'title') ?? tagValue(event, 'd') ?? 'Untitled';

  return (
    <button
      type="button"
      onClick={onOpen}
      className="app-panel w-full p-4 text-left motion-safe:transition-colors hover:border-primary/40"
    >
      <span className="block truncate text-[14px] font-medium">{title}</span>
      <span className="mt-0.5 block truncate text-xs text-muted-foreground">
        {displayName(event.pubkey, author.data?.metadata)} · {relativeTime(event.created_at)}
      </span>
    </button>
  );
}
