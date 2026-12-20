import { useEffect, useEffectEvent, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { useNostr } from '@nostrify/react';
import type { NostrEvent, NostrFilter } from '@nostrify/nostrify';
import { onlineManager, skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { matchFilters } from 'nostr-tools';
import { mergeEvents, publishedKey } from '@/lib/noteEvents';
import { useAppContext } from './useAppContext';

const subscribeOnline = (listener: () => void) => onlineManager.subscribe(listener);

export function useReadRelays(hints?: string[]) {
  const { config } = useAppContext();
  const read = config.relayMetadata.relays.filter((relay) => relay.read).map((relay) => relay.url);
  return [...new Set([...read, ...(hints ?? [])])].sort();
}

interface Options {
  filters: NostrFilter[];
  hints?: string[];
  accept: (event: NostrEvent) => boolean;
  limit?: number;
  live?: boolean;
}

/**
 * One REQ supplies both history and live updates. Keep listening past EOSE
 * and fold batches into the scoped cache, even when a slower relay answers late.
 */
export function useLiveEvents(name: string, { filters, hints, accept, limit, live = true }: Options) {
  const { nostr } = useNostr();
  const client = useQueryClient();
  const online = useSyncExternalStore(subscribeOnline, () => onlineManager.isOnline());
  const [refresh, refetch] = useReducer((n: number) => n + 1, 0);
  // Callers construct filters inline. Resubscribe only when their values change.
  const relays = useReadRelays(hints);
  const scope = JSON.stringify({ filters, relays });
  const getRequest = useEffectEvent(() => ({
    filters, relays,
    matches: (event: NostrEvent) => matchFilters(filters, event) && accept(event),
  }));
  const key = useMemo(() => ['nostr', name, scope], [name, scope]);
  const { data: cached } = useQuery<NostrEvent[]>({ queryKey: key, queryFn: skipToken, gcTime: 300_000 });
  const { data: published } = useQuery<NostrEvent[]>({ queryKey: publishedKey, queryFn: skipToken });
  const enabled = filters.length > 0;
  const [failed, setFailed] = useState<string | null>(null);
  const lastRefresh = useRef(refresh);

  useEffect(() => {
    if (!enabled || !online) return;
    // Pausing a feed while reading must not itself trigger a refresh.
    const manual = lastRefresh.current !== refresh;
    lastRefresh.current = refresh;
    if (!live && !manual && client.getQueryData(key)) return;
    const request = getRequest();
    const controller = new AbortController();
    const { signal } = controller;
    let pending: NostrEvent[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
      clearTimeout(timer);
      timer = undefined;
      if (signal.aborted) return;
      client.setQueryData<NostrEvent[]>(key, (old) => mergeEvents(old, pending, limit));
      pending = [];
      setFailed(null);
    };
    const timeout = setTimeout(() => {
      if (pending.length) flush();
      if (!client.getQueryData(key)) setFailed(scope);
      if (!live) controller.abort();
    }, 6000);

    const listen = async () => {
      for await (const message of nostr.req(request.filters, { relays: request.relays, signal })) {
        if (signal.aborted) return;
        if (message[0] === 'CLOSED') break;
        if (message[0] === 'EOSE') {
          flush();
          clearTimeout(timeout);
          if (!live) return;
        } else if (request.matches(message[2])) {
          pending.push(message[2]);
          timer ??= setTimeout(flush, 150);
        }
      }
    };
    // NRelay reconnects dropped sockets. A subscription that actually ends
    // needs a new request, even if some history already arrived.
    const onEnd = () => {
      if (signal.aborted) return;
      clearTimeout(timeout);
      if (pending.length) flush();
      if (!client.getQueryData(key)) setFailed(scope);
      if (live) retry = setTimeout(refetch, 15_000);
    };
    void listen().then(onEnd, onEnd);
    return () => {
      controller.abort();
      clearTimeout(retry);
      clearTimeout(timer);
      clearTimeout(timeout);
    };
  }, [client, enabled, key, limit, live, nostr, online, refresh, scope]);

  // Use exactly the same scope and validation for local writes and relay
  // echoes. Keep successful writes even after the recent-publish buffer rolls over.
  useEffect(() => {
    if (!enabled || !published?.length) return;
    const request = getRequest();
    const local = published.filter(request.matches);
    if (local.length) client.setQueryData<NostrEvent[]>(key, (old) => mergeEvents(old, local, limit));
  }, [client, enabled, key, limit, published]);

  const isError = !cached && failed === scope;
  const isPending = !cached && !isError;
  return {
    data: cached, isPending, isError, isPaused: !online,
    isLoading: isPending && enabled,
    isFetching: isPending && enabled && online,
    refetch: () => { setFailed(null); refetch(); },
  };
}
