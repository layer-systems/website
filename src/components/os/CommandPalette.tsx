import { useState } from 'react';
import { ArrowDown, ArrowUp, CornerDownLeft, Store } from 'lucide-react';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { appStyle } from '@/os/appAppearance';
import { findReusableWindow } from '@/os/windowReducer';
import { useWindowManager } from '@/os/useWindowManager';
import { APPS, getApp } from '@/os/registry';
import type { AppDefinition } from '@/os/types';
import { useEnabledApps } from '@/os/useEnabledApps';

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function appKeywords(app: AppDefinition, title = app.title) {
  return [app.title, title, app.id, app.description, app.category];
}

// A name match takes precedence over mentions in other apps' descriptions.
function matchApp(_value: string, search: string, keywords: string[] = []) {
  const term = search.trim().toLowerCase();
  const [name, title, ...details] = keywords.map((word) => word.toLowerCase());
  if (!term || name === term || title === term) return 1;
  if (name?.includes(term) || title?.includes(term)) return 0.8;
  if (APPS.some((app) => app.title.toLowerCase().includes(term))) return 0;
  return details.some((text) => text.includes(term)) ? 0.5 : 0;
}

function AppMark({ app }: { app: AppDefinition }) {
  return (
    <span className="app-mark size-9 rounded-xl" style={appStyle(app.id)}>
      <app.icon className="size-5 text-white" aria-hidden />
    </span>
  );
}

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  const { openApp, windows, restoreWindow, focusedId } = useWindowManager();
  const { apps, isEnabled } = useEnabledApps();
  const [query, setQuery] = useState('');
  const running = new Set(windows.map((win) => win.appId));
  const launchable = apps.filter((app) => !findReusableWindow(windows, app));
  const available = query.trim() ? APPS.filter((app) => !isEnabled(app) && !running.has(app.id)) : [];

  const changeOpen = (next: boolean) => {
    if (!next) setQuery('');
    onOpenChange(next);
  };
  const run = (action: () => void) => {
    action();
    changeOpen(false);
  };

  return (
    <CommandDialog
      open={open}
      onOpenChange={changeOpen}
      title="Search apps"
      filter={matchApp}
      description="Open an app, switch windows or find more apps in the App Store."
      className="grid-cols-1 rounded-2xl max-sm:top-4 max-sm:translate-y-0 [&_[cmdk-item]]:gap-3 [&_[cmdk-item]]:rounded-xl [&_[data-slot=dialog-close]]:-m-3 [&_[data-slot=dialog-close]]:p-3"
    >
      <CommandInput
        placeholder="Search apps and windows"
        className="pr-8 text-base"
        value={query}
        onValueChange={setQuery}
        autoComplete="off"
      />
      <CommandList className="os-scroll max-h-[min(26rem,55dvh)]">
        <CommandEmpty>
          <p className="font-semibold">No matching apps or windows</p>
          <p className="mt-1 text-muted-foreground">Try an app name or category.</p>
        </CommandEmpty>

        {windows.length > 0 && (
          <CommandGroup heading="Open windows">
            {[...windows].reverse().map((win) => {
              const app = getApp(win.appId);
              if (!app) return null;
              return (
                <CommandItem
                  key={win.id}
                  value={win.id}
                  keywords={appKeywords(app, win.title)}
                  onSelect={() => run(() => restoreWindow(win.id))}
                >
                  <AppMark app={app} />
                  <span className="truncate font-medium">{win.title}</span>
                  <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                    {win.id === focusedId ? 'Current' : win.minimized ? 'Resume' : 'Switch'}
                  </span>
                </CommandItem>
              );
            })}
          </CommandGroup>
        )}

        {launchable.length > 0 && (
          <CommandGroup heading="Apps">
            {launchable.map((app) => (
              <CommandItem
                key={app.id}
                value={app.title}
                keywords={appKeywords(app, app.singleton === false ? `New ${app.title}` : app.title)}
                onSelect={() => run(() => openApp(app.id))}
              >
                <AppMark app={app} />
                <div className="min-w-0">
                  <div className="font-medium">{app.singleton === false ? 'New ' : ''}{app.title}</div>
                  <div className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">{app.description}</div>
                </div>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {available.length > 0 && (
          <CommandGroup heading="Available in the App Store">
            {available.map((app) => (
              <CommandItem
                key={app.id}
                value={app.title}
                keywords={appKeywords(app)}
                onSelect={() => run(() => openApp('app-store', { id: app.id }))}
              >
                <AppMark app={app} />
                <span className="font-medium">{app.title}</span>
                <span className="ml-auto flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                  <Store className="size-4" aria-hidden /> View
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
      <div className="hidden items-center gap-4 border-t bg-muted/40 px-4 py-3 text-xs text-muted-foreground sm:flex" aria-hidden>
        <span className="flex items-center gap-1"><ArrowUp className="size-3" /><ArrowDown className="size-3" /> Navigate</span>
        <span className="flex items-center gap-1"><CornerDownLeft className="size-3" /> Select</span>
        <span className="ml-auto">Esc to close</span>
      </div>
    </CommandDialog>
  );
}
