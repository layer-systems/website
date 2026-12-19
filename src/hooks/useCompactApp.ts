import { useContext } from 'react';
import { AppFrameContext } from '@/os/appAppearance';
import { useIsMobile } from './useIsMobile';

export function useCompactApp(minSplitWidth = 640) {
  const frame = useContext(AppFrameContext);
  const mobile = useIsMobile();
  return frame ? !frame.width || frame.width < minSplitWidth : mobile;
}
