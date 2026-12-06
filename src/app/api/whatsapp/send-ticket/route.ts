import { NextRequest, NextResponse } from 'next/server';
import { sendWhatsAppNotificationAction } from '@/app/actions/complaint/complaint-query.actions';

export const dynamic = 'force-dynamic';

/**
 * REST Endpoint stabil untuk mengirim ulang notifikasi WhatsApp tiket dari konsol Operator/Pawas.
 * Menggunakan URL statis sehingga kebal terhadap Next.js Server Action Deployment Version Skew.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || !body.nomorTiket || !body.pelaporHp) {
      return NextResponse.json(
        {
          success: false,
          statusText: 'Payload Tidak Lengkap',
          error: 'Nomor tiket dan nomor WhatsApp pelapor wajib diisi.',
        },
        { status: 400 }
      );
    }

    const result = await sendWhatsAppNotificationAction({
      nomorTiket: String(body.nomorTiket),
      pelaporNama: body.pelaporNama ? String(body.pelaporNama) : undefined,
      pelaporHp: String(body.pelaporHp),
      jenisKejadian: body.jenisKejadian ? String(body.jenisKejadian) : undefined,
      tkpAlamatTeks: body.tkpAlamatTeks ? String(body.tkpAlamatTeks) : undefined,
      customMessage: body.customMessage ? String(body.customMessage) : undefined,
      complaintId: body.complaintId,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        statusText: 'Gagal',
        error: error?.message || 'Terjadi kesalahan saat mengirim notifikasi WhatsApp.',
      },
      { status: 500 }
    );
  }
}
