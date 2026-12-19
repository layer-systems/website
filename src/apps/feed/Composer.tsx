import { useState } from 'react';
import { Loader2, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useNostrPublish } from '@/hooks/useNostrPublish';
import { isAbortError, usePowMining } from '@/hooks/usePowMining';
import { PowControl, PowStatus } from '@/components/nostr/PowControl';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useAuthor } from '@/hooks/useAuthor';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { displayName, sanitizeUrl } from '@/lib/nostrUtils';
import { useToast } from '@/hooks/useToast';

interface ComposerProps {
  kind?: 1 | 1111;
  /** Tags for a NIP-10 reply or NIP-22 comment. */
  replyTags?: string[][];
  placeholder?: string;
  onPublished?: () => void;
}

export function Composer({ kind = 1, replyTags, placeholder = 'What’s happening?', onPublished }: ComposerProps) {
  const { user } = useCurrentUser();
  const author = useAuthor(user?.pubkey);
  const publish = useNostrPublish();
  const { toast } = useToast();
  const [content, setContent] = useState('');
  const pow = usePowMining();

  if (!user) return null;

  const name = displayName(user.pubkey, author.data?.metadata);
  const picture = sanitizeUrl(author.data?.metadata?.picture);
  const trimmed = content.trim();

  const submit = async () => {
    if (!trimmed || publish.isPending) return;
    try {
      await publish.mutateAsync({
        kind,
        content: trimmed,
        // Copied: useNostrPublish appends to the array it's given.
        tags: [...(replyTags ?? [])],
        pow: pow.begin(),
      });
      pow.end();
      setContent('');
      toast({ title: kind === 1111 ? 'Comment published' : replyTags ? 'Reply published' : 'Note published' });
      onPublished?.();
    } catch (error) {
      pow.end();
      if (isAbortError(error)) return;
      toast({
        title: 'Could not publish',
        description: error instanceof Error ? error.message : 'No relay accepted the note.',
        variant: 'destructive',
      });
    }
  };

  return (
    <div className="app-panel flex gap-3 p-4 focus-within:ring-2 focus-within:ring-ring/50">
      <Avatar className="size-9 shrink-0">
        {picture && <AvatarImage src={picture} alt="" />}
        <AvatarFallback className="text-xs">{name.slice(0, 2).toUpperCase()}</AvatarFallback>
      </Avatar>

      <div className="min-w-0 flex-1 space-y-2">
        <Textarea
          value={content}
          onChange={(event) => setContent(event.target.value)}
          onKeyDown={(event) => {
            // ⌘/Ctrl+Enter sends, matching every other desktop composer.
            if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
              event.preventDefault();
              void submit();
            }
          }}
          placeholder={placeholder}
          rows={2}
          className="min-h-16 resize-none border-0 bg-transparent p-0 text-base shadow-none focus-visible:ring-0 md:text-base dark:bg-transparent"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          {pow.progress ? (
            <PowStatus progress={pow.progress} onCancel={pow.cancel} />
          ) : (
            <span className="hidden text-xs text-muted-foreground @md:inline">⌘↵ to publish</span>
          )}
          <div className="ml-auto flex items-center gap-1">
            <PowControl settings={pow.settings} onChange={pow.setSettings} disabled={publish.isPending} />
            <Button size="sm" onClick={submit} disabled={!trimmed || publish.isPending} className="gap-1.5">
              {publish.isPending ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : (
                <Send className="size-3.5" aria-hidden />
              )}
              {kind === 1111 ? 'Comment' : replyTags ? 'Reply' : 'Publish'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
