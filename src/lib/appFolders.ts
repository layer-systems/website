import { z } from 'zod';
import type { AppCategory, AppDefinition } from '@/os/types';

/** Every folder id carries this prefix, so it can never collide with an app id. */
export const FOLDER_ID_PREFIX = 'folder:';
export const MAX_FOLDER_NAME_LENGTH = 40;

export interface AppFolder {
  /** `folder:<random>` — also the folder's id in the icon layout. */
  id: string;
  name: string;
  /** App ids, in the order they are shown inside the folder. */
  apps: string[];
}

const FolderSchema = z.object({
  id: z.string().regex(/^folder:[A-Za-z0-9_-]+$/).max(64),
  name: z.string().max(200),
  apps: z.array(z.string().min(1).max(64)).max(200),
});

export const FoldersSchema = z.array(FolderSchema).max(100);

export function isFolderId(id: string): boolean {
  return id.startsWith(FOLDER_ID_PREFIX);
}

export function newFolderId(): string {
  return `${FOLDER_ID_PREFIX}${crypto.getRandomValues(new Uint32Array(2)).join('-')}`;
}

/** Trims and collapses whitespace and caps the length; empty input yields `fallback`. */
export function normalizeFolderName(name: string, fallback = 'Folder'): string {
  const clean = name.replace(/\s+/g, ' ').trim().slice(0, MAX_FOLDER_NAME_LENGTH).trim();
  return clean || fallback;
}

const CATEGORY_NAMES: Record<AppCategory, string> = {
  social: 'Social',
  tools: 'Tools',
  system: 'System',
};

/** Like a phone: two apps from the same category name the folder after it. */
export function suggestFolderName(apps: Pick<AppDefinition, 'category'>[]): string {
  const [first] = apps;
  if (first && apps.every((app) => app.category === first.category)) return CATEGORY_NAMES[first.category];
  return 'Folder';
}

/**
 * Makes a stored structure safe to render against the current app registry:
 * unknown and duplicate apps are dropped (an app lives in one folder at most),
 * duplicate folders are dropped, names are normalized, and any folder left
 * with fewer than two apps dissolves — its app returns to the top level.
 */
export function reconcileFolders(folders: AppFolder[], appIds: string[]): AppFolder[] {
  const known = new Set(appIds);
  const placed = new Set<string>();
  const seenFolders = new Set<string>();
  const result: AppFolder[] = [];

  for (const folder of folders) {
    if (seenFolders.has(folder.id)) continue;
    seenFolders.add(folder.id);
    const apps: string[] = [];
    for (const id of folder.apps) {
      if (known.has(id) && !placed.has(id) && !apps.includes(id)) apps.push(id);
    }
    if (apps.length < 2) continue;
    for (const id of apps) placed.add(id);
    result.push({ id: folder.id, name: normalizeFolderName(folder.name), apps });
  }
  return result;
}

/**
 * The ids shown at the top level of the home screen, in registry order. A
 * folder takes the place of its first app, so a fresh layout keeps folders
 * near the apps they were made from.
 */
export function topLevelItems(folders: AppFolder[], appIds: string[]): string[] {
  const folderOf = new Map<string, string>();
  for (const folder of folders) {
    for (const app of folder.apps) folderOf.set(app, folder.id);
  }
  const items: string[] = [];
  const emitted = new Set<string>();
  for (const id of appIds) {
    const item = folderOf.get(id) ?? id;
    if (emitted.has(item)) continue;
    emitted.add(item);
    items.push(item);
  }
  return items;
}

export function folderContaining(folders: AppFolder[], appId: string): AppFolder | undefined {
  return folders.find((folder) => folder.apps.includes(appId));
}

function withoutApp(folders: AppFolder[], appId: string): AppFolder[] {
  return folders.map((folder) =>
    folder.apps.includes(appId) ? { ...folder, apps: folder.apps.filter((id) => id !== appId) } : folder,
  );
}

/** Moves `appId` into `folderId` (out of any folder it was in), at `index` or the end. */
export function addToFolder(folders: AppFolder[], folderId: string, appId: string, index?: number): AppFolder[] {
  return withoutApp(folders, appId).map((folder) => {
    if (folder.id !== folderId) return folder;
    const apps = [...folder.apps];
    apps.splice(index === undefined ? apps.length : Math.max(0, Math.min(apps.length, index)), 0, appId);
    return { ...folder, apps };
  });
}

export function renameFolder(folders: AppFolder[], folderId: string, name: string): AppFolder[] {
  return folders.map((folder) =>
    folder.id === folderId ? { ...folder, name: normalizeFolderName(name, folder.name) } : folder,
  );
}

/** Moves `appId` to `index` inside its own folder. */
export function moveWithinFolder(folders: AppFolder[], folderId: string, appId: string, index: number): AppFolder[] {
  return folders.map((folder) => {
    if (folder.id !== folderId || !folder.apps.includes(appId)) return folder;
    const apps = folder.apps.filter((id) => id !== appId);
    apps.splice(Math.max(0, Math.min(apps.length, index)), 0, appId);
    return { ...folder, apps };
  });
}

export interface RemoveResult {
  folders: AppFolder[];
  /** Set when the folder dissolved because only one app was left in it. */
  collapsed?: { folderId: string; remainingAppId: string };
}

/**
 * Takes `appId` out of its folder. A folder left with a single app dissolves —
 * there is no delete button; emptying a folder is how it goes away.
 */
export function removeFromFolder(folders: AppFolder[], appId: string): RemoveResult {
  const source = folderContaining(folders, appId);
  if (!source) return { folders };
  const remaining = source.apps.filter((id) => id !== appId);
  if (remaining.length >= 2) {
    return { folders: folders.map((folder) => (folder.id === source.id ? { ...folder, apps: remaining } : folder)) };
  }
  return {
    folders: folders.filter((folder) => folder.id !== source.id),
    collapsed: remaining[0] ? { folderId: source.id, remainingAppId: remaining[0] } : undefined,
  };
}
