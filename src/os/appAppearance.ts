import { createContext } from 'react';
import type { CSSProperties } from 'react';
import type { AppDefinition } from './types';

const colors: Record<string, string> = {
  feed: '#f05a20', profile: '#3477eb', search: '#7c48e7', notes: '#cb830f',
  articles: '#00897e', relays: '#db376e', 'app-store': '#167bcc',
  settings: '#52617b', about: '#5554d8', images: '#df4375', bookmarks: '#cf5437',
  lists: '#078980', calendar: '#d93652', podcasts: '#a044c2', media: '#217cc6',
  'web-bookmarks': '#137c98', live: '#de3655', spells: '#7148d6',
  'relay-admin': '#29688f', polls: '#5857cb', workouts: '#07835c',
};

export function appColor(id: string) {
  return colors[id] ?? '#6745cb';
}

export function appStyle(id: string): CSSProperties {
  return { '--app-color': appColor(id) } as CSSProperties;
}

// Desktop windows can be much narrower than the browser. The mobile shell
// omits width to keep single-pane navigation even in landscape.
export const AppFrameContext = createContext<{ app: AppDefinition; width?: number } | null>(null);
