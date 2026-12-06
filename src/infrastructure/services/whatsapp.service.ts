import { generateTrackingToken } from '@/lib/tracking-token';

export interface WhatsAppNotificationPayload {
  nomorTiket: string;
  pelaporNama?: string;
  pelaporHp: string;
  jenisKejadian?: string;
  tkpAlamatTeks?: string;
  customMessage?: string;
  stationName?: string;
  appUrl?: string;
}

export interface OfficerAlertPayload {
  nomorTiket: string;
  officerNama: string;
  officerHp: string;
  jenisKejadian: string;
  urgensi: string; // 'DARURAT' | 'SEDANG' | 'NORMAL'
  tkpAlamatTeks: string;
  tkpLat: number;
  tkpLng: number;
  pelaporNama?: string;
  pelaporHp?: string;
  ringkasan?: string;
  deadlineMinutes?: number;
  stationName?: string;
  appUrl?: string;
}

export interface PolsekNoticePayload {
  nomorTiket: string;
  polsekName: string;
  polsekHp: string;
  jenisKejadian: string;
  urgensi: string;
  tkpAlamatTeks: string;
  tkpLat: number;
  tkpLng: number;
  pelaporNama?: string;
  pelaporHp?: string;
  ringkasan?: string;
  deadlineMinutes?: number;
  stationName?: string;
  appUrl?: string;
}

export interface OperatorConsultationPayload {
  nomorTiket: string;
  pelaporNama?: string;
  pelaporHp: string;
  jenisKejadian?: string;
  operatorNotes?: string;
  operatorName?: string;
  stationName?: string;
  appUrl?: string;
}

export interface WhatsAppSendResult {
  success: boolean;
  messageId?: string;
  statusText: string;
  error?: string;
  recipientPhone?: string;
}

/**
 * Normalisasi format nomor handphone Indonesia ke format internasional tanpa tanda '+' (contoh: 628123456789)
 */
export function formatIndonesianPhoneNumber(phone: string): string {
  let clean = phone.replace(/\D/g, ''); // Hapus semua karakter non-angka
  if (clean.startsWith('0')) {
    clean = '62' + clean.slice(1);
  } else if (clean.startsWith('8')) {
    clean = '62' + clean;
  }
  return clean;
}

/**
 * Service Notifikasi WhatsApp Resmi SIMAPRES 110
 * Default Production: Wablas Enterprise API Gateway
 * Fallback / Dev: Gateway Mandiri Baileys & FlowKirim REST API
 */
export class WhatsAppService {
  private static sanitizePolresName(rawName?: string | null): string {
    const trimmed = (rawName || '').trim();
    if (!trimmed || /jakarta|metro\s*jaya|tangerang/i.test(trimmed)) {
      return 'Polres Pekalongan';
    }
    return trimmed;
  }

  private static getApiConfig(): {
    apiBase: string;
    apiToken: string;
    deviceId: string;
    sessionId: string;
    wablasDomain: string;
    wablasToken: string;
    wablasSecret: string;
    polresName: string;
    appUrl: string;
    isProduction: boolean;
    provider: string;
  } {
    const apiBase = (process.env.FLOWKIRIM_API_BASE || 'https://scan.flowkirim.com').replace(/\/+$/, '');
    const apiToken = process.env.FLOWKIRIM_API_TOKEN || process.env.WHATSAPP_API_TOKEN || '';
    const deviceId = process.env.FLOWKIRIM_DEVICE_ID || '';
    const sessionId = process.env.FLOWKIRIM_SESSION_ID || '';
    const wablasDomain = (process.env.WABLAS_API_DOMAIN || 'https://smg.wablas.com').replace(/\/+$/, '');
    const wablasToken = process.env.WABLAS_API_TOKEN || process.env.WABLAS_TOKEN || '';
    const wablasSecret = process.env.WABLAS_SECRET_KEY || process.env.WABLAS_SECRET || '';
    const polresName = this.sanitizePolresName(process.env.NEXT_PUBLIC_POLRES_NAME);
    const appUrl =
      process.env.NEXT_PUBLIC_APP_URL ||
      process.env.APP_URL ||
      (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000');
    const isProduction = process.env.NODE_ENV === 'production';
    const provider = (process.env.WA_PROVIDER || '').trim().toLowerCase();

    return {
      apiBase,
      apiToken,
      deviceId,
      sessionId,
      wablasDomain,
      wablasToken,
      wablasSecret,
      polresName,
      appUrl,
      isProduction,
      provider,
    };
  }

  private static resolveLocalGatewayUrl(isProduction: boolean, provider: string): string {
    if (provider === 'wablas' || provider === 'flowkirim') {
      return '';
    }

    const rawGatewayUrl = (process.env.WA_GATEWAY_URL || '').trim();
    const disabledKeywords = new Set(['wablas', 'flowkirim', 'off', 'disabled']);
    if (disabledKeywords.has(rawGatewayUrl.toLowerCase())) {
      return '';
    }

    // Di production, Wablas adalah default utama; abaikan gateway localhost/127.0.0.1 yang hanya untuk mesin lokal.
    if (isProduction) {
      if (provider !== 'baileys' || !rawGatewayUrl) {
        return '';
      }
      const isLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(rawGatewayUrl);
      return isLocalhost ? '' : rawGatewayUrl.replace(/\/+$/, '');
    }

    return (rawGatewayUrl || 'http://localhost:5001').replace(/\/+$/, '');
  }

  private static async sendViaLocalGateway(
    localGatewayUrl: string,
    cleanPhone: string,
    messageText: string
  ): Promise<WhatsAppSendResult | null> {
    try {
      const localRes = await fetch(`${localGatewayUrl}/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: cleanPhone,
          message: messageText,
        }),
        signal: AbortSignal.timeout(3500),
      });

      if (localRes.ok) {
        const localData = await localRes.json().catch(() => null);
        if (localData?.success) {
          console.log('[WhatsAppService] Pesan terkirim via Gateway Mandiri Baileys ke %s', cleanPhone);
          return {
            success: true,
            messageId: localData.messageId,
            statusText: 'Pesan berhasil terkirim via Gateway Mandiri Mako (Bebas Watermark)',
            recipientPhone: cleanPhone,
          };
        }
      }
    } catch (err: any) {
      console.warn(
        '[WhatsAppService] Gateway Mandiri Mako offline/tidak merespons (%s). Beralih ke Wablas Enterprise Gateway...',
        err.message || 'Timeout'
      );
    }

    return null;
  }

  private static async sendViaWablas(
    cleanPhone: string,
    messageText: string,
    wablasDomain: string,
    wablasToken: string,
    wablasSecret: string
  ): Promise<WhatsAppSendResult> {
    try {
      const authHeader =
        wablasSecret && !wablasToken.includes('.') ? `${wablasToken}.${wablasSecret}` : wablasToken;
      const wablasRes = await fetch(`${wablasDomain}/api/send-message`, {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          phone: cleanPhone,
          message: messageText,
          isGroup: false,
        }),
        signal: AbortSignal.timeout(8000),
      });

      const wablasData = await wablasRes.json().catch(() => null);
      if (
        wablasRes.ok &&
        (wablasData?.status === true || wablasData?.status === 'success' || wablasData?.status === 200)
      ) {
        console.log('[WhatsAppService] Pesan terkirim via Wablas ke %s', cleanPhone);
        return {
          success: true,
          messageId: String(wablasData?.data?.id || wablasData?.data?.message_id || wablasData?.id || Date.now()),
          statusText: 'Pesan berhasil terkirim via Wablas Enterprise Gateway',
          recipientPhone: cleanPhone,
        };
      }

      const errorDetail = wablasData?.message || wablasData?.error || wablasRes.statusText || 'Respon tidak valid';
      console.warn('[WhatsAppService] Wablas gagal kirim (%s)', errorDetail);
      return {
        success: false,
        statusText: `Gagal Wablas (${wablasRes.status})`,
        error: `Error Wablas API [HTTP ${wablasRes.status}]: ${errorDetail}`,
        recipientPhone: cleanPhone,
      };
    } catch (wablasErr: any) {
      console.warn('[WhatsAppService] Koneksi Wablas gagal (%s)', wablasErr.message);
      return {
        success: false,
        statusText: 'Koneksi ke Wablas Gagal',
        error: wablasErr.message || 'Gagal menghubungi server Wablas.',
        recipientPhone: cleanPhone,
      };
    }
  }

  private static async sendViaFlowKirim(
    cleanPhone: string,
    messageText: string,
    config: { apiBase: string; apiToken: string; deviceId: string; sessionId: string }
  ): Promise<WhatsAppSendResult> {
    const { apiBase, apiToken, deviceId, sessionId } = config;

    if (!apiToken) {
      console.warn(
        '[WhatsAppService] FLOWKIRIM_API_TOKEN belum diset di .env. Notifikasi ke %s disimulasikan (berhasil lokal).',
        cleanPhone
      );
      return {
        success: true,
        statusText: 'Simulasi Terkirim (Token Belum Dikonfigurasi)',
        recipientPhone: cleanPhone,
      };
    }

    let activeSessionId = sessionId;
    if (!activeSessionId && deviceId) {
      try {
        const sessionRes = await fetch(`${apiBase}/api/whatsapp/sessions/${encodeURIComponent(deviceId)}`, {
          headers: {
            Authorization: `Bearer ${apiToken}`,
            Accept: 'application/json',
          },
        });
        const sessionData = await sessionRes.json().catch(() => null);
        if (sessionRes.ok && sessionData?.data?.session_id) {
          activeSessionId = sessionData.data.session_id;
        } else if (sessionRes.status === 404) {
          return {
            success: false,
            statusText: 'Perangkat Belum Tersambung',
            error: `Device "${deviceId}" belum terhubung / online. Sambungkan QR di https://panel.flowkirim.com/list-device`,
            recipientPhone: cleanPhone,
          };
        }
      } catch (e: any) {
        console.warn('[WhatsAppService] Gagal mendapatkan session dari deviceId:', e.message);
      }
    }

    if (!activeSessionId) {
      return {
        success: false,
        statusText: 'Device ID Belum Ditentukan',
        error:
          'Device ID FlowKirim belum dikonfigurasi. Masukkan FLOWKIRIM_DEVICE_ID dari https://panel.flowkirim.com/list-device ke file .env Anda.',
        recipientPhone: cleanPhone,
      };
    }

    const toJid = cleanPhone.includes('@') ? cleanPhone : `${cleanPhone}@s.whatsapp.net`;

    try {
      const response = await fetch(`${apiBase}/api/whatsapp/messages/text`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          session_id: activeSessionId,
          to: toJid,
          message: messageText,
        }),
      });

      const responseData = await response.json().catch(() => null);

      if (!response.ok || responseData?.success === false) {
        const errorDetail = responseData?.message || responseData?.error || response.statusText;
        console.error('[WhatsAppService] Gagal mengirim pesan ke %s:', cleanPhone, errorDetail);
        return {
          success: false,
          statusText: `Gagal (${response.status})`,
          error: `Error FlowKirim API [HTTP ${response.status}]: ${errorDetail}`,
          recipientPhone: cleanPhone,
        };
      }

      return {
        success: true,
        messageId: responseData?.data?.message_id || responseData?.data?.id || undefined,
        statusText: 'Pesan berhasil terkirim via FlowKirim (Cloud Fallback)',
        recipientPhone: cleanPhone,
      };
    } catch (err: any) {
      console.error('[WhatsAppService] Exception saat menghubungi API gateway:', err);
      return {
        success: false,
        statusText: 'Koneksi ke Gateway Gagal',
        error: err.message || 'Gagal menghubungi server FlowKirim.',
        recipientPhone: cleanPhone,
      };
    }
  }

  /**
   * Mengirim pesan teks umum:
   * - Production default: Wablas Enterprise Gateway
   * - Development: Gateway Mandiri Baileys (jika aktif) -> Wablas -> FlowKirim fallback
   */
  private static async sendRawMessage(recipientPhone: string, messageText: string): Promise<WhatsAppSendResult> {
    const config = this.getApiConfig();
    const {
      apiBase,
      apiToken,
      deviceId,
      sessionId,
      wablasDomain,
      wablasToken,
      wablasSecret,
      isProduction,
      provider,
    } = config;
    const cleanPhone = formatIndonesianPhoneNumber(recipientPhone);

    if (!cleanPhone || cleanPhone.length < 8) {
      return {
        success: false,
        statusText: 'Nomor telepon tidak valid',
        error: `Nomor telepon "${recipientPhone}" tidak valid.`,
        recipientPhone: cleanPhone,
      };
    }

    const isFlowKirimFullyConfigured = Boolean(apiToken && (deviceId || sessionId));

    // OPSI 1 (Lokal / Dev atau jika WA_PROVIDER=baileys dengan URL publik): Gateway Mandiri Baileys
    const localGatewayUrl = this.resolveLocalGatewayUrl(isProduction, provider);
    if (localGatewayUrl) {
      const localResult = await this.sendViaLocalGateway(localGatewayUrl, cleanPhone, messageText);
      if (localResult) return localResult;
    }

    // Jika eksplisit memilih FlowKirim via WA_PROVIDER=flowkirim
    if (provider === 'flowkirim') {
      return this.sendViaFlowKirim(cleanPhone, messageText, { apiBase, apiToken, deviceId, sessionId });
    }

    // OPSI UTAMA (Default Production): WABLAS WhatsApp API Gateway
    if (wablasToken) {
      const wablasResult = await this.sendViaWablas(
        cleanPhone,
        messageText,
        wablasDomain,
        wablasToken,
        wablasSecret
      );
      if (wablasResult.success) {
        return wablasResult;
      }

      // Hanya fallback ke FlowKirim jika FlowKirim benar-benar terkonfigurasi lengkap;
      // jika tidak, kembalikan pesan error asli Wablas agar tidak tertutup error FlowKirim.
      if (isFlowKirimFullyConfigured) {
        return this.sendViaFlowKirim(cleanPhone, messageText, { apiBase, apiToken, deviceId, sessionId });
      }
      return wablasResult;
    }

    // Di production tanpa WABLAS_API_TOKEN, jangan jatuh ke error FlowKirim kecuali FlowKirim terkonfigurasi penuh
    if (isProduction) {
      if (isFlowKirimFullyConfigured) {
        return this.sendViaFlowKirim(cleanPhone, messageText, { apiBase, apiToken, deviceId, sessionId });
      }
      return {
        success: false,
        statusText: 'Wablas Belum Dikonfigurasi',
        error:
          'Gateway WhatsApp Wablas belum dikonfigurasi untuk production. Pastikan WABLAS_API_DOMAIN dan WABLAS_API_TOKEN telah diisi pada environment variable server.',
        recipientPhone: cleanPhone,
      };
    }

    // Non-production fallback: FlowKirim atau simulasi lokal jika belum ada token
    return this.sendViaFlowKirim(cleanPhone, messageText, { apiBase, apiToken, deviceId, sessionId });
  }

  /**
   * Menyusun pesan WhatsApp konfirmasi registrasi tiket ke Pelapor (Warga)
   */
  public static buildTicketMessage(payload: WhatsAppNotificationPayload): string {
    const { polresName, appUrl: defaultAppUrl } = this.getApiConfig();
    const headerStationName = this.sanitizePolresName(payload.stationName || polresName);
    const appUrl = (payload.appUrl || defaultAppUrl || 'http://localhost:3000').replace(/\/+$/, '');
    const cleanTiket = (payload.nomorTiket || '').replace(/^#+/, '').trim();
    const trackingToken = generateTrackingToken(cleanTiket);
    const trackingUrl = `${appUrl}/tracking?tiket=${encodeURIComponent(cleanTiket)}&token=${encodeURIComponent(trackingToken)}`;

    const nama = payload.pelaporNama && payload.pelaporNama !== '-' ? payload.pelaporNama : 'Bapak/Ibu Warga';
    const kategori = payload.jenisKejadian || 'Layanan Pengaduan Kepolisian';
    const alamat = payload.tkpAlamatTeks || '-';

    return (
      `*SENTRA PELAYANAN KEPOLISIAN TERPADU (SPKT) 110*\n` +
      `*${headerStationName.toUpperCase()}*\n\n` +
      `Halo *${nama}*,\n\n` +
      `Laporan pengaduan Anda telah kami terima secara resmi di Layanan Polisi 110 dengan data:\n` +
      `📋 *Nomor Tiket:* ${cleanTiket}\n` +
      `🚨 *Kategori Kejadian:* ${kategori}\n` +
      `📍 *Lokasi TKP:* ${alamat}\n\n` +
      `Laporan Anda telah disiarkan ke seluruh armada patroli dan personel piket terdekat untuk penanganan cepat di lapangan.\n\n` +
      `Anda dapat memantau pergerakan personel serta radar taktis penanganan secara langsung melalui tautan resmi berikut:\n` +
      `🔗 ${trackingUrl}\n\n` +
      `_Harap simpan pesan ini sebagai bukti registrasi laporan pengaduan resmi Anda di Layanan Polisi 110._\n` +
      `_Terima kasih atas kerja sama Anda dalam menjaga kamtibmas._`
    );
  }

  /**
   * Mengirim notifikasi WhatsApp ke pelapor
   */
  public static async sendTicketNotification(payload: WhatsAppNotificationPayload): Promise<WhatsAppSendResult> {
    const messageText = payload.customMessage || this.buildTicketMessage(payload);
    return this.sendRawMessage(payload.pelaporHp, messageText);
  }

  /**
   * Menyusun pesan WhatsApp konfirmasi penyelesaian layanan konsultasi di Meja Operator CAD 110
   */
  public static buildOperatorConsultationMessage(payload: OperatorConsultationPayload): string {
    const { polresName, appUrl: defaultAppUrl } = this.getApiConfig();
    const headerStationName = this.sanitizePolresName(payload.stationName || polresName);
    const appUrl = (payload.appUrl || defaultAppUrl || 'http://localhost:3000').replace(/\/+$/, '');
    const cleanTiket = (payload.nomorTiket || '').replace(/^#+/, '').trim();
    const trackingToken = generateTrackingToken(cleanTiket);
    const trackingUrl = `${appUrl}/tracking?tiket=${encodeURIComponent(cleanTiket)}&token=${encodeURIComponent(trackingToken)}&view=operator`;

    const nama = payload.pelaporNama && payload.pelaporNama !== '-' ? payload.pelaporNama : 'Bapak/Ibu Warga';
    const kategori = payload.jenisKejadian || 'Layanan Informasi & Konsultasi 110';
    const operator = payload.operatorName || 'Petugas Operator SPKT 110';
    const notes = payload.operatorNotes || 'Konsultasi telah dilayani dan dijelaskan sesuai SOP kepolisian.';

    return (
      `*SENTRA PELAYANAN KEPOLISIAN TERPADU (SPKT) 110*\n` +
      `*${headerStationName.toUpperCase()}*\n\n` +
      `Halo *${nama}*,\n\n` +
      `Terima kasih telah menghubungi Call Center Layanan Polisi 110.\n` +
      `Konsultasi / permohonan informasi Anda telah tuntas dilayani langsung di Meja Operator:\n\n` +
      `📋 *Nomor Tiket Layanan:* ${cleanTiket}\n` +
      `💡 *Jenis Layanan:* ${kategori}\n` +
      `👨‍✈️ *Operator Bertugas:* ${operator}\n` +
      `📝 *Catatan Petunjuk / SOP Diberikan:*\n` +
      `_${notes}_\n\n` +
      `Layanan ini berstatus *SELESAI (Tuntas di Meja Operator)* tanpa memerlukan pergerakan armada patroli ke lokasi Anda.\n\n` +
      `⭐ *SURVEI KEPUASAN MASYARAKAT (IKM 110)*\n` +
      `Mohon kesediaan Bapak/Ibu memberikan penilaian rating & ulasan singkat atas keramahan, kecepatan, dan kejelasan informasi Operator kami melalui tautan resmi:\n` +
      `🔗 ${trackingUrl}\n\n` +
      `_Penilaian Anda sangat berharga untuk terus meningkatkan mutu pelayanan Polri Presisi 110._\n` +
      `_Salam Presisi._`
    );
  }

  /**
   * Mengirim notifikasi penyelesaian konsultasi di Meja Operator
   */
  public static async sendOperatorConsultationNotification(payload: OperatorConsultationPayload): Promise<WhatsAppSendResult> {
    const messageText = this.buildOperatorConsultationMessage(payload);
    return this.sendRawMessage(payload.pelaporHp, messageText);
  }

  /**
   * Menyusun pesan WhatsApp taktis darurat ke Personel Lapangan (2.B Kebutuhan 2)
   */
  public static buildOfficerAlertMessage(payload: OfficerAlertPayload): string {
    const { polresName, appUrl: defaultAppUrl } = this.getApiConfig();
    const headerStationName = this.sanitizePolresName(payload.stationName || polresName);
    const appUrl = (payload.appUrl || defaultAppUrl || 'http://localhost:3000').replace(/\/+$/, '');
    const cleanTiket = (payload.nomorTiket || '').replace(/^#+/, '').trim();
    const deadline = payload.deadlineMinutes || 3;
    const gmapsUrl = `https://maps.google.com/?q=${payload.tkpLat},${payload.tkpLng}`;
    const acceptUrl = `${appUrl}/tugas/konfirmasi?tiket=${encodeURIComponent(cleanTiket)}&role=OFFICER`;

    const urgensiIcon = payload.urgensi === 'DARURAT' ? '🔴 DARURAT' : '🟡 SEDANG';
    const pelaporInfo = payload.pelaporNama ? `${payload.pelaporNama} (${payload.pelaporHp || '-'})` : '-';

    return (
      `🚨 *[DISPOSISI TAKTIS 110 - PERINTAH TUGAS SEGERA]* 🚨\n` +
      `*${headerStationName.toUpperCase()}*\n\n` +
      `Yth. *${payload.officerNama}*,\n\n` +
      `Anda menerima perintah tugas respon cepat dari Pawas Mako 110:\n\n` +
      `📋 *Nomor Tiket:* ${cleanTiket}\n` +
      `⚡ *Urgensi:* ${urgensiIcon} (Target Respon: ${deadline} Menit)\n` +
      `🚨 *Kasus:* ${payload.jenisKejadian}\n` +
      `📍 *Lokasi TKP:* ${payload.tkpAlamatTeks}\n` +
      `👤 *Pelapor:* ${pelaporInfo}\n` +
      `📝 *Ringkasan:* ${payload.ringkasan || '-'}\n\n` +
      `🗺️ *Navigasi Google Maps Langsung ke TKP:*\n` +
      `${gmapsUrl}\n\n` +
      `👉 *Klik Konfirmasi Terima Tugas (One-Tap):*\n` +
      `${acceptUrl}\n\n` +
      `_Harap segera konfirmasi penerimaan tugas. Sirine eskalasi Mako akan berbunyi jika tidak direspon dalam ${deadline} menit._`
    );
  }

  /**
   * Mengirim notifikasi WhatsApp taktis ke Personel Lapangan
   */
  public static async sendOfficerAlert(payload: OfficerAlertPayload): Promise<WhatsAppSendResult> {
    const messageText = this.buildOfficerAlertMessage(payload);
    return this.sendRawMessage(payload.officerHp, messageText);
  }

  /**
   * Menyusun pesan WhatsApp notifikasi kewilayahan ke Piket SPKT Polsek (2.C Kebutuhan 1)
   */
  public static buildPolsekNoticeMessage(payload: PolsekNoticePayload): string {
    const { polresName, appUrl: defaultAppUrl } = this.getApiConfig();
    const headerStationName = this.sanitizePolresName(payload.stationName || polresName);
    const appUrl = (payload.appUrl || defaultAppUrl || 'http://localhost:3000').replace(/\/+$/, '');
    const cleanTiket = (payload.nomorTiket || '').replace(/^#+/, '').trim();
    const deadline = payload.deadlineMinutes || 3;
    const gmapsUrl = `https://maps.google.com/?q=${payload.tkpLat},${payload.tkpLng}`;
    const acceptUrl = `${appUrl}/tugas/konfirmasi?tiket=${encodeURIComponent(cleanTiket)}&role=POLSEK`;

    const urgensiIcon = payload.urgensi === 'DARURAT' ? '🔴 DARURAT' : '🟡 SEDANG';
    const pelaporInfo = payload.pelaporNama ? `${payload.pelaporNama} (${payload.pelaporHp || '-'})` : '-';

    return (
      `📢 *[DISPOSISI WILAYAH - SPKT MAKO 110]* 📢\n` +
      `*${headerStationName.toUpperCase()}*\n\n` +
      `Kepada: *Yth. Ka SPKT / Petugas Piket ${payload.polsekName}*\n\n` +
      `Telah masuk laporan pengaduan masyarakat di wilayah hukum Polsek Anda:\n\n` +
      `📋 *Nomor Tiket:* ${cleanTiket}\n` +
      `⚡ *Tingkat Urgensi:* ${urgensiIcon}\n` +
      `🚨 *Kasus / Kejadian:* ${payload.jenisKejadian}\n` +
      `📍 *Alamat TKP:* ${payload.tkpAlamatTeks}\n` +
      `👤 *Pelapor:* ${pelaporInfo}\n` +
      `📝 *Ringkasan:* ${payload.ringkasan || '-'}\n\n` +
      `🗺️ *Rute Navigasi Lokasi TKP:*\n` +
      `${gmapsUrl}\n\n` +
      `👉 *Konfirmasi Penerimaan Tugas / Monitor Piket:*\n` +
      `${acceptUrl}\n\n` +
      `_Pawas Mako memantau respon penanganan dalam ${deadline} menit. Mohon segera siagakan regu patroli terdekat menuju lokasi TKP._`
    );
  }

  /**
   * Mengirim notifikasi WhatsApp ke Piket SPKT Polsek
   */
  public static async sendPolsekNotice(payload: PolsekNoticePayload): Promise<WhatsAppSendResult> {
    const messageText = this.buildPolsekNoticeMessage(payload);
    return this.sendRawMessage(payload.polsekHp, messageText);
  }
}
