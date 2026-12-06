import { toast } from '@/components/ui/Toast';

const SKEW_RELOAD_STORAGE_KEY = 'simopmas_action_skew_reload_at';
const SKEW_RELOAD_COOLDOWN_MS = 15_000;

function extractErrorText(err: unknown): string {
  if (!err) return '';
  if (typeof err === 'string') return err;
  if (typeof err === 'object') {
    const record = err as Record<string, unknown>;
    const parts = [record.name, record.message, record.digest]
      .filter((v): v is string => typeof v === 'string' && v.length > 0);
    if (parts.length > 0) return parts.join(' | ');
  }
  return String(err);
}

/**
 * Mendeteksi error akibat Deployment Version Skew pada Next.js App Router
 * (Server Action ID lama tidak ditemukan di build server terbaru / chunk JS kadaluwarsa).
 */
export function isServerActionSkewError(err: unknown): boolean {
  const text = extractErrorText(err);
  if (!text) return false;

  return (
    /failed to find server action/i.test(text) ||
    /was not found on the server/i.test(text) ||
    /failed-to-find-server-action/i.test(text) ||
    /chunkloaderror/i.test(text) ||
    /loading chunk .* failed/i.test(text)
  );
}

/**
 * Menangani Deployment Version Skew secara aman:
 * memberi notifikasi ramah dan me-reload halaman otomatis (dengan cooldown anti-loop 15 detik).
 */
export function handleServerActionSkew(err: unknown, reloadFn?: () => void): boolean {
  if (!isServerActionSkewError(err)) return false;
  if (typeof window === 'undefined') return true;

  let shouldReload = true;
  try {
    const rawLast = window.sessionStorage.getItem(SKEW_RELOAD_STORAGE_KEY);
    const lastTs = rawLast ? Number(rawLast) : 0;
    const now = Date.now();
    if (Number.isFinite(lastTs) && lastTs > 0 && now - lastTs < SKEW_RELOAD_COOLDOWN_MS) {
      shouldReload = false;
    } else {
      window.sessionStorage.setItem(SKEW_RELOAD_STORAGE_KEY, String(now));
    }
  } catch {
    // Abaikan jika sessionStorage diblokir browser
  }

  toast.show(
    'warning',
    'Pembaruan Aplikasi Terdeteksi',
    shouldReload
      ? 'Versi terbaru aplikasi telah aktif di server. Memuat ulang halaman secara otomatis...'
      : 'Versi terbaru aplikasi aktif di server. Silakan tekan Ctrl+Shift+R (Hard Refresh).',
    5000
  );

  if (shouldReload) {
    const doReload = reloadFn || (() => window.location.reload());
    window.setTimeout(doReload, 600);
  }

  return true;
}

export function formatClientActionError(err: unknown, fallback = 'Kendala koneksi'): string {
  if (isServerActionSkewError(err)) {
    return 'Aplikasi baru saja diperbarui di server. Halaman akan dimuat ulang agar sinkron.';
  }
  if (err && typeof err === 'object' && typeof (err as any).message === 'string' && (err as any).message.trim()) {
    return (err as any).message;
  }
  return fallback;
}
