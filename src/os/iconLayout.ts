import { FoldersSchema, type AppFolder } from '@/lib/appFolders';
import { z } from 'zod';

const LEGACY_KEY = 'nostr:icon-layout';
const STORAGE_KEY = 'nostr:icon-layout:v2';
const VERSION = 2;

export interface DesktopSlot {
  id: string;
  col: number;
  row: number;
}

export interface IconLayout {
  folders: AppFolder[];
  desktop: DesktopSlot[];
  mobile: string[];
}

export interface GridGeometry {
  columns: number;
  rows: number;
}

const SlotSchema = z.object({
  id: z.string().min(1),
  col: z.number().int().min(0),
  row: z.number().int().min(0),
});

const LayoutSchema = z.object({
  version: z.literal(VERSION),
  folders: FoldersSchema,
  desktop: z.array(SlotSchema).max(200),
  mobile: z.array(z.string().min(1)).max(200),
});

// Early folder builds also wrote version 1. Preserve their folders if present.
const LegacyLayoutSchema = LayoutSchema.extend({
  version: z.literal(1),
  folders: FoldersSchema.catch([]),
});

function firstFree(occupied: Set<string>, geometry: GridGeometry): Omit<DesktopSlot, 'id'> {
  for (let row = 0; row < geometry.rows; row += 1) {
    for (let col = 0; col < Math.min(3, geometry.columns); col += 1) {
      if (!occupied.has(`${col}:${row}`)) return { col, row };
    }
  }
  // Keep the initial grid compact while allowing free placement across the desktop.
  for (let row = 0; row < geometry.rows; row += 1) {
    for (let col = 3; col < geometry.columns; col += 1) {
      if (!occupied.has(`${col}:${row}`)) return { col, row };
    }
  }
  // A very small viewport can temporarily have fewer cells than apps. Keep
  // the remaining icons in the last stable row so they stay on-screen.
  return { col: 0, row: Math.max(0, geometry.rows - 1) };
}

export function defaultDesktopLayout(ids: string[], geometry: GridGeometry): DesktopSlot[] {
  const occupied = new Set<string>();
  return ids.map((id) => {
    const slot = firstFree(occupied, geometry);
    occupied.add(`${slot.col}:${slot.row}`);
    return { id, ...slot };
  });
}

/** Drops unknown IDs, clamps coordinates, resolves collisions, then adds new apps. */
export function reconcileDesktopLayout(
  saved: DesktopSlot[],
  ids: string[],
  geometry: GridGeometry,
): DesktopSlot[] {
  const eligible = new Set(ids);
  const seen = new Set<string>();
  const occupied = new Set<string>();
  const reconciled: DesktopSlot[] = [];

  for (const slot of saved) {
    if (!eligible.has(slot.id) || seen.has(slot.id)) continue;
    seen.add(slot.id);
    const col = Math.min(slot.col, Math.max(0, geometry.columns - 1));
    const row = Math.min(slot.row, Math.max(0, geometry.rows - 1));
    const key = `${col}:${row}`;
    const position = occupied.has(key) ? firstFree(occupied, geometry) : { col, row };
    occupied.add(`${position.col}:${position.row}`);
    reconciled.push({ id: slot.id, ...position });
  }

  for (const id of ids) {
    if (seen.has(id)) continue;
    const position = firstFree(occupied, geometry);
    occupied.add(`${position.col}:${position.row}`);
    reconciled.push({ id, ...position });
  }
  return reconciled;
}

export function reconcileMobileLayout(saved: string[], ids: string[]): string[] {
  const eligible = new Set(ids);
  const seen = new Set<string>();
  const ordered = saved.filter((id) => eligible.has(id) && !seen.has(id) && (seen.add(id), true));
  return [...ordered, ...ids.filter((id) => !seen.has(id))];
}

// The launcher and Settings share a snapshot even when storage is unavailable.
let snapshot: IconLayout | undefined;
let unsaved = false;

export function loadIconLayout(): IconLayout {
  // Other tabs may have changed the layout while the launcher was unmounted.
  if (unsaved && snapshot) return snapshot;
  return refreshIconLayout();
}

// Run after mount so rendering stays read-only. Older clients can continue
// writing the original key without touching the imported folder layout.
export function migrateIconLayout(): void {
  if (!snapshot || unsaved) return;
  try {
    if (localStorage.getItem(STORAGE_KEY) === null) saveIconLayout(snapshot);
  } catch {
    // The launcher can still use the in-memory layout.
  }
}

export function refreshIconLayout(): IconLayout {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw !== null) {
      snapshot = LayoutSchema.parse(JSON.parse(raw));
    } else {
      const legacy = localStorage.getItem(LEGACY_KEY);
      snapshot = legacy === null ? undefined : LegacyLayoutSchema.parse(JSON.parse(legacy));
    }
    unsaved = false;
  } catch {
    // Preserve the last usable layout on read errors.
  }
  return snapshot ?? { desktop: [], mobile: [], folders: [] };
}

export function saveIconLayout(layout: IconLayout): void {
  snapshot = layout;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...layout, version: VERSION }));
    unsaved = false;
  } catch {
    unsaved = true;
    // The in-memory snapshot still survives launcher remounts and resets.
  }
}

export function swapDesktopSlots(slots: DesktopSlot[], id: string, target: Omit<DesktopSlot, 'id'>): DesktopSlot[] {
  const source = slots.find((slot) => slot.id === id);
  if (!source) return slots;
  const displaced = slots.find((slot) => slot.col === target.col && slot.row === target.row && slot.id !== id);
  return slots.map((slot) => {
    if (slot.id === id) return { ...slot, ...target };
    if (slot.id === displaced?.id) return { ...slot, col: source.col, row: source.row };
    return slot;
  });
}

export const iconLayoutStorageKey = STORAGE_KEY;
