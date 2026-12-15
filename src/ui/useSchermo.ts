import { useSyncExternalStore } from 'react';

function useMediaQuery(media: string): boolean {
  return useSyncExternalStore(
    (avvisa) => {
      const mq = window.matchMedia(media);
      mq.addEventListener('change', avvisa);
      return () => mq.removeEventListener('change', avvisa);
    },
    () => window.matchMedia(media).matches,
    () => false,
  );
}

/** Da 768px in su le liste diventano tabelle. */
export function useSchermoMedio(): boolean {
  return useMediaQuery('(min-width: 768px)');
}
