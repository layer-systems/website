import { AppFrameContext } from '@/os/appAppearance';
import { useContext, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Layout primitives every app is built from. They exist so app content fills
 * its window like an application, instead of centring a column of text like a
 * web page: the toolbar is fixed, only the body scrolls.
 */

export function AppLayout({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('@container flex h-full min-h-0 flex-col bg-background', className)}>{children}</div>;
}

export function AppToolbar({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'app-toolbar flex min-h-14 shrink-0 flex-wrap items-center gap-2 border-b border-border bg-card px-3 py-2 @lg:px-4',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function AppBody({ children, className, onScroll }: { children: ReactNode; className?: string; onScroll?: React.UIEventHandler<HTMLDivElement> }) {
  return (
    <div onScroll={onScroll} className={cn('os-scroll min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden', className)}>
      {children}
    </div>
  );
}

export function AppSidebar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <aside
      className={cn(
        'os-scroll w-60 shrink-0 overflow-y-auto border-r border-border bg-sidebar p-2',
        className,
      )}
    >
      {children}
    </aside>
  );
}

export function AppSplit({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('flex min-h-0 flex-1', className)}>{children}</div>;
}

/** Keep the detail subtree mounted across resizes so drafts and chat survive. */
export function AppPanes({
  compact,
  selected,
  list,
  children,
}: {
  compact: boolean;
  selected: boolean;
  list: ReactNode;
  children: ReactNode;
}) {
  return (
    <AppSplit>
      {(!compact || !selected) && (
        <AppSidebar className={compact ? 'w-full border-0 bg-background p-0' : 'w-64 p-2'}>
          {list}
        </AppSidebar>
      )}
      {(!compact || selected) && <AppBody>{children}</AppBody>}
    </AppSplit>
  );
}

export function EmptyState({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  const Icon = useContext(AppFrameContext)?.app.icon;
  return (
    <div className="app-empty flex min-h-full flex-col items-center justify-center gap-2 px-6 py-10 text-center">
      {Icon && <span className="app-mark mb-3 size-14 rounded-2xl"><Icon className="size-7" aria-hidden /></span>}
      <p className="text-xl font-semibold tracking-tight">{title}</p>
      {hint && <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">{hint}</p>}
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
}

export function AppSectionTitle({ children }: { children: ReactNode }) {
  return (
    <h2 className="px-4 pt-4 pb-2 text-xs font-bold uppercase tracking-widest text-primary">
      {children}
    </h2>
  );
}
