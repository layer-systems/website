import { useCallback, useEffect, useMemo, useRef, useLayoutEffect, useState } from 'react';
import {
  iconLayoutStorageKey,
  loadIconLayout,
  migrateIconLayout,
  refreshIconLayout,
  reconcileDesktopLayout,
  reconcileMobileLayout,
  saveIconLayout,
  type DesktopSlot,
  type GridGeometry,
  type IconLayout,
} from './iconLayout';
import { reconcileFolders, topLevelItems, type AppFolder } from '@/lib/appFolders';

export function useIconLayout(ids: string[], geometry: GridGeometry, preserveDesktop = false) {
  const idsKey = ids.join('|');
  const [layout, setLayout] = useState<IconLayout>(loadIconLayout);
  const appIds = useMemo(() => (idsKey ? idsKey.split('|') : []), [idsKey]);
  const folders = useMemo(() => reconcileFolders(layout.folders, appIds), [layout.folders, appIds]);
  const stableIds = useMemo(() => topLevelItems(folders, appIds), [folders, appIds]);
  const stableGeometry = useMemo(
    () => ({ columns: geometry.columns, rows: geometry.rows }),
    [geometry.columns, geometry.rows],
  );
  const normalized = useMemo<IconLayout>(() => ({
    folders,
    desktop: reconcileDesktopLayout(layout.desktop, stableIds, stableGeometry),
    mobile: reconcileMobileLayout(layout.mobile, stableIds),
  }), [folders, layout, stableGeometry, stableIds]);

  const dirty = useRef(false);
  // Commit both arrangements and folder membership in one write before a
  // launch or rotation can unmount the launcher. Keep the inactive grid raw.
  useLayoutEffect(() => {
    if (!dirty.current) return;
    dirty.current = false;
    saveIconLayout(layout);
  }, [layout]);

  useEffect(() => {
    migrateIconLayout();
    const reload = () => setLayout(loadIconLayout());
    const onStorage = (event: StorageEvent) => {
      if (event.key === iconLayoutStorageKey || event.key === null) setLayout(refreshIconLayout());
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('icon-layout-reset', reload);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('icon-layout-reset', reload);
    };
  }, []);

  const setFolders = useCallback((folders: AppFolder[]) => {
    dirty.current = true;
    setLayout((current) => ({ ...current, folders }));
  }, []);

  const setDesktop = useCallback((updater: (slots: DesktopSlot[]) => DesktopSlot[]) => {
    dirty.current = true;
    setLayout((current) => ({
      ...current,
      desktop: updater(reconcileDesktopLayout(current.desktop, stableIds, preserveDesktop ? {
        ...stableGeometry,
        // A phone can group icons without clamping a wide desktop arrangement.
        columns: Math.max(stableGeometry.columns, ...current.desktop.map((slot) => slot.col + 1)),
        rows: Math.max(stableGeometry.rows, ...current.desktop.map((slot) => slot.row + 1)),
      } : stableGeometry)),
    }));
  }, [preserveDesktop, stableGeometry, stableIds]);
  const setMobile = useCallback((updater: (order: string[]) => string[]) => {
    dirty.current = true;
    setLayout((current) => ({ ...current, mobile: updater(reconcileMobileLayout(current.mobile, stableIds)) }));
  }, [stableIds]);
  const reset = useCallback((profile: 'desktop' | 'mobile' | 'both') => {
    const current = loadIconLayout();
    const next = {
      ...current,
      desktop: profile === 'mobile' ? current.desktop : [],
      mobile: profile === 'desktop' ? current.mobile : [],
    };
    saveIconLayout(next);
    window.dispatchEvent(new Event('icon-layout-reset'));
  }, []);

  return { layout: normalized, items: stableIds, setDesktop, setMobile, setFolders, reset };
}
