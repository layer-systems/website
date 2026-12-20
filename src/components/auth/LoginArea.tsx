import { useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import AuthDialog from './AuthDialog';
import { QuickLoginDialog } from './QuickLoginDialog';
import { useLoggedInAccounts } from '@/hooks/useLoggedInAccounts';
import { useLoginActions } from '@/hooks/useLoginActions';
import { getNip07Provider, hasConnect } from '@/lib/nip07';
import { AccountSwitcher } from './AccountSwitcher';
import { cn } from '@/lib/utils';

export interface LoginAreaProps {
  className?: string;
  /** Sized to sit inside the OS menu bar rather than a page header. */
  compact?: boolean;
}

export function LoginArea({ className, compact }: LoginAreaProps) {
  const { currentUser } = useLoggedInAccounts();
  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const [quickLoginPubkey, setQuickLoginPubkey] = useState<string | null>(null);

  const login = useLoginActions();

  // An extension that can give the site an account (connect) is asked for one
  // straight away, since it shows the account itself. Otherwise one that
  // exposes a pubkey gets the one-tap "Welcome back" dialog. Either way a
  // refusal falls through to the full dialog.
  const handleJoin = async () => {
    const provider = getNip07Provider();
    if (hasConnect(provider)) {
      try {
        await login.extension();
        return;
      } catch {
        // Declined or errored — fall through to the full dialog.
      }
    } else if (provider) {
      try {
        const pubkey = await provider.getPublicKey();
        if (pubkey) {
          setQuickLoginPubkey(pubkey);
          return;
        }
      } catch {
        // Extension declined or errored — fall through to the full dialog.
      }
    }
    setAuthDialogOpen(true);
  };

  return (
    <div className={cn('inline-flex items-center justify-center', className)}>
      {currentUser ? (
        <AccountSwitcher compact={compact} onAddAccountClick={() => setAuthDialogOpen(true)} />
      ) : (
        <Button
          onClick={handleJoin}
          className={cn(
            'flex items-center gap-2 rounded-full bg-primary font-medium text-primary-foreground transition-all hover:bg-primary/90 animate-scale-in',
            compact ? 'h-5 px-2.5 text-xs' : 'px-5 py-2',
          )}
        >
          <span className="truncate">Join</span>
        </Button>
      )}

      {quickLoginPubkey && (
        <QuickLoginDialog
          isOpen={quickLoginPubkey !== null}
          pubkey={quickLoginPubkey}
          onClose={() => setQuickLoginPubkey(null)}
          onOtherLogin={() => {
            setQuickLoginPubkey(null);
            setAuthDialogOpen(true);
          }}
        />
      )}

      <AuthDialog
        isOpen={authDialogOpen}
        onClose={() => setAuthDialogOpen(false)}
      />
    </div>
  );
}
