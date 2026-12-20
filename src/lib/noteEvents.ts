import type { NostrEvent } from '@nostrify/nostrify';
import type { QueryClient } from '@tanstack/react-query';
import { isExpired, isReply } from './nostrUtils';

export function newestFirst(a: NostrEvent, b: NostrEvent) {
  return b.created_at - a.created_at || a.id.localeCompare(b.id);
}

/** Regular events are immutable. Absence from a relay response isn't a deletion. */
export function mergeEvents(previous: NostrEvent[] = [], incoming: NostrEvent[], limit?: number) {
  const events = new Map<string, NostrEvent>();
  for (const event of [...previous, ...incoming]) {
    if (!isExpired(event)) events.set(event.id, event);
  }
  return [...events.values()].sort(newestFirst).slice(0, limit);
}

export function isTimelineNote(event: NostrEvent) {
  return event.kind === 1 && Boolean(event.content.trim()) && !isReply(event);
}

/** A missed lookup must not clear an immutable event we already opened. */
export function keepKnownPost(old: unknown, next: unknown) {
  const post = (next ?? old) as NostrEvent | null | undefined;
  return post && !isExpired(post) ? post : null;
}

export const publishedKey = ['nostr', 'published-posts'] as const;

export function rememberPost(client: QueryClient, event: NostrEvent) {
  if (isExpired(event)) return;
  if (event.kind === 1 || event.kind === 20) {
    client.setQueryData(['nostr', event.kind === 1 ? 'note' : 'image', event.id], event);
  }
}

/** Read and write relays may differ. Bridge the gap even for views opened after publishing. */
export function rememberPublished(client: QueryClient, event: NostrEvent) {
  if (![1, 20, 1111, 1311].includes(event.kind)) return;
  rememberPost(client, event);
  client.setQueryData<NostrEvent[]>(publishedKey, (old) => mergeEvents(old, [event], 100));
}
