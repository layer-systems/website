import { cn } from '@/lib/utils';
import type { AppFolder } from '@/lib/appFolders';
import type { AppDefinition } from '@/os/types';

export type GlyphSize = 'desktop' | 'mobile';

const colors: Record<string, string> = {
  feed: '#f05a20', profile: '#3477eb', search: '#7c48e7', notes: '#df9412',
  articles: '#00897e', relays: '#db376e', 'app-store': '#167bcc',
  settings: '#52617b', about: '#5554d8', images: '#df4375', bookmarks: '#cf5437',
  lists: '#078980', calendar: '#d93652', podcasts: '#a044c2', media: '#217cc6',
};

const TILE: Record<GlyphSize, string> = {
  desktop: 'size-15 rounded-[18px]',
  mobile: 'size-14 rounded-2xl',
};

const APP_ICON: Record<GlyphSize, string> = {
  desktop: 'size-8',
  mobile: 'size-7',
};

interface GlyphProps {
  size: GlyphSize;
  /** Highlighted as the drop target of an app being dragged onto it. */
  mergeTarget?: boolean;
  className?: string;
}

export function AppGlyph({ app, size, mergeTarget, className }: GlyphProps & { app: AppDefinition }) {
  const Icon = app.icon;
  return (
    <span
      data-home-glyph
      style={{ backgroundColor: colors[app.id] ?? '#6745cb' }}
      className={cn(
        'os-app-tile flex shrink-0 items-center justify-center border border-white/30 transition-transform motion-reduce:transition-none',
        TILE[size],
        mergeTarget ? 'scale-110 border-primary ring-4 ring-primary/30' : 'border-white/30',
        className,
      )}
    >
      <Icon className={cn(APP_ICON[size], 'text-white')} aria-hidden />
    </span>
  );
}

/**
 * A folder looks like a phone's: a translucent tile previewing up to nine of
 * the apps inside, so it reads as "a group of these" without a label.
 */
export function FolderGlyph({
  folder,
  appsById,
  size,
  mergeTarget,
  className,
}: GlyphProps & { folder: AppFolder; appsById: Map<string, AppDefinition> }) {
  const preview = folder.apps.map((id) => appsById.get(id)).filter((app): app is AppDefinition => Boolean(app)).slice(0, 9);
  return (
    <span
      data-home-glyph
      className={cn(
        'grid shrink-0 grid-cols-3 content-center justify-items-center gap-0.5 border bg-slate-900/35 p-1.5 shadow-sm backdrop-blur-sm transition-transform motion-reduce:transition-none',
        TILE[size],
        mergeTarget ? 'scale-110 border-primary ring-4 ring-primary/30' : 'border-white/30',
        className,
      )}
    >
      {preview.map((app) => (
        <span
          key={app.id}
          style={{ backgroundColor: colors[app.id] ?? '#6745cb' }}
          className={cn(
            'flex items-center justify-center rounded-[4px]',
            size === 'desktop' ? 'size-3.5' : 'size-3',
          )}
        >
          <app.icon className={cn('text-white', size === 'desktop' ? 'size-2' : 'size-2.5')} aria-hidden strokeWidth={2.5} />
        </span>
      ))}
    </span>
  );
}
