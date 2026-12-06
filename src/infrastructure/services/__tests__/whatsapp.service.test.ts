import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { WhatsAppService } from '../whatsapp.service';

describe('WhatsAppService (Production Default: Wablas)', () => {
  const originalEnv = process.env;
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
    delete process.env.WA_PROVIDER;
    delete process.env.WA_GATEWAY_URL;
    delete process.env.FLOWKIRIM_API_TOKEN;
    delete process.env.WHATSAPP_API_TOKEN;
    delete process.env.FLOWKIRIM_DEVICE_ID;
    delete process.env.FLOWKIRIM_SESSION_ID;
    delete process.env.WABLAS_API_DOMAIN;
    delete process.env.WABLAS_API_TOKEN;
    delete process.env.WABLAS_TOKEN;
    delete process.env.WABLAS_SECRET_KEY;
    delete process.env.WABLAS_SECRET;
  });

  afterEach(() => {
    process.env = originalEnv;
    global.fetch = originalFetch;
  });

  it('uses Wablas by default in production and ignores localhost WA_GATEWAY_URL', async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    process.env.WA_GATEWAY_URL = 'http://localhost:5001';
    process.env.WABLAS_API_DOMAIN = 'https://smg.wablas.com';
    process.env.WABLAS_API_TOKEN = 'token123.secret456';

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: true, data: { id: 'msg-wablas-1' } }),
    });
    global.fetch = fetchMock as any;

    const result = await WhatsAppService.sendTicketNotification({
      nomorTiket: 'TICKET-1887780331',
      pelaporNama: 'Bpk Santoso',
      pelaporHp: '087875856918',
      jenisKejadian: 'Laka Lantas',
      tkpAlamatTeks: 'Semarang',
    });

    expect(result.success).toBe(true);
    expect(result.messageId).toBe('msg-wablas-1');
    expect(result.statusText).toContain('Wablas');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://smg.wablas.com/api/send-message',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'token123.secret456',
        }),
      })
    );
  });

  it('returns the actual Wablas error in production instead of falling through to missing FlowKirim device error', async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    process.env.WABLAS_API_TOKEN = 'token123.secret456';
    process.env.FLOWKIRIM_API_TOKEN = 'flowkirim-leftover-token';

    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      json: async () => ({ status: false, message: 'Device disconnected or invalid token' }),
    });
    global.fetch = fetchMock as any;

    const result = await WhatsAppService.sendTicketNotification({
      nomorTiket: 'TICKET-1887780331',
      pelaporHp: '087875856918',
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain('Wablas');
    expect(result.error).toContain('Device disconnected or invalid token');
    expect(result.error).not.toContain('FlowKirim');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns a clear Wablas configuration error in production when WABLAS_API_TOKEN is missing and FlowKirim has no device', async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    process.env.FLOWKIRIM_API_TOKEN = 'flowkirim-leftover-token';

    const fetchMock = vi.fn();
    global.fetch = fetchMock as any;

    const result = await WhatsAppService.sendTicketNotification({
      nomorTiket: 'TICKET-1887780331',
      pelaporHp: '087875856918',
    });

    expect(result.success).toBe(false);
    expect(result.statusText).toBe('Wablas Belum Dikonfigurasi');
    expect(result.error).toContain('WABLAS_API_TOKEN');
    expect(result.error).not.toContain('FLOWKIRIM_DEVICE_ID');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('defaults Wablas domain to https://smg.wablas.com when WABLAS_API_DOMAIN is omitted', async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    process.env.WABLAS_API_TOKEN = 'tok123';
    process.env.WABLAS_SECRET_KEY = 'sec456';

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: true, id: 'wb-99' }),
    });
    global.fetch = fetchMock as any;

    const result = await WhatsAppService.sendTicketNotification({
      nomorTiket: 'TICKET-1',
      pelaporHp: '081234567890',
    });

    expect(result.success).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://smg.wablas.com/api/send-message',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'tok123.sec456',
        }),
      })
    );
  });

  it('does not silently fall back to FlowKirim when Wablas fails even if FlowKirim is configured, and defaults to Wablas in development too', async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'development';
    process.env.WA_GATEWAY_URL = 'http://localhost:5001';
    process.env.WABLAS_API_TOKEN = 'token123.secret456';
    process.env.FLOWKIRIM_API_TOKEN = 'flowkirim-token';
    process.env.FLOWKIRIM_DEVICE_ID = 'flowkirim-device';

    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      statusText: 'Internal Server Error',
      json: async () => ({ status: false, message: 'token invalid' }),
    });
    global.fetch = fetchMock as any;

    const result = await WhatsAppService.sendTicketNotification({
      nomorTiket: 'TICKET-1840226794',
      pelaporHp: '087875856918',
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain('Wablas');
    expect(result.error).toContain('token invalid');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('https://smg.wablas.com/api/send-message', expect.anything());
  });

  it('always uses Polres Pekalongan header for both intra-region and cross-jurisdiction WhatsApp messages and strips legacy Jakarta env', () => {
    process.env.NEXT_PUBLIC_POLRES_NAME = 'Polres Metro Jakarta Selatan';

    const fallbackMsg = WhatsAppService.buildTicketMessage({
      nomorTiket: 'TICKET-1828088287',
      pelaporNama: 'Bpk Ade',
      pelaporHp: '087875856918',
    });
    expect(fallbackMsg).toContain('*POLRES PEKALONGAN*');
    expect(fallbackMsg).not.toContain('JAKARTA');

    const stationMsg = WhatsAppService.buildTicketMessage({
      nomorTiket: 'TICKET-1840226794',
      pelaporNama: 'Bpk Ismail',
      pelaporHp: '087875856918',
      stationName: 'Polsek Gajahmungkur',
    });
    expect(stationMsg).toContain('*POLRES PEKALONGAN*');
    expect(stationMsg).not.toContain('GAJAHMUNGKUR');
    expect(stationMsg).not.toContain('JAKARTA');
  });
});
