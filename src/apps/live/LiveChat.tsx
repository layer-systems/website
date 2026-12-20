import { useState } from 'react';
import { useLiveEvents } from '@/hooks/useLiveEvents';
import { Skeleton } from '@/components/ui/skeleton';
import { Loader2, Send } from 'lucide-react';
import { AppBody, EmptyState } from '@/components/os/AppChrome';
import { AuthorLine } from '@/components/nostr/AuthorLine';
import { NoteContent } from '@/components/nostr/NoteContent';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useNostrPublish } from '@/hooks/useNostrPublish';
import { useToast } from '@/hooks/useToast';

const LIVE_CHAT_KIND = 1311;

function useLiveChat(address: string) {
  return useLiveEvents('live-chat', {
    filters: [{ kinds: [LIVE_CHAT_KIND], '#a': [address], limit: 200 }],
    accept: (event) => Boolean(event.content.trim()),
    limit: 200,
  });
}

/** The chat channel tied to one NIP-53 live event, addressed by its `a` tag. */
export function LiveChat({ address }: { address: string }) {
  const { user } = useCurrentUser();
  const chat = useLiveChat(address);
  const publish = useNostrPublish();
  const { toast } = useToast();
  const [message, setMessage] = useState('');

  const trimmed = message.trim();

  const send = async () => {
    if (!trimmed || publish.isPending) return;
    try {
      await publish.mutateAsync({ kind: LIVE_CHAT_KIND, content: trimmed, tags: [['a', address]] });
      setMessage('');
    } catch (error) {
      toast({
        title: 'Could not send',
        description: error instanceof Error ? error.message : 'No relay accepted the message.',
        variant: 'destructive',
      });
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppBody>
        {chat.data && chat.data.length > 0 ? (
          <ul className="divide-y divide-border">
            {chat.data.toReversed().map((event) => (
              <li key={event.id} className="px-4 py-2.5">
                <AuthorLine pubkey={event.pubkey} createdAt={event.created_at} size="sm" />
                <div className="mt-1 pl-9">
                  <NoteContent content={event.content} className="text-[14px]" />
                </div>
              </li>
            ))}
          </ul>
        ) : chat.isPending ? (
          <Skeleton className="m-4 h-10 w-3/4" />
        ) : chat.isError ? (
          <EmptyState title="Couldn’t load chat" action={<Button onClick={chat.refetch}>Try again</Button>} />
        ) : (
          <EmptyState title="No chat messages yet" hint={user ? 'Say hello.' : undefined} />
        )}
      </AppBody>

      {user && (
        <div className="flex shrink-0 items-end gap-2 border-t border-border p-3">
          <Textarea
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                event.preventDefault();
                void send();
              }
            }}
            placeholder="Say something…"
            rows={1}
            className="min-h-9 flex-1 resize-none py-2 text-[14px]"
          />
          <Button size="sm" onClick={send} disabled={!trimmed || publish.isPending} className="shrink-0 gap-1.5">
            {publish.isPending ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : (
              <Send className="size-3.5" aria-hidden />
            )}
            Send
          </Button>
        </div>
      )}
    </div>
  );
}
