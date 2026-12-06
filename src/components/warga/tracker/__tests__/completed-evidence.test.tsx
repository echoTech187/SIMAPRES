// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import CompletedIndependentView from '../CompletedIndependentView';

vi.mock('next/dynamic', () => ({
  default: () => function MockDynamicMap() {
    return <div data-testid="mock-map" />;
  },
}));

describe('CompletedIndependentView Bukti Penanganan Lapangan', () => {
  const baseProps = {
    nomorTiket: 'TICKET-1861154531',
    fiveRatings: {
      kecepatan: 0,
      keramahan: 0,
      kejelasan: 0,
      solusi: 0,
      keseluruhan: 0,
    },
    reviewText: '',
    submitting: false,
    done: false,
    onRatingChange: vi.fn(),
    onReviewChange: vi.fn(),
    onSubmit: vi.fn(),
    onBack: vi.fn(),
    onCopyTicket: vi.fn(),
    copiedTicket: false,
    chatMessages: [],
    onOpenChat: vi.fn(),
    mapComplaint: null,
    onSwitchToOperatorReview: vi.fn(),
    officer: {
      fullName: 'Bripda Santoso',
      rank: 'BRIPDA',
      jabatan: 'Unit Patroli',
      nrp: '12345678',
    },
  };

  it('menampilkan foto bukti penanganan untuk fase REPORT_SUBMITTED/SELESAI dan membuka modal zoom saat diklik', () => {
    render(
      <CompletedIndependentView
        {...baseProps}
        complaint={{
          nomorTiket: 'TICKET-1861154531',
          status: 'SELESAI',
          jenisKejadian: 'Kemacetan Lalulintas',
          alamatTkp: 'Jl. Pahlawan Semarang',
          catatanSelesai: 'Situasi TKP telah aman dan kondusif.',
          selesaiAt: '2026-12-06T16:14:38.000Z',
          evidences: [
            {
              id: '101',
              incident_phase: 'LAPORAN_AWAL',
              file_url: 'https://example.com/pelapor.jpg',
              caption: 'Foto laporan warga',
            },
            {
              id: '103',
              incident_phase: 'REPORT_SUBMITTED',
              file_url: 'https://example.com/penanganan-selesai.jpg',
              caption: 'Arus lalu lintas kembali lancar.',
              uploaded_at: '2026-12-06T16:14:38.000Z',
            },
          ],
        }}
      />
    );

    expect(screen.getByText(/Bukti Penanganan Lapangan/i)).toBeDefined();
    expect(screen.getByText(/Arus lalu lintas kembali lancar\./i)).toBeDefined();
    expect(screen.getByText('TERVERIFIKASI')).toBeDefined();

    const imgs = screen.getAllByRole('img');
    expect(imgs.some((img) => img.getAttribute('src') === 'https://example.com/penanganan-selesai.jpg')).toBe(true);
    expect(imgs.some((img) => img.getAttribute('src') === 'https://example.com/pelapor.jpg')).toBe(false);

    const previewImg = imgs.find(
      (img) => img.getAttribute('src') === 'https://example.com/penanganan-selesai.jpg'
    )!;
    fireEvent.click(previewImg);

    const closeBtn = screen.getByRole('button', { name: /Tutup/i });
    expect(closeBtn).toBeDefined();
    fireEvent.click(closeBtn);
    expect(screen.queryByRole('button', { name: /Tutup/i })).toBeNull();
  });

  it('tetap menampilkan fallback fotoSelesai jika array evidences kosong', () => {
    render(
      <CompletedIndependentView
        {...baseProps}
        complaint={{
          nomorTiket: 'TICKET-1861154531',
          status: 'SELESAI',
          jenisKejadian: 'Kemacetan Lalulintas',
          alamatTkp: 'Jl. Pahlawan Semarang',
          catatanSelesai: 'TKP kondusif.',
          fotoSelesai: 'https://example.com/fallback-selesai.jpg',
          evidences: [],
        }}
      />
    );

    expect(screen.getByText(/Bukti Penanganan Lapangan \(1\)/i)).toBeDefined();
    const imgs = screen.getAllByRole('img');
    expect(imgs.some((img) => img.getAttribute('src') === 'https://example.com/fallback-selesai.jpg')).toBe(true);
  });
});
