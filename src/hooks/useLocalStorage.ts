import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';

/**
 * Fired on `window` whenever `useLocalStorage` writes a key, so every
 * component sharing that key *within this document* stays in sync — the
 * native `storage` event only fires in *other* tabs/documents, never the
 * one that made the write. Without this, e.g. two "New Note" draft windows
 * open at once would silently diverge: each holds its own React state, both
 * write to the same localStorage entry, and neither sees the other's edits.
 */
const LOCAL_STORAGE_EVENT = 'app:local-storage';

interface LocalStorageEventDetail {
  key: string;
}

/**
 * Generic hook for managing localStorage state
 */
export function useLocalStorage<T>(
  key: string,
  defaultValue: T,
  serializer?: {
    serialize: (value: T) => string;
    deserialize: (value: string) => T;
  }
) {
  const serialize = serializer?.serialize || JSON.stringify;
  const deserialize = serializer?.deserialize || JSON.parse;

  // Keep the initial fallback stable even when callers pass an object literal.
  const [fallback, setFallback] = useState({ key, value: defaultValue });
  if (fallback.key !== key) setFallback({ key, value: defaultValue });

  const subscribe = useCallback((notify: () => void) => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === key || event.key === null) notify();
    };
    const onLocal = (event: Event) => {
      if ((event as CustomEvent<LocalStorageEventDetail>).detail?.key === key) notify();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(LOCAL_STORAGE_EVENT, onLocal);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(LOCAL_STORAGE_EVENT, onLocal);
    };
  }, [key]);

  // Read a primitive snapshot so React can detect writes missed while a
  // mobile window was hidden and its subscriptions were disconnected.
  const snapshot = useCallback(() => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }, [key]);
  const raw = useSyncExternalStore(subscribe, snapshot);
  const parse = useCallback((item: string | null): T => {
    try {
      return item ? deserialize(item) : fallback.value;
    } catch (error) {
      console.warn(`Failed to load ${key} from localStorage:`, error);
      return fallback.value;
    }
  }, [key, deserialize, fallback]);
  const state = useMemo(() => parse(raw), [parse, raw]);

  const setValue = useCallback(
    (value: T | ((prev: T) => T)) => {
      try {
        const next = value instanceof Function ? value(parse(snapshot())) : value;
        localStorage.setItem(key, serialize(next));
        window.dispatchEvent(new CustomEvent<LocalStorageEventDetail>(LOCAL_STORAGE_EVENT, { detail: { key } }));
      } catch (error) {
        console.warn(`Failed to save ${key} to localStorage:`, error);
      }
    },
    [key, serialize, parse, snapshot],
  );

  return [state, setValue] as const;
}
