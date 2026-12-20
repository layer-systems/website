import { useEffect, useRef, useState } from 'react';
import { MessageSquare, MessageSquareReply, Link2 } from 'lucide-react';
import type { NostrEvent } from '@nostrify/nostrify';
import { rememberPost } from '@/lib/noteEvents';
import { useQueryClient } from '@tanstack/react-query';
import { nip19 } from 'nostr-tools';
import { AuthorLine } from './AuthorLine';
import { NoteContent } from './NoteContent';
import { PowBadge } from './PowBadge';
import { BookmarkButton } from './BookmarkButton';
import { ModerationMenu } from './ModerationMenu';
import { ZapButton } from './ZapButton';
import { ReactionButton } from './ReactionButton';
import { Button } from '@/components/ui/button';
import { useWindowManager } from '@/os/useWindowManager';
import { useToast } from '@/hooks/useToast';
import { useRelayHints } from '@/hooks/useRelayHints';
import { genUserName } from '@/lib/nostrUtils';
import { cn } from '@/lib/utils';

interface NoteCardProps {
  event: NostrEvent;
  /** Hides the action row (used where actions would be redundant). */
  compact?: boolean;
  /** Turns the thread button into an inline reply affordance for this note. */
  onReply?: (event: NostrEvent) => void;
  /** True while this note is the one being answered in the inline composer. */
  replyOpen?: boolean;
  /** Scrolls this note into view and marks it, e.g. the reply a notification points at. */
  highlighted?: boolean;
  className?: string;
}

/**
 * One note in a list. Dense by design: a 44px-ish header, the content, and a
 * thin action row — no oversized card padding.
 */
export function NoteCard({ event, compact, onReply, replyOpen, highlighted, className }: NoteCardProps) {
  const client = useQueryClient();
  const { openApp } = useWindowManager();
  const { toast } = useToast();
  const hints = useRelayHints();
  // Tracks the same interaction that reveals the action row via CSS
  // (`group-hover`/`focus-within`), so `ZapButton` can defer its relay query
  // until this note is actually looked at instead of firing on every mount.
  const [revealed, setRevealed] = useState(false);
  const articleRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const article = articleRef.current;
    if (!highlighted || !article || typeof article.scrollIntoView !== 'function') return;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    article.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
  }, [highlighted]);

  const copyLink = async () => {
    try {
      // Without relay hints a shared link only resolves for people who happen
      // to read the same relays as the sender.
      const nevent = nip19.neventEncode({ id: event.id, author: event.pubkey, relays: hints });
      await navigator.clipboard.writeText(`${window.location.origin}/${nevent}`);
      toast({ title: 'Link copied' });
    } catch {
      toast({ title: 'Could not copy the link', variant: 'destructive' });
    }
  };

  return (
    <article
      ref={articleRef}
      aria-label={`Note by ${genUserName(event.pubkey)}`}
      aria-current={highlighted ? 'true' : undefined}
      className={cn(
        'group border-b border-border p-4 motion-safe:transition-colors last:border-b-0 hover:bg-muted/40',
        highlighted && 'bg-primary/[0.06] shadow-[inset_2px_0_0_var(--color-primary)] hover:bg-primary/10',
        className,
      )}
      onMouseEnter={() => setRevealed(true)}
      onFocus={() => setRevealed(true)}
    >
      <AuthorLine pubkey={event.pubkey} createdAt={event.created_at} badges={<PowBadge event={event} />} />

      <div className="mt-3 @lg:pl-11">
        <NoteContent content={event.content} className="text-base leading-relaxed @xl:text-lg" />

        {!compact && (
          <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-border/70 pt-2">
            {onReply ? (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 gap-1.5 px-2 text-xs text-muted-foreground"
                onClick={() => onReply(event)}
                aria-expanded={!!replyOpen}
                aria-controls="reply-composer"
              >
                <MessageSquareReply className="size-4" aria-hidden />
                Reply
              </Button>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 gap-1.5 px-2 text-xs text-muted-foreground"
                onClick={() => {
                  rememberPost(client, event);
                  openApp('notes', { id: event.id });
                }}
              >
                <MessageSquare className="size-4" aria-hidden />
                <span className="sr-only @xl:not-sr-only">Open thread</span>
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              className="h-7 gap-1.5 px-2 text-xs text-muted-foreground"
              onClick={copyLink}
            >
              <Link2 className="size-4" aria-hidden />
              <span className="sr-only @xl:not-sr-only">Copy link</span>
            </Button>
            <ZapButton target={event} revealed={revealed} />
            <ReactionButton target={event} />
            <BookmarkButton target={{ type: 'e', value: event.id }} onSave={() => rememberPost(client, event)} />
            <ModerationMenu pubkey={event.pubkey} event={event} className="ml-auto" />
          </div>
        )}
      </div>
    </article>
  );
}
