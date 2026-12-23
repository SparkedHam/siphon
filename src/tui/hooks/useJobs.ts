import { useEffect, useState } from 'react';
import type { DownloadManager } from '../../core/manager';
import type { Job } from '../../core/types';

/** The live queue. Re-renders whenever a job changes, is added or is removed. */
export function useJobs(manager: DownloadManager): Job[] {
  const [, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((t) => (t + 1) % 1_000_000);
    manager.on('update', bump);
    manager.on('removed', bump);
    manager.on('changed', bump);
    return () => {
      manager.off('update', bump);
      manager.off('removed', bump);
      manager.off('changed', bump);
    };
  }, [manager]);
  return manager.list();
}
