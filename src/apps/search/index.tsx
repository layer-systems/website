import { useEffect, useMemo, useRef, useState } from 'react';
import { useNostr } from '@nostrify/react';
import { mergeEvents } from '@/lib/noteEvents';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { NostrEvent, NostrMetadata } from '@nostrify/nostrify';
import { nip05 } from 'nostr-tools';
import { Hash, Loader2, Search, UserRound } from 'lucide-react';
import { AppBody, AppLayout, AppToolbar, EmptyState } from '@/components/os/AppChrome';
import { NoteCard } from '@/components/nostr/NoteCard';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { displayName, sanitizeUrl } from '@/lib/nostrUtils';
import { fetchRelayInfo } from '@/lib/nip86';
import { normalizeRelayUrl, relayInfoUrl } from '@/lib/relayList';
import { useAppContext } from '@/hooks/useAppContext';
import { useNip05 } from '@/hooks/useNip05';
import { useWindowManager } from '@/os/useWindowManager';
import type { AppProps } from '@/os/types';
import { noteMatches, parseSearchInput, type SearchInput } from './searchUtils';

const LIMIT = 50;
// Known NIP-50 relays, used even when configured relays lack search support
// or their NIP-11 documents cannot be read (for example, because of CORS).
const DEFAULT_SEARCH_RELAYS = ['wss://relay.ditto.pub/', 'wss://search.nos.today/'];

interface SearchResults {
  resolvedPubkey?: string;
  notes: NostrEvent[];
  profiles: NostrEvent[];
}

function profileMatches(event: NostrEvent, term: string): boolean {
  try {
    const metadata = JSON.parse(event.content) as NostrMetadata;
    const query = term.toLowerCase();
    return [metadata.name, metadata.display_name, metadata.nip05]
      .some((value) => value?.toLowerCase()?.includes(query));
  } catch {
    return false;
  }
}

function useSearch(input: SearchInput) {
  const { nostr } = useNostr();
  const { config } = useAppContext();
  const queryClient = useQueryClient();
  const readRelays = config.relayMetadata.relays.filter((relay) => relay.read).map((relay) => relay.url);

  return useQuery<SearchResults>({
    queryKey: ['nostr', 'search', input, readRelays],
    enabled: input.type !== 'empty',
    queryFn: async ({ signal }) => {
      const options = { signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]) };
      if (input.type === 'profile') {
        const events = await nostr.query(
          [
            { kinds: [0], authors: [input.pubkey], limit: LIMIT },
            { kinds: [1], authors: [input.pubkey], limit: LIMIT },
          ],
          { ...options, relays: input.relays },
        );
        return { notes: events.filter((event) => event.kind === 1), profiles: events.filter((event) => event.kind === 0) };
      }

      if (input.type === 'nip05') {
        const pointer = await nip05.queryProfile(input.value);
        if (!pointer || !/^[0-9a-f]{64}$/.test(pointer.pubkey)) return { notes: [], profiles: [] };
        const events = await nostr.query(
          [
            { kinds: [0], authors: [pointer.pubkey], limit: LIMIT },
            { kinds: [1], authors: [pointer.pubkey], limit: LIMIT },
          ],
          options,
        );
        return { resolvedPubkey: pointer.pubkey, notes: events.filter((event) => event.kind === 1), profiles: events.filter((event) => event.kind === 0) };
      }

      if (input.type === 'empty') return { notes: [], profiles: [] };
      let relays: string[] | undefined;
      if (input.type === 'text') {
        const candidates = [...new Set(readRelays.flatMap((url) => {
          const normalized = normalizeRelayUrl(url);
          return normalized.ok ? [normalized.url] : [];
        }))].filter((url) => !DEFAULT_SEARCH_RELAYS.includes(url));
        const supported = await Promise.all(candidates.map(async (url) => {
          const { info } = await queryClient.fetchQuery({
            queryKey: ['search-relay-info', url],
            queryFn: async ({ signal: infoSignal }) => ({
              info: await fetchRelayInfo(relayInfoUrl(url), {
                signal: AbortSignal.any([infoSignal, AbortSignal.timeout(1500)]),
              }),
            }),
            staleTime: 5 * 60_000,
          });
          return info?.supported_nips?.includes(50) ? [url] : [];
        }));
        signal.throwIfAborted();
        relays = [...DEFAULT_SEARCH_RELAYS, ...supported.flat()];
      }
      const filters = input.type === 'hashtag'
        ? [{ kinds: [1], '#t': [input.value], limit: LIMIT }]
        : [{ kinds: [1], search: input.value, limit: LIMIT }, { kinds: [0], search: input.value, limit: LIMIT }];
      const events = await nostr.query(filters, { ...options, relays });
      const profiles = events.filter((event) => event.kind === 0);
      return {
        notes: events.filter((event) => event.kind === 1 && (input.type !== 'text' || noteMatches(event.content, input.value))),
        profiles: input.type === 'text' ? profiles.filter((event) => profileMatches(event, input.value)) : profiles,
      };
    },
    structuralSharing: (old, next) => {
      const current = next as SearchResults;
      const previous = old as SearchResults | undefined;
      // A NIP-05 address can change owners between searches.
      const known = previous?.resolvedPubkey === current.resolvedPubkey ? previous?.notes : undefined;
      return { ...current, notes: mergeEvents(known, current.notes.filter((note) => note.content.trim()), LIMIT) };
    },
    staleTime: 30_000,
  });
}

export default function SearchApp({ setTitle }: AppProps) {
  const [term, setTerm] = useState('');
  const [submittedTerm, setSubmittedTerm] = useState('');
  const submitted = useMemo(() => parseSearchInput(submittedTerm), [submittedTerm]);
  const field = useRef<HTMLInputElement>(null);
  const results = useSearch(submitted);

  useEffect(() => setTitle('Search'), [setTitle]);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const input = parseSearchInput(term);
    if (input.type !== 'empty' && JSON.stringify(input) === JSON.stringify(submitted)) void results.refetch();
    setSubmittedTerm(term.trim());
  };

  return (
    <AppLayout>
      <AppToolbar className="py-3">
        <form className="flex w-full gap-2" onSubmit={submit}>
          <Input
            ref={field}
            type="search"
            enterKeyHint="search"
            aria-label="Search Nostr"
            value={term}
            onChange={(event) => {
              setTerm(event.target.value);
              if (!event.target.value.trim()) setSubmittedTerm('');
            }}
            placeholder="Notes, people or #hashtags"
            className="h-10 min-w-0 rounded-xl bg-muted/50 md:text-base"
          />
          <Button type="submit" size="sm" className="h-10 gap-1.5" disabled={!term.trim() || (results.isFetching && term.trim() === submittedTerm)}>
            {results.isFetching ? <Loader2 className="motion-safe:animate-spin" aria-hidden /> : <Search aria-hidden />}
            Search
          </Button>
        </form>
        {submittedTerm && term.trim() !== submittedTerm && (
          <p role="status" className="min-w-0 truncate text-sm text-muted-foreground">Last search was “{submittedTerm}”</p>
        )}
      </AppToolbar>
      <AppBody key={submittedTerm}>
        {submitted.type === 'empty' ? (
          <EmptyState
            title="Search the Nostr network"
            hint="Find notes and people by phrase, hashtag, npub or NIP-05 address."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                {['nostr', 'photography', 'music'].map((topic) => (
                  <Button
                    key={topic}
                    variant="outline"
                    className="rounded-full text-primary"
                    onClick={() => {
                      const hashtag = '#' + topic;
                      setTerm(hashtag);
                      setSubmittedTerm(hashtag);
                    }}
                  >
                    #{topic}
                  </Button>
                ))}
              </div>
            }
          />
        ) : results.isPaused && !results.data ? (
          <EmptyState title="You’re offline" hint="Search will resume when you reconnect." />
        ) : results.isLoading ? (
          <SearchSkeleton />
        ) : results.isError && !results.data ? (
          <EmptyState title="Search unavailable" hint="Your relays could not complete this search. Try again in a moment." action={<Button size="sm" variant="outline" onClick={() => results.refetch()}>Try again</Button>} />
        ) : (results.data?.notes.length ?? 0) + (results.data?.profiles.length ?? 0) === 0 ? (
          <EmptyState
            title="No results found"
            hint="Try a broader phrase or check the spelling of the identifier."
            action={
              <Button variant="outline" onClick={() => {
                setTerm('');
                setSubmittedTerm('');
                field.current?.focus();
              }}>
                Clear search
              </Button>
            }
          />
        ) : (
          <>
            {results.data && results.data.profiles.length > 0 && (
              <section aria-labelledby="profile-results">
                <ResultHeading id="profile-results" icon={<UserRound className="size-3.5" aria-hidden />}>People</ResultHeading>
                {results.data.profiles.map((event) => <ProfileResult key={event.id} event={event} />)}
              </section>
            )}
            {results.data && results.data.notes.length > 0 && (
              <section aria-labelledby="content-results">
                <ResultHeading id="content-results" icon={submitted.type === 'hashtag' ? <Hash className="size-3.5" aria-hidden /> : <Search className="size-3.5" aria-hidden />}>
                  {submitted.type === 'hashtag' ? `Posts tagged #${submitted.value}` : 'Notes & replies'}
                </ResultHeading>
                {results.data.notes.map((event) => <NoteCard key={event.id} event={event} />)}
              </section>
            )}
          </>
        )}
      </AppBody>
    </AppLayout>
  );
}

function ResultHeading({ id, icon, children }: { id: string; icon: React.ReactNode; children: React.ReactNode }) {
  return <h2 id={id} className="flex items-center gap-1.5 border-b border-border bg-muted/30 px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{icon}{children}</h2>;
}

function ProfileResult({ event }: { event: NostrEvent }) {
  const { openApp } = useWindowManager();
  let metadata: NostrMetadata | undefined;
  try { metadata = JSON.parse(event.content) as NostrMetadata; } catch { /* invalid metadata is rendered safely with a fallback */ }
  const { data: verifiedNip05 } = useNip05(event.pubkey, metadata?.nip05);
  const name = displayName(event.pubkey, metadata);
  const picture = sanitizeUrl(metadata?.picture);
  return (
    <button type="button" onClick={() => openApp('profile', { pubkey: event.pubkey })} className="flex w-full items-center gap-3 border-b border-border px-4 py-3 text-left hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-ring">
      <Avatar className="size-10"><AvatarImage src={picture} alt="" /><AvatarFallback>{name.slice(0, 2).toUpperCase()}</AvatarFallback></Avatar>
      <span className="min-w-0"><span className="block truncate text-sm font-semibold">{name}</span>{verifiedNip05 && <span className="block truncate text-xs text-muted-foreground">{verifiedNip05}</span>}</span>
    </button>
  );
}

function SearchSkeleton() {
  return <div className="space-y-3 p-4" role="status"><span className="sr-only">Searching…</span>{Array.from({ length: 4 }).map((_, index) => <div key={index} className="space-y-2"><Skeleton className="h-3.5 w-28" /><Skeleton className="h-4 w-full" /></div>)}</div>;
}
