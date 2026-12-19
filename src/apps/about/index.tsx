import { useEffect } from 'react';
import { appStyle } from '@/os/appAppearance';
import { Zap } from 'lucide-react';
import { AppBody, AppLayout } from '@/components/os/AppChrome';
import { Button } from '@/components/ui/button';
import { useWindowManager } from '@/os/useWindowManager';
import { useEnabledApps } from '@/os/useEnabledApps';
import type { AppProps } from '@/os/types';
import { APP_NAME, APP_VERSION } from '@/lib/appMetadata';

const SHORTCUTS: [keys: string, action: string][] = [
  ['⌘K', 'Search apps and windows'],
  ['⌘,', 'Open Settings'],
  ['⌘`', 'Cycle through windows'],
  ['⌘W', 'Close the focused window'],
  ['⌘M', 'Minimize the focused window'],
];

export default function AboutApp({ setTitle }: AppProps) {
  const { openApp } = useWindowManager();
  const { apps } = useEnabledApps();

  useEffect(() => setTitle('About'), [setTitle]);

  return (
    <AppLayout>
      <AppBody className="app-canvas p-4 @lg:p-6">
        <div className="mx-auto max-w-md space-y-6">
          <header className="app-panel overflow-hidden">
            <div className="os-desktop-surface flex min-h-44 flex-col justify-end p-5 text-white">
              <div className="os-icon-label">
                <Zap className="mb-2 size-8 fill-white drop-shadow" aria-hidden />
                <h1 className="text-4xl font-bold tracking-tight">{APP_NAME}</h1>
                <p className="text-sm font-medium">Version {APP_VERSION}</p>
              </div>
            </div>
            <p className="p-5 text-base leading-relaxed">
              A Nostr client shaped like a desktop. Every part of it is an app in a window you
              can move, resize, stack and keep open side by side — reading a thread does not
              have to cost you the feed you were scrolling.
            </p>
          </header>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold tracking-tight">
              Apps
            </h2>
            <ul className="app-panel divide-y divide-border">
              {apps.map((app) => (
                <li key={app.id} className="flex items-center gap-3 px-3 py-2.5">
                  <span className="app-mark size-9 rounded-xl" style={appStyle(app.id)}><app.icon className="size-5" aria-hidden /></span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{app.title}</p>
                    <p className="truncate text-xs text-muted-foreground">{app.description}</p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={() => openApp(app.id)}
                  >
                    Open
                  </Button>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">
              Looking for more? Switch apps on or off in the{' '}
              <button
                type="button"
                className="underline underline-offset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                onClick={() => openApp('app-store')}
              >
                App Store
              </button>
              .
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold tracking-tight">
              Keyboard
            </h2>
            <ul className="app-panel divide-y divide-border">
              {SHORTCUTS.map(([keys, action]) => (
                <li key={keys} className="flex items-center justify-between px-3 py-2 text-sm">
                  <span>{action}</span>
                  <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs">
                    {keys}
                  </kbd>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">
              On Windows and Linux, use Ctrl instead of ⌘.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold tracking-tight">
              Protocol
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Built on Nostr. Notes are kind 1, profiles kind 0, follow lists kind 3, relay lists
              NIP-65, long-form articles NIP-23 and polls NIP-88. Nothing is stored on a server we control —
              your relays hold everything, and this desktop only reads and writes to them.
            </p>
          </section>
        </div>
      </AppBody>
    </AppLayout>
  );
}
