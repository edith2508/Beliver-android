import { useEffect, useState } from 'react';
import { Network } from '@capacitor/network';
import { isNativeAndroid } from '../lib/androidBridge';

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    let disposed = false;
    let removeNativeListener: (() => void) | null = null;

    if (isNativeAndroid()) {
      void Network.getStatus()
        .then((status) => {
          if (!disposed) setIsOnline(Boolean(status.connected));
        })
        .catch(() => {});

      void Network.addListener('networkStatusChange', (status) => {
        if (!disposed) setIsOnline(Boolean(status.connected));
      })
        .then((handle) => {
          if (disposed) {
            void handle.remove();
          } else {
            removeNativeListener = () => {
              void handle.remove();
            };
          }
        })
        .catch(() => {});
    }

    return () => {
      disposed = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      removeNativeListener?.();
    };
  }, []);

  return isOnline;
}
