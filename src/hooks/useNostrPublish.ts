import { useNostr } from "@nostrify/react";
import { useMutation, useQueryClient, type UseMutationResult } from "@tanstack/react-query";

import { useCurrentUser } from "./useCurrentUser";
import { useAppContext } from "./useAppContext";
import { rememberPublished } from "@/lib/noteEvents";
import { clientTags } from "@/lib/clientTags";
import { getPow } from "@/lib/pow";
import { minePowInWorker } from "@/lib/powMiner";

import type { NostrEvent } from "@nostrify/nostrify";

/** Optional NIP-13 proof of work, mined in a worker before signing. */
export interface PublishPow {
  difficulty: number;
  signal?: AbortSignal;
  onProgress?: (hashes: number) => void;
}

type EventTemplate = Pick<NostrEvent, 'kind' | 'content'> &
  Partial<Pick<NostrEvent, 'tags' | 'created_at'>> & {
    pow?: PublishPow;
  };

export function useNostrPublish(): UseMutationResult<
  NostrEvent,
  Error,
  EventTemplate
> {
  const client = useQueryClient();
  const { nostr } = useNostr();
  const { user } = useCurrentUser();
  const { config } = useAppContext();

  return useMutation({
    mutationFn: async (t: EventTemplate) => {
      if (user) {
        // NPool.event resolves without sending anything when there are no routes.
        if (!config.relayMetadata.relays.some((relay) => relay.write)) {
          throw new Error("Configure a write relay before publishing.");
        }
        const tags = clientTags(t.kind, t.tags ?? [], config.publishClientTag !== false);

        let template = {
          kind: t.kind,
          content: t.content ?? "",
          tags,
          created_at: t.created_at ?? Math.floor(Date.now() / 1000),
        };

        // Mine before signing so the signer is only asked once, and with the
        // exact tags/created_at that produce the target id.
        if (t.pow && t.pow.difficulty > 0) {
          const { kind, content, tags, created_at } = await minePowInWorker(
            { ...template, pubkey: user.pubkey },
            t.pow.difficulty,
            { signal: t.pow.signal, onProgress: t.pow.onProgress },
          );
          template = { kind, content, tags, created_at };
        }

        const event = await user.signer.signEvent(template);

        if (t.pow && t.pow.difficulty > 0 && getPow(event.id) < t.pow.difficulty) {
          throw new Error("The signer altered the event, so its proof of work no longer holds.");
        }

        await nostr.event(event, { signal: AbortSignal.timeout(5000) });
        return event;
      } else {
        throw new Error("User is not logged in");
      }
    },
    onError: (error) => {
      console.error("Failed to publish event:", error);
    },
    onSuccess: (data) => {
      rememberPublished(client, data);
    },
  });
}