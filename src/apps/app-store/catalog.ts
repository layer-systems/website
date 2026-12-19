import { isDefaultEnabled } from '@/os/registry';
import type { AppCategory, AppDefinition } from '@/os/types';

export const CATEGORIES: { id: AppCategory; label: string; blurb: string }[] = [
  { id: 'social', label: 'Social', blurb: 'Notes, people, media and events from across Nostr' },
  { id: 'tools', label: 'Tools', blurb: 'Utilities for your files and power-user workflows' },
  { id: 'system', label: 'System', blurb: 'Relays, settings and the things that keep it running' },
];

export function categoryLabel(category: AppCategory): string {
  return CATEGORIES.find((entry) => entry.id === category)?.label ?? category;
}

export function availabilityLabel(app: AppDefinition): string {
  if (app.locked) return 'Always on';
  return isDefaultEnabled(app) ? 'Basic' : 'Optional';
}
