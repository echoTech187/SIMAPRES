import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '../route';
import * as queryActions from '@/app/actions/complaint/complaint-query.actions';

describe('POST /api/whatsapp/send-ticket', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('mengembalikan HTTP 400 jika nomorTiket atau pelaporHp tidak lengkap', async () => {
    const req = new NextRequest('http://localhost/api/whatsapp/send-ticket', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nomorTiket: 'TICKET-123' }),
    });

    const res = await POST(req);
    const data = await res.json();
    expect(res.status).toBe(400);
    expect(data.success).toBe(false);
  });

  it('mendelegasikan payload valid ke sendWhatsAppNotificationAction melalui REST endpoint stabil', async () => {
    const actionSpy = vi
      .spyOn(queryActions, 'sendWhatsAppNotificationAction')
      .mockResolvedValue({
        success: true,
        messageId: 'wa-rest-1',
        statusText: 'Pesan berhasil terkirim via Wablas Enterprise Gateway',
        recipientPhone: '6287875856918',
      });

    const req = new NextRequest('http://localhost/api/whatsapp/send-ticket', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nomorTiket: 'TICKET-1803553496',
        pelaporNama: 'Bpk Aji',
        pelaporHp: '087875856918',
        jenisKejadian: 'Kemacetan',
        tkpAlamatTeks: 'Jalan Kaliwiru II',
        complaintId: 901,
      }),
    });

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.messageId).toBe('wa-rest-1');
    expect(actionSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        nomorTiket: 'TICKET-1803553496',
        pelaporHp: '087875856918',
        complaintId: 901,
      })
    );
  });
});
