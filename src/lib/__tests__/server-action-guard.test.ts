// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  isServerActionSkewError,
  handleServerActionSkew,
  formatClientActionError,
} from '../server-action-guard';

describe('server-action-guard (Deployment Version Skew Protection)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('mengenali error Next.js Server Action tidak ditemukan dan ChunkLoadError', () => {
    expect(
      isServerActionSkewError(
        new Error('Server Action "40b6a574cbf37961a47132bfe3a776b3ea3f9263d9" was not found on the server.')
      )
    ).toBe(true);
    expect(isServerActionSkewError(new Error('Failed to find Server Action "abc123"'))).toBe(true);
    expect(isServerActionSkewError({ name: 'ChunkLoadError', message: 'Loading chunk 912 failed.' })).toBe(true);
    expect(isServerActionSkewError(new Error('Network timeout'))).toBe(false);
  });

  it('menampilkan pesan user-friendly untuk skew error tanpa raw hash ID', () => {
    const msg = formatClientActionError(
      new Error('Server Action "40b6a574cbf37961a47132bfe3a776b3ea3f9263d9" was not found on the server.')
    );
    expect(msg).not.toContain('40b6a574');
    expect(msg).toContain('diperbarui');
  });

  it('melakukan auto-reload sekali lalu menahan loop reload selama 15 detik cooldown', () => {
    const reloadSpy = vi.fn();
    const skewErr = new Error('Server Action "40b6a574" was not found on the server.');

    expect(handleServerActionSkew(skewErr, reloadSpy)).toBe(true);
    vi.advanceTimersByTime(700);
    expect(reloadSpy).toHaveBeenCalledTimes(1);

    // Panggilan ulang dalam jendela 15 detik tidak boleh memicu reload lagi
    expect(handleServerActionSkew(skewErr, reloadSpy)).toBe(true);
    vi.advanceTimersByTime(700);
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });
});
