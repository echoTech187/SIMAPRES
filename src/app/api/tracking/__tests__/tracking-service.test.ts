import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getTrackingData } from '../tracking-service';
import { prisma } from '@/infrastructure/db/prisma.client';

describe('tracking-service getTrackingData evidences', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('memuat complaint_evidences dan menyertakan fotoSelesai/fotoTindakan/evidences pada payload tracking', async () => {
    const queryRawSpy = vi.spyOn(prisma, '$queryRaw');
    const queryRawUnsafeSpy = vi.spyOn(prisma, '$queryRawUnsafe');

    // 1. Main complaint + dispatches SQL join
    queryRawSpy.mockResolvedValueOnce([
      {
        id: BigInt(840009),
        nomor_tiket: 'TICKET-1861154531',
        status: 'SELESAI',
        tahap: 5,
        jenis_kejadian: 'Kemacetan Lalulintas',
        tkp_alamat_teks: 'Jl. Pahlawan Semarang',
        tkp_lat: -7.001,
        tkp_lng: 110.42,
        ringkasan_keterangan: 'Kemacetan terurai',
        pelapor_nama: 'Andi Wijaya',
        pelapor_hp: '081234567890',
        created_at: new Date('2026-12-06T15:00:00Z'),
        updated_at: new Date('2026-12-06T16:14:38Z'),
        resolution_location_key: 'TKP',
        resolution_document_key: 'SELESAI_KONDUSIF',
        operator_name: 'Operator 110',
        dispatch_id: BigInt(11),
        dispatch_status: 'COMPLETED',
        is_primary_unit: 1,
        dispatched_at: new Date('2026-12-06T15:05:00Z'),
        accepted_at: new Date('2026-12-06T15:06:00Z'),
        departed_at: new Date('2026-12-06T15:07:00Z'),
        arrived_at: new Date('2026-12-06T15:15:00Z'),
        completed_at: new Date('2026-12-06T16:14:38Z'),
        officer_table_id: BigInt(330001),
        officer_nrp: '12345678',
        officer_rank: 'BRIPDA',
        officer_jabatan: 'Unit Patroli',
        officer_avatar: null,
        assigned_patrol_vehicle: 'Patroli 110',
        officer_name: 'Bripda Santoso',
        officer_phone: '081299998888',
        unit_id: 270002,
        unit_name: 'Polsek Gajahmungkur',
        unit_type: 'POLSEK',
      },
    ] as any);

    // Promise.all order: rawEvidences ($queryRaw), rawChats ($queryRawUnsafe),
    // legacyChatLogs ($queryRaw), finishLogs ($queryRaw), citizenReviewRows ($queryRaw), transferLogs ($queryRaw)
    queryRawSpy
      .mockResolvedValueOnce([
        {
          id: BigInt(101),
          incident_phase: 'LAPORAN_AWAL',
          file_url: 'https://example.com/awal.jpg',
          caption: 'Foto pelapor',
          watermark_text: null,
          exif_lat: null,
          exif_lng: null,
          uploaded_at: new Date('2026-12-06T15:00:00Z'),
        },
        {
          id: BigInt(102),
          incident_phase: 'TIBA_TKP',
          file_url: 'https://example.com/tiba.jpg',
          caption: 'Petugas tiba di TKP',
          watermark_text: 'TKP',
          exif_lat: -7.001,
          exif_lng: 110.42,
          uploaded_at: new Date('2026-12-06T15:15:00Z'),
        },
        {
          id: BigInt(103),
          incident_phase: 'REPORT_SUBMITTED',
          file_url: 'https://example.com/selesai.jpg',
          caption: 'Situasi TKP telah aman dan kondusif.',
          watermark_text: 'Watermark SIMAPRES 110',
          exif_lat: -7.02129,
          exif_lng: 110.419573,
          uploaded_at: new Date('2026-12-06T16:14:38Z'),
        },
      ] as any)
      .mockResolvedValueOnce([] as any) // legacyChatLogs
      .mockResolvedValueOnce([{ notes: 'Situasi TKP telah aman dan kondusif.' }] as any) // finishLogs
      .mockResolvedValueOnce([] as any) // citizenReviewRows
      .mockResolvedValueOnce([] as any); // transferLogs

    queryRawUnsafeSpy.mockResolvedValueOnce([] as any); // rawChats

    const result = await getTrackingData(
      'TICKET-1861154531',
      'TICKET-1861154531',
      '#TICKET-1861154531'
    );

    expect(result).not.toBeNull();
    expect(result?.complaint?.fotoBuktiUrl).toBe('https://example.com/awal.jpg');
    expect(result?.complaint?.fotoTindakan).toBe('https://example.com/tiba.jpg');
    expect(result?.complaint?.fotoSelesai).toBe('https://example.com/selesai.jpg');
    expect(result?.complaint?.evidences).toHaveLength(3);
    expect(result?.complaint?.evidences[2]).toMatchObject({
      incident_phase: 'REPORT_SUBMITTED',
      file_url: 'https://example.com/selesai.jpg',
      caption: 'Situasi TKP telah aman dan kondusif.',
    });
  });
});
