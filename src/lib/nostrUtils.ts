import { nip19 } from 'nostr-tools';
import type { NostrEvent, NostrMetadata } from '@nostrify/nostrify';

/** Protocols we are willing to put into an href or a src. */
const SAFE_PROTOCOLS = new Set(['https:', 'http:', 'mailto:', 'nostr:']);

/**
 * Returns the URL only if it uses a protocol that cannot execute script.
 * Everything reaching this function came from a relay, so `javascript:` and
 * `data:` URLs must never survive it.
 */
export function sanitizeUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url, window.location.origin);
    return SAFE_PROTOCOLS.has(parsed.protocol) ? parsed.href : undefined;
  } catch {
    return undefined;
  }
}

/** A short, stable stand-in when someone has published no display name. */
export function genUserName(pubkey: string): string {
  return `npub…${pubkey.slice(-6)}`;
}

/** The published name, or undefined when the profile has none. */
export function profileName(metadata: NostrMetadata | undefined): string | undefined {
  return metadata?.display_name?.trim() || metadata?.name?.trim() || undefined;
}

export function displayName(pubkey: string, metadata?: NostrMetadata): string {
  return profileName(metadata) || genUserName(pubkey);
}

export function npubOf(pubkey: string): string {
  try {
    return nip19.npubEncode(pubkey);
  } catch {
    return pubkey;
  }
}

/** `npub1abcdef…uvwxyz`: recognisable at a glance, short enough for a row. */
export function shortNpub(pubkey: string): string {
  const npub = npubOf(pubkey);
  return npub.length > 20 ? `${npub.slice(0, 11)}…${npub.slice(-6)}` : npub;
}

const UNITS: [limit: number, divisor: number, unit: Intl.RelativeTimeFormatUnit][] = [
  [60, 1, 'second'],
  [3600, 60, 'minute'],
  [86400, 3600, 'hour'],
  [604800, 86400, 'day'],
  [2629800, 604800, 'week'],
  [31557600, 2629800, 'month'],
];

/** "3 min ago" style timestamps, localized by the browser. */
export function relativeTime(unixSeconds: number): string {
  const formatter = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  const diff = unixSeconds - Math.floor(Date.now() / 1000);
  const magnitude = Math.abs(diff);

  for (const [limit, divisor, unit] of UNITS) {
    if (magnitude < limit) {
      return formatter.format(Math.round(diff / divisor), unit);
    }
  }
  return formatter.format(Math.round(diff / 31557600), 'year');
}

export function absoluteTime(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleString();
}

/**
 * Relay hints travel inside `nprofile`/`nevent`/`naddr` identifiers and are the
 * only reason many deep links resolve at all: the event often lives on a relay
 * the reader does not subscribe to. They are carried through window params as a
 * comma-separated list.
 */
export function encodeRelayHints(relays: string[] | undefined): string | undefined {
  const safe = (relays ?? []).filter((url) => url.startsWith('wss://') || url.startsWith('ws://'));
  return safe.length > 0 ? safe.join(',') : undefined;
}

export function decodeRelayHints(value: string | undefined): string[] | undefined {
  if (!value) return undefined;
  const relays = value.split(',').filter((url) => url.startsWith('wss://') || url.startsWith('ws://'));
  return relays.length > 0 ? relays : undefined;
}

/** First value of a tag, e.g. `tagValue(event, 'title')`. */
export function tagValue(event: NostrEvent, name: string): string | undefined {
  return event.tags.find(([tagName]) => tagName === name)?.[1];
}

/** All values of a repeated tag. */
export function tagValues(event: NostrEvent, name: string): string[] {
  return event.tags.filter(([tagName]) => tagName === name).map(([, value]) => value).filter(Boolean);
}

/**
 * The event a reply points at, following NIP-10: prefer an explicit `root`
 * marker, fall back to the first *unmarked* `e` tag (the deprecated scheme
 * puts the root id first: `["e", <root-id>], ["e", <reply-id>]`). A `mention`
 * or `reply`-only marker is never treated as the root — a mention isn't
 * part of the thread, and a lone `reply` marker without `root` is malformed
 * per NIP-10 rather than an implicit root.
 */
export function rootReference(event: NostrEvent): string | undefined {
  const marked = event.tags.find(([name, , , marker]) => name === 'e' && marker === 'root');
  if (marked) return marked[1];
  const positional = event.tags.filter(([name, , , marker]) => name === 'e' && !marker);
  return positional[0]?.[1];
}

/**
 * True for a reply per NIP-10: a marked `root`/`reply` `e` tag, or an
 * unmarked one (the deprecated positional scheme). An `e` tag marked
 * `mention` alone does not make an event a reply — it cites another event
 * without being part of its thread.
 */
export function isReply(event: NostrEvent): boolean {
  return event.tags.some(([name, , , marker]) => name === 'e' && marker !== 'mention');
}

/**
 * The event a reply is directly responding to, following NIP-10: prefer an
 * explicit `reply` marker, fall back to the last *unmarked* `e` tag (the
 * deprecated positional scheme puts the direct parent last), then to the
 * marked `root` (a top-level reply carries only that tag). Mentions are never
 * a parent, and an event never parents itself.
 */
export function replyReference(event: NostrEvent): string | undefined {
  const marked = event.tags.find(([name, , , marker]) => name === 'e' && marker === 'reply');
  if (marked?.[1] && marked[1] !== event.id) return marked[1];

  const positional = event.tags.filter(([name, , , marker]) => name === 'e' && !marker);
  for (let index = positional.length - 1; index >= 0; index -= 1) {
    const value = positional[index][1];
    if (value && value !== event.id) return value;
  }

  const root = rootReference(event);
  return root && root !== event.id ? root : undefined;
}

export interface ReplyNode {
  event: NostrEvent;
  /** Pubkey of the direct parent's author, for "Replying to …" attribution. */
  parentPubkey?: string;
  children: ReplyNode[];
  /** True when the event landed here as a fallback, not via its NIP-10 tags. */
  misplaced: boolean;
  /** Whether this event's chain loops back on itself. */
  cycle?: boolean;
}

/**
 * Groups replies beneath their NIP-10 parent, defensively:
 *
 * - Parents missing from `events` (delayed or never fetched) promote their
 *   children to the root list, marked `misplaced` — nothing disappears.
 * - Cyclic chains (a replies to b, b replies to a) are broken by detaching
 *   the edge that closes the loop, so rendering always terminates.
 * - Conflicting markers resolve in `replyReference`'s fixed order, so every
 *   event lands under exactly one parent; duplicate event ids collapse.
 */
export function buildReplyTree(rootId: string, events: NostrEvent[]): ReplyNode[] {
  const unique = new Map<string, NostrEvent>();
  for (const event of events) {
    if (event.id !== rootId && !unique.has(event.id)) unique.set(event.id, event);
  }

  const nodes = new Map<string, ReplyNode>();
  const roots: ReplyNode[] = [];

  const nodeFor = (event: NostrEvent): ReplyNode => {
    let node = nodes.get(event.id);
    if (!node) {
      node = { event, children: [], misplaced: false };
      nodes.set(event.id, node);
    }
    return node;
  };

  const attach = (parentId: string, child: ReplyNode, misplaced: boolean) => {
    if (parentId === rootId) {
      child.misplaced = misplaced;
      roots.push(child);
      return;
    }
    const parentEvent = unique.get(parentId);
    if (!parentEvent) {
      // The parent was never fetched — surface the reply at the root instead
      // of dropping a whole branch of the conversation.
      child.misplaced = true;
      roots.push(child);
      return;
    }
    child.parentPubkey = parentEvent.pubkey;
    child.misplaced = misplaced;
    nodeFor(parentEvent).children.push(child);
  };

  const sorted = [...unique.values()].sort((a, b) => a.created_at - b.created_at || a.id.localeCompare(b.id));

  for (const event of sorted) {
    const node = nodeFor(event);
    const parentId = replyReference(event);

    if (!parentId || parentId === event.id) {
      attach(rootId, node, Boolean(parentId));
      continue;
    }

    // Walking the chain towards the root; hitting this event's own
    // descendants means its `reply` tag closes a cycle.
    let cycle = false;
    const seen = new Set<string>([event.id]);
    let cursor: string | undefined = parentId;
    while (cursor && cursor !== rootId) {
      if (seen.has(cursor)) {
        cycle = true;
        break;
      }
      seen.add(cursor);
      const parent: NostrEvent | undefined = unique.get(cursor);
      if (!parent) break;
      cursor = replyReference(parent);
    }

    if (cycle) {
      node.cycle = true;
      attach(rootId, node, true);
    } else {
      attach(parentId, node, false);
    }
  }

  // Children arrived in created_at order; only cycles can attach late.
  const sortChildren = (list: ReplyNode[]) => {
    list.sort((a, b) => a.event.created_at - b.event.created_at || a.event.id.localeCompare(b.event.id));
    for (const child of list) sortChildren(child.children);
  };
  sortChildren(roots);

  return roots;
}

/**
 * The id of the thread an event belongs to: its NIP-10 root reference, or the
 * event itself when it is a thread root. Opening a reply must not make that
 * reply the root of new answers.
 */
export function threadRootId(event: NostrEvent): string {
  return rootReference(event) ?? event.id;
}

/** The pubkey a NIP-10 `e` tag carries for the referenced event, if any. */
function referencedPubkey(event: NostrEvent, id: string): string | undefined {
  const tag = event.tags.find(([name, value, , , pubkey]) => name === 'e' && value === id && pubkey);
  return tag?.[4];
}

/**
 * NIP-10 tags for a kind-1 reply to `parent`.
 *
 * - The `root` marker always points at the real thread root, even when
 *   `parent` is itself a reply; the `reply` marker is added only when the
 *   parent is not the root.
 * - `p` tags carry the parent's author plus all of the parent's `p` tags,
 *   deduplicated and without `ownPubkey` (no need to notify yourself).
 *
 * `root` is the loaded root event when available, so its author can be added
 * to the root `e` tag; otherwise the pubkey falls back to the parent's tags.
 */
export function buildReplyTags(
  parent: NostrEvent,
  ownPubkey?: string,
  root?: Pick<NostrEvent, 'id' | 'pubkey'>,
): string[][] {
  const rootId = threadRootId(parent);
  const isTopLevel = rootId === parent.id;
  const rootPubkey = isTopLevel
    ? parent.pubkey
    : root?.id === rootId
      ? root.pubkey
      : referencedPubkey(parent, rootId);

  const tags: string[][] = [['e', rootId, '', 'root', ...(rootPubkey ? [rootPubkey] : [])]];
  if (!isTopLevel) tags.push(['e', parent.id, '', 'reply', parent.pubkey]);

  const pubkeys = new Set<string>();
  for (const pubkey of [parent.pubkey, ...tagValues(parent, 'p')]) {
    if (pubkey !== ownPubkey) pubkeys.add(pubkey);
  }
  for (const pubkey of pubkeys) tags.push(['p', pubkey]);

  return tags;
}

/**
 * The ancestors of `opened`, root first, walking NIP-10 parent references
 * through `events`. When a link is missing (not fetched yet, or broken) the
 * walk stops: `missing` names the first unknown parent so it can be fetched,
 * and `gap` is true when the chain no longer connects to the root. The root
 * is still listed first whenever it is loaded, so the conversation's start is
 * always visible.
 */
export function ancestorChain(
  opened: NostrEvent,
  events: Iterable<NostrEvent>,
): { root?: NostrEvent; chain: NostrEvent[]; gap: boolean; missing?: string } {
  const rootId = threadRootId(opened);
  if (rootId === opened.id) return { chain: [], gap: false };

  const byId = new Map<string, NostrEvent>();
  for (const event of events) byId.set(event.id, event);
  const root = byId.get(rootId);

  const chain: NostrEvent[] = [];
  const seen = new Set<string>([opened.id]);
  let cursor = replyReference(opened);
  while (cursor && cursor !== rootId && !seen.has(cursor)) {
    seen.add(cursor);
    const parent = byId.get(cursor);
    if (!parent) return { root, chain: chain.reverse(), gap: true, missing: cursor };
    chain.push(parent);
    cursor = replyReference(parent);
  }

  return {
    root,
    chain: chain.reverse(),
    gap: cursor !== rootId,
    missing: cursor === rootId && !root ? rootId : undefined,
  };
}

/**
 * The replies to show beneath `openedId` in a thread rooted at `rootId`:
 * the opened note's own subtree. When the opened note is the root, replies
 * whose parent could not be resolved are returned separately as `orphaned`.
 */
export function threadReplies(
  rootId: string,
  openedId: string,
  events: NostrEvent[],
): { replies: ReplyNode[]; orphaned: ReplyNode[] } {
  const tree = buildReplyTree(rootId, events);
  if (rootId === openedId) {
    return {
      replies: tree.filter((node) => !node.misplaced),
      orphaned: tree.filter((node) => node.misplaced),
    };
  }

  const stack = [...tree];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node) break;
    if (node.event.id === openedId) return { replies: node.children, orphaned: [] };
    stack.push(...node.children);
  }
  return { replies: [], orphaned: [] };
}

/** Earliest valid NIP-40 deadline in Unix seconds, or Infinity for no expiry. */
export function eventExpiration(event: Pick<NostrEvent, 'tags'>): number {
  let deadline = Infinity;
  for (const [name, value] of event.tags) {
    if (name !== 'expiration' || !value || !/^\d+$/.test(value)) continue;
    const timestamp = Number(value);
    if (Number.isSafeInteger(timestamp)) deadline = Math.min(deadline, timestamp);
  }
  return deadline;
}

export function isExpired(event: Pick<NostrEvent, 'tags'>): boolean {
  return eventExpiration(event) <= Math.floor(Date.now() / 1000);
}
