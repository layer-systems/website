import { useState } from 'react';
import { Loader2, Send, Trash2 } from 'lucide-react';
import { PowControl, PowStatus } from '@/components/nostr/PowControl';
import { AppBody, AppLayout, AppToolbar } from '@/components/os/AppChrome';
import { Button } from '@/components/ui/button';
import { LoginArea } from '@/components/auth/LoginArea';
import { Textarea } from '@/components/ui/textarea';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import { useNostrPublish } from '@/hooks/useNostrPublish';
import { isAbortError, usePowMining } from '@/hooks/usePowMining';
import { useToast } from '@/hooks/useToast';

const DRAFT_KEY = 'layer-os:draft-note';

/**
 * A blank note kept as a local draft — not published until you say so, and
 * not lost between sessions or windows in the meantime. This is the "open a
 * new note" entry point (reachable from the Go menu, the command palette,
 * and the Feed toolbar) for writing something before deciding it is worth
 * publishing.
 */
export function DraftNote({ onPublished }: { onPublished: (id: string) => void }) {
  const { user } = useCurrentUser();
  const [draft, setDraft] = useLocalStorage(DRAFT_KEY, '');
  const publish = useNostrPublish();
  const { toast } = useToast();
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const pow = usePowMining();

  const trimmed = draft.trim();
  const wordCount = trimmed ? trimmed.split(/\s+/).length : 0;

  const handlePublish = async () => {
    // Guarded here too, not just via the button's `disabled` — React hasn't
    // necessarily re-rendered with publish.isPending yet when a second click
    // lands in the same tick, and mutateAsync itself doesn't dedupe calls.
    if (!trimmed || publish.isPending) return;
    try {
      const event = await publish.mutateAsync({ kind: 1, content: trimmed, tags: [], pow: pow.begin() });
      pow.end();
      // Another window may have edited the shared draft during signing.
      setDraft((current) => current === draft ? '' : current);
      toast({ title: 'Note published' });
      onPublished(event.id);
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

  const handleDiscard = () => {
    if (!confirmingDiscard) {
      setConfirmingDiscard(true);
      return;
    }
    setDraft('');
    setConfirmingDiscard(false);
  };

  return (
    <AppLayout>
      <AppToolbar>
        <span className="text-sm font-semibold">Local draft</span>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {pow.progress && <PowStatus progress={pow.progress} onCancel={pow.cancel} />}
          {draft && !publish.isPending && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 gap-1.5 px-2 text-xs text-muted-foreground"
              onClick={handleDiscard}
              onBlur={() => setConfirmingDiscard(false)}
            >
              <Trash2 className="size-3.5" aria-hidden />
              {confirmingDiscard ? 'Confirm discard' : 'Discard draft'}
            </Button>
          )}
          {user && (
            <PowControl settings={pow.settings} onChange={pow.setSettings} disabled={publish.isPending} />
          )}
          {user && (
            <Button
              size="sm"
              className="h-7 gap-1.5 px-2.5 text-xs"
              onClick={handlePublish}
              disabled={!trimmed || publish.isPending}
            >
              {publish.isPending ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : (
                <Send className="size-3.5" aria-hidden />
              )}
              Publish
            </Button>
          )}
        </div>
      </AppToolbar>

      <AppBody className="app-canvas flex flex-col gap-3 p-4">
        <Textarea
          readOnly={publish.isPending}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          aria-label="New note"
          placeholder="Write something…"
          autoFocus
          className="app-panel min-h-40 flex-1 resize-none rounded-2xl bg-card p-5 text-lg leading-relaxed focus-visible:ring-2 md:text-lg"
        />
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <span className="flex items-center gap-2">
            <LoginArea />
            {user ? 'Local draft on this device' : 'to publish'}
          </span>
          <span className="tabular-nums">{wordCount} {wordCount === 1 ? 'word' : 'words'}</span>
        </div>
      </AppBody>
    </AppLayout>
  );
}
