import { AppFrameContext, appStyle } from '@/os/appAppearance';
import { Activity, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, LayoutGrid, X, Zap } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { LoginArea } from '@/components/auth/LoginArea';
import { NotificationsSheet } from '@/components/nostr/NotificationsCenter';
import { NowPlaying } from './NowPlaying';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { useWindowManager } from '@/os/useWindowManager';
import { getApp } from '@/os/registry';
import { cn } from '@/lib/utils';
import { useNostrLogin } from '@nostrify/react/login';
import type { AppParams, WindowState } from '@/os/types';
import { useHomeScreen } from '@/hooks/useHomeScreen';
import { iconAtPoint, useIconDrag, type DragPoint } from '@/os/useIconDrag';
import { isFolderId } from '@/lib/appFolders';
import { HomeDock } from './HomeDock';
import { FolderView } from './FolderView';
import { AppGlyph, FolderGlyph } from './HomeGlyph';
import { HomeIconMenu } from './HomeIconMenu';

/**
 * On a phone the window metaphor only gets in the way, so the same apps and
 * the same window state are presented as a home screen plus one full-screen
 * app at a time.
 */
export function MobileAppShell({ onSearch }: { onSearch: () => void }) {
  const { windows, focusedId, openApp, minimizeAll } = useWindowManager();
  const { logins } = useNostrLogin();
  const active = useMemo(
    () => windows.find((win) => win.id === focusedId && !win.minimized),
    [windows, focusedId],
  );
  const activeApp = active ? getApp(active.appId) : undefined;

  return (
    <div className={cn("flex h-full flex-col bg-background", activeApp && "os-app")} style={activeApp && appStyle(activeApp.id)}>
      <header className={cn("flex shrink-0 items-center gap-2 border-b px-3", activeApp ? "app-titlebar h-14" : "os-menubar-surface h-12 border-os-window-border/60")}>
        {active ? (
          <button
            type="button"
            onClick={minimizeAll}
            className="-ml-1 flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-1 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <ChevronLeft className="size-5" aria-hidden />
            Home
          </button>
        ) : (
          <span className="flex min-w-0 items-center gap-1.5 truncate text-sm font-semibold">
            <Zap className="size-5 shrink-0 fill-primary text-primary" aria-hidden />
            <span className="truncate">LAYER.systems</span>
          </span>
        )}

        <span className="mx-auto flex min-w-0 items-center gap-2 text-sm font-semibold tracking-tight">
          {activeApp && <span className="app-mark"><activeApp.icon className="size-4" aria-hidden /></span>}
          <span className="truncate">{active?.title}</span>
        </span>

        <NowPlaying compact />
        <NotificationsSheet />

        {windows.length > 0 && <AppSwitcher />}
        <LoginArea className={cn(active && 'hidden')} />
      </header>

      <div className="os-scroll min-h-0 flex-1 overflow-hidden" key={logins[0]?.pubkey ?? 'guest'}>
        {!active && <HomeScreen onOpen={openApp} onSearch={onSearch} />}
        {windows.map((win) => (
          <MobileWindow key={win.id} win={win} active={win.id === active?.id} />
        ))}
      </div>
    </div>
  );
}

function MobileWindow({ win, active }: { win: WindowState; active: boolean }) {
  const { setWindowTitle, setWindowParams } = useWindowManager();
  const setTitle = useCallback((title: string) => setWindowTitle(win.id, title), [setWindowTitle, win.id]);
  const setParams = useCallback((params: AppParams) => setWindowParams(win.id, params), [setWindowParams, win.id]);

  const content = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = content.current;
    return () => {
      // Hidden videos keep playing even after their controls disappear.
      element?.querySelectorAll('video').forEach((video) => video.pause());
    };
  }, [active]);

  // Load saved apps on first use, then preserve state and scroll position
  // while Activity disconnects effects in the background.
  const [visited, setVisited] = useState(active);
  if (active && !visited) setVisited(true);
  const app = getApp(win.appId);
  if (!app || !visited) return null;

  return (
    <Activity mode={active ? 'visible' : 'hidden'}>
      <div className="h-full" ref={content}>
        <ErrorBoundary fallback={
          <div className="p-8 text-center text-sm text-muted-foreground">
            {win.title} stopped responding. Close it in the app switcher and reopen it to retry.
          </div>
        }>
          <Suspense fallback={<MobileSkeleton />}>
            <AppFrameContext value={{ app }}>
              <app.component windowId={win.id} params={win.params} setTitle={setTitle} setParams={setParams} />
            </AppFrameContext>
          </Suspense>
        </ErrorBoundary>
      </div>
    </Activity>
  );
}

function AppSwitcher() {
  const { windows, focusedId, restoreWindow, closeWindow } = useWindowManager();
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        className="relative grid size-11 shrink-0 place-items-center rounded-xl hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
        aria-label="Open app switcher"
      >
        <LayoutGrid className="size-5" aria-hidden />
        <span className="absolute top-0 right-0 min-w-4 rounded-full bg-primary px-1 text-[11px] font-semibold text-primary-foreground" aria-hidden>
          {windows.length}
        </span>
      </SheetTrigger>
      <SheetContent side="bottom" className="max-h-[80dvh] gap-0 rounded-t-2xl pb-[max(1rem,env(safe-area-inset-bottom))]">
        <SheetHeader className="pr-12">
          <SheetTitle>Open apps</SheetTitle>
          <SheetDescription>Choose an app to pick up where you left off.</SheetDescription>
        </SheetHeader>
        <div className="os-scroll space-y-1 overflow-y-auto px-3">
          {[...windows].reverse().map((win) => {
            const app = getApp(win.appId);
            if (!app) return null;
            const current = win.id === focusedId;
            return (
              <div key={win.id} className={cn('flex items-center rounded-xl pr-1', current && 'bg-accent')}>
                <button
                  type="button"
                  aria-current={current || undefined}
                  onClick={() => {
                    restoreWindow(win.id);
                    setOpen(false);
                  }}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-xl p-2 text-left hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                >
                  <span className="app-mark size-10 rounded-xl" style={appStyle(app.id)}>
                    <app.icon className="size-5" aria-hidden />
                  </span>
                  <span className="truncate text-sm font-semibold">{win.title}</span>
                  {current && <span className="ml-auto text-xs font-medium text-accent-foreground">Current</span>}
                </button>
                <button
                  type="button"
                  aria-label={`Close ${win.title}`}
                  onClick={() => closeWindow(win.id)}
                  className="grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>
            );
          })}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** What dropping a dragged app here does: join `id` into a folder, or move in front of it. */
interface DropTarget {
  id: string;
  group: boolean;
  after: boolean;
}

/** Over another icon's tile groups (apps only — folders don't nest); over its label or edge reorders. */
function dropTargetAt(point: DragPoint, draggedId: string): DropTarget | null {
  const hit = iconAtPoint(point, 'data-home-icon-id', draggedId);
  if (!hit) return null;
  const tile = document.querySelector(`[data-home-icon-id="${CSS.escape(hit.id)}"]`)?.getBoundingClientRect();
  return {
    id: hit.id,
    group: hit.onTile && !isFolderId(draggedId),
    after: Boolean(tile && point.x > tile.left + tile.width / 2),
  };
}

function HomeScreen({ onOpen, onSearch }: { onOpen: (id: string) => void; onSearch: () => void }) {
  const [columns, setColumns] = useState(() => window.innerWidth < 480 ? 3 : 4);
  const [target, setTarget] = useState<DropTarget | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [pickedOrder, setPickedOrder] = useState<string[] | null>(null);
  const [openFolder, setOpenFolder] = useState<{ id: string; renaming: boolean } | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const home = useHomeScreen({ columns, rows: 8 }, 'mobile');
  const { appsById, foldersById, layout, setMobile, labelOf } = home;
  const order = layout.mobile;

  useEffect(() => {
    const onResize = () => setColumns(window.innerWidth < 480 ? 3 : 4);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const reorder = useCallback((id: string, beforeId: string | null) => {
    setMobile((current) => {
      const without = current.filter((item) => item !== id);
      const index = beforeId ? without.indexOf(beforeId) : without.length;
      const next = [...without];
      next.splice(index < 0 ? next.length : index, 0, id);
      return next;
    });
    const without = order.filter((item) => item !== id);
    const position = beforeId ? Math.max(0, without.indexOf(beforeId)) + 1 : order.length;
    setAnnouncement(`${labelOf(id)} moved to position ${position}.`);
  }, [labelOf, order, setMobile]);

  const group = useCallback((draggedId: string, targetId: string) => {
    const folder = home.merge(draggedId, targetId);
    if (!folder) return;
    setAnnouncement(isFolderId(targetId)
      ? `${labelOf(draggedId)} added to ${folder.name}.`
      : `New folder ${folder.name} with ${labelOf(targetId)} and ${labelOf(draggedId)}.`);
  }, [home, labelOf]);

  const drag = useIconDrag({
    onMove: (id, point) => setTarget(dropTargetAt(point, id)),
    onDrop: (id, point) => {
      setTarget(null);
      const drop = dropTargetAt(point, id);
      if (drop?.group) group(id, drop.id);
      else if (drop) {
        const others = order.filter((item) => item !== id);
        reorder(id, drop.after ? others[others.indexOf(drop.id) + 1] ?? null : drop.id);
      }
    },
    onCancel: () => setTarget(null),
  });

  const dropOutOfFolder = (appId: string, point: DragPoint) => {
    setTarget(null);
    setOpenFolder(null);
    const drop = dropTargetAt(point, appId);
    if (drop?.group) {
      group(appId, drop.id);
      return;
    }
    const source = home.folders.find((folder) => folder.apps.includes(appId));
    home.moveOut(appId, { relativeTo: drop ?? undefined });
    setAnnouncement(`${labelOf(appId)} moved out of ${source?.name ?? 'the folder'}.`);
  };

  const openItem = (id: string) => {
    if (isFolderId(id)) setOpenFolder({ id, renaming: false });
    else onOpen(id);
  };

  const onKeyDown = (id: string, event: React.KeyboardEvent<HTMLButtonElement>) => {
    const index = order.indexOf(id);
    if (event.key === 'Escape' && picked) {
      event.preventDefault();
      if (pickedOrder) setMobile(() => pickedOrder);
      setPicked(null);
      setPickedOrder(null);
      setAnnouncement('Move cancelled and original position restored.');
      return;
    }
    if (event.key === ' ' || (event.key === 'Enter' && picked === id)) {
      event.preventDefault();
      if (picked === id) {
        setPicked(null);
        setPickedOrder(null);
        setAnnouncement(`${labelOf(id)} dropped at position ${index + 1}.`);
      } else {
        setPicked(id);
        setPickedOrder(order);
        setAnnouncement(`${labelOf(id)} picked up. Use arrow keys to reorder, Enter to drop, Escape to cancel. To group it into a folder, open its menu with Shift+F10.`);
      }
      return;
    }
    if (picked !== id) return;
    const offset = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : event.key === 'ArrowUp' ? -columns : event.key === 'ArrowDown' ? columns : 0;
    if (!offset) return;
    event.preventDefault();
    const nextIndex = Math.max(0, Math.min(order.length - 1, index + offset));
    setMobile((current) => {
      const without = current.filter((item) => item !== id);
      const targetIndex = Math.max(0, Math.min(without.length, nextIndex));
      const next = [...without];
      next.splice(targetIndex, 0, id);
      return next;
    });
    setAnnouncement(`${labelOf(id)} moved to position ${nextIndex + 1}.`);
  };

  return (
    <div className="os-desktop-surface relative h-full">
      <div className="grid h-[calc(100%-5.5rem)] content-start grid-cols-3 gap-x-2 gap-y-4 overflow-y-auto px-4 py-6 min-[480px]:grid-cols-4">
        {order.map((id) => {
          const folder = foldersById.get(id);
          const app = appsById.get(id);
          if (!folder && !app) return null;
          const isDragging = drag.dragging === id;
          const isLifted = drag.lifted === id;
          const merging = target?.id === id && target.group;
          const insert = target?.id === id && !target.group;
          return (
            <HomeIconMenu
              key={id}
              id={id}
              home={home}
              announce={setAnnouncement}
              onOpen={() => openItem(id)}
              onRename={folder ? () => setOpenFolder({ id, renaming: true }) : undefined}
            >
              <button
                type="button"
                data-home-icon-id={id}
                aria-label={folder
                  ? `Folder ${folder.name}, ${folder.apps.length} apps`
                  : `${app!.title} — ${app!.description}`}
                aria-pressed={picked === id || undefined}
                aria-describedby={picked === id ? 'mobile-icon-layout-status' : undefined}
                {...drag.iconProps(id)}
                onClick={() => {
                  if (drag.consumeClick(id)) return;
                  openItem(id);
                }}
                onKeyDown={(event) => onKeyDown(id, event)}
                style={isDragging ? { translate: `${drag.offset.dx}px ${drag.offset.dy}px` } : undefined}
                className={cn(
                  'relative flex touch-manipulation flex-col items-center gap-2 rounded-xl p-2 select-none [-webkit-touch-callout:none] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                  // No transition while dragging, or the icon lags behind the finger.
                  isDragging
                    ? 'pointer-events-none z-10 scale-110'
                    : 'transition-[scale,background-color] motion-reduce:transition-none',
                  isLifted && !isDragging && 'scale-110',
                  !isLifted && 'active:scale-95',
                  picked === id && 'bg-primary/15',
                )}
              >
                {insert && (
                  // "It goes here": the dragged app lands in front of this one.
                  <span aria-hidden className={cn('absolute inset-y-2 w-1 rounded-full bg-white', target.after ? '-right-1' : '-left-1')} />
                )}
                {folder
                  ? <FolderGlyph folder={folder} appsById={appsById} size="mobile" mergeTarget={merging} className={isLifted ? 'shadow-lg' : undefined} />
                  : <AppGlyph app={app!} size="mobile" mergeTarget={merging} className={isLifted ? 'shadow-lg' : undefined} />}
                <span className="os-icon-label line-clamp-2 text-center text-[13px] font-semibold leading-tight break-all">{folder?.name ?? app!.title}</span>
              </button>
            </HomeIconMenu>
          );
        })}
      </div>
      <HomeDock home={home} onSearch={onSearch} />
      <FolderView
        folder={openFolder ? foldersById.get(openFolder.id) : undefined}
        home={home}
        size="mobile"
        renaming={openFolder?.renaming ?? false}
        onClose={() => setOpenFolder(null)}
        onOpenApp={(appId) => {
          setOpenFolder(null);
          onOpen(appId);
        }}
        onDragOutside={(appId, point) => setTarget(point ? dropTargetAt(point, appId) : null)}
        onDropOutside={dropOutOfFolder}
      />
      <span id="mobile-icon-layout-status" className="sr-only" aria-live="polite">{announcement}</span>
    </div>
  );
}

function MobileSkeleton() {
  return (
    <div className="space-y-4 p-6">
      <Skeleton className="h-5 w-40" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-4/5" />
    </div>
  );
}
