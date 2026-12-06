'use client';

import { useEffect } from 'react';
import { handleServerActionSkew } from '@/lib/server-action-guard';

/**
 * Listener global untuk menangkap error Deployment Version Skew (Next.js Server Action hash berubah
 * setelah deploy baru di Vercel) lalu menyinkronkan halaman otomatis tanpa loop.
 */
export default function ServerActionSkewGuard() {
  useEffect(() => {
    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      if (handleServerActionSkew(event.reason)) {
        event.preventDefault();
      }
    };

    const onWindowError = (event: ErrorEvent) => {
      handleServerActionSkew(event.error || event.message);
    };

    window.addEventListener('unhandledrejection', onUnhandledRejection);
    window.addEventListener('error', onWindowError);

    return () => {
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
      window.removeEventListener('error', onWindowError);
    };
  }, []);

  return null;
}
