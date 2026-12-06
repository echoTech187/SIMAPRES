'use server';

import { prisma, serializeBigInt, auditLog, parsePositiveIntId, revalidatePath, requireSuperadmin, requireRole, FundingSource } from './master-common';
import { validateBase64ImagePayload } from '@/infrastructure/security/file-security.service';


// ==============================================================================
// 1. MASTER TIPE & STATUS OPERASIONAL KENDARAAN (master_vehicle_types & master_vehicle_statuses)
// ==============================================================================
export async function getMasterVehicleTypesAction() {
  try {
    const rows: any = await prisma.$queryRawUnsafe(`
      SELECT id, \`key\`, label, display_order 
      FROM master_vehicle_types 
      WHERE is_active = 1 
      ORDER BY display_order ASC
    `);
    return { success: true, data: serializeBigInt(rows) };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function getMasterVehicleStatusesAction() {
  try {
    const rows: any = await prisma.$queryRawUnsafe(`
      SELECT id, \`key\`, label, display_order 
      FROM master_vehicle_statuses 
      WHERE is_active = 1 
      ORDER BY display_order ASC
    `);
    return { success: true, data: serializeBigInt(rows) };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

// ==============================================================================
// 2. MASTER ARMADA OPERASIONAL / KENDARAAN PATROLI (patrol_vehicles)
// ==============================================================================
export async function getMasterVehiclesAction(params?: {
  search?: string;
  status?: string;
  jenis?: string;
  stationId?: number | string;
}) {
  try {
    const andConditions: any[] = [];
    if (params?.status && typeof params.status === 'string' && params.status.trim()) {
      andConditions.push({ status_operasional: params.status.trim().toUpperCase() });
    }
    if (params?.jenis && typeof params.jenis === 'string' && params.jenis.trim()) {
      andConditions.push({ jenis_kendaraan: params.jenis.trim() });
    }
    if (params?.stationId != null) {
      const stId = Number(params.stationId);
      andConditions.push({
        OR: [
          { station_id: stId },
          { station_id: null },
        ],
      });
    }
    if (params?.search && typeof params.search === 'string' && params.search.trim()) {
      const q = params.search.trim();
      andConditions.push({
        OR: [
          { nomor_lambung: { contains: q } },
          { nama_armada: { contains: q } },
          { plat_nomor_polisi: { contains: q } },
        ],
      });
    }

    const where: any = andConditions.length > 0 ? { AND: andConditions } : {};
    const rows = await prisma.patrolVehicle.findMany({
      where,
      include: {
        station: true,
        unit: true,
      },
      orderBy: { id: 'asc' },
    });
    return { success: true, data: serializeBigInt(rows) };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function createMasterVehicleAction(data: {
  nomor_lambung: string;
  nama_armada: string;
  jenis_kendaraan: string;
  plat_nomor_polisi?: string;
  status_operasional?: string;
  driver_officer_nrp?: string;
  current_lat?: number;
  current_lng?: number;
}) {
  const auth = await requireRole(['LOGISTIK', 'SUPERADMIN']);
  if (!auth.authorized) return { success: false, error: auth.error };
  try {
    const lambung = data.nomor_lambung?.trim().toUpperCase();
    const nama = data.nama_armada?.trim();
    if (!lambung || !nama) {
      return { success: false, error: 'Nomor lambung dan Nama armada wajib diisi!' };
    }
    if (!data.jenis_kendaraan?.trim()) {
      return { success: false, error: 'Jenis kendaraan armada operasional wajib dipilih!' };
    }
    if (!data.status_operasional?.trim()) {
      return { success: false, error: 'Status kesiapsiagaan armada wajib dipilih!' };
    }
    if (!data.plat_nomor_polisi?.trim()) {
      return { success: false, error: 'Nomor plat dinas polisi wajib diisi!' };
    }

    const qrToken = `QR-VEH-${lambung.replace(/[^A-Z0-9]/g, '')}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
    const statusOp = data.status_operasional.trim().toUpperCase();

    const created = await prisma.patrolVehicle.create({
      data: {
        nomor_lambung: lambung,
        nama_armada: nama,
        jenis_kendaraan: data.jenis_kendaraan.trim(),
        plat_nomor_polisi: data.plat_nomor_polisi.trim().toUpperCase(),
        qr_token: qrToken,
        status_operasional: statusOp,
        driver_officer_nrp: data.driver_officer_nrp?.trim(),
        current_lat: data.current_lat != null && !isNaN(Number(data.current_lat)) ? Number(data.current_lat) : null,
        current_lng: data.current_lng != null && !isNaN(Number(data.current_lng)) ? Number(data.current_lng) : null,
      },
    });

    await auditLog('CREATE_VEHICLE', `Mendaftarkan armada patroli baru: ${created.nomor_lambung} - ${created.nama_armada}`);
    revalidatePath('/console');
    return { success: true, data: serializeBigInt(created) };
  } catch (error: any) {
    return { success: false, error: error.message?.includes('Unique') ? 'Nomor lambung sudah terdaftar!' : error.message };
  }
}

export async function updateMasterVehicleAction(
  id: number | string,
  data: {
    nomor_lambung: string;
    nama_armada: string;
    jenis_kendaraan: string;
    plat_nomor_polisi?: string;
    status_operasional?: string;
    driver_officer_nrp?: string;
    current_lat?: number;
    current_lng?: number;
  }
) {
  const auth = await requireRole(['LOGISTIK', 'SUPERADMIN']);
  if (!auth.authorized) return { success: false, error: auth.error };
  try {
    const idCheck = parsePositiveIntId(id, 'ID Armada Kendaraan');
    if (!idCheck.valid) {
      return { success: false, error: idCheck.error };
    }

    const lambung = data.nomor_lambung?.trim().toUpperCase();
    const nama = data.nama_armada?.trim();
    if (!lambung || !nama) {
      return { success: false, error: 'Nomor lambung dan Nama armada wajib diisi!' };
    }
    if (!data.jenis_kendaraan?.trim()) {
      return { success: false, error: 'Jenis kendaraan armada operasional wajib dipilih!' };
    }
    if (!data.status_operasional?.trim()) {
      return { success: false, error: 'Status kesiapsiagaan armada wajib dipilih!' };
    }
    if (!data.plat_nomor_polisi?.trim()) {
      return { success: false, error: 'Nomor plat dinas polisi wajib diisi!' };
    }

    const statusColors: Record<string, string> = {
      SIAGA: '#10B981',
      PATROLI: '#3B82F6',
      MENUJU_TKP: '#EF4444',
      PEMELIHARAAN: '#6B7280',
    };
    const statusOp = data.status_operasional.trim().toUpperCase();
    if (!statusColors[statusOp]) {
      return { success: false, error: 'Status kesiapsiagaan armada tidak valid!' };
    }

    const updated = await prisma.patrolVehicle.update({
      where: { id: idCheck.value },
      data: {
        nomor_lambung: lambung,
        nama_armada: nama,
        jenis_kendaraan: data.jenis_kendaraan.trim(),
        plat_nomor_polisi: data.plat_nomor_polisi.trim().toUpperCase(),
        status_operasional: statusOp,
        status_color: statusColors[statusOp],
        driver_officer_nrp: data.driver_officer_nrp?.trim(),
        current_lat: data.current_lat != null && !isNaN(Number(data.current_lat)) ? Number(data.current_lat) : null,
        current_lng: data.current_lng != null && !isNaN(Number(data.current_lng)) ? Number(data.current_lng) : null,
      },
    });

    await auditLog('UPDATE_VEHICLE', `Memperbarui armada patroli ID ${idCheck.value}: ${updated.nomor_lambung} - ${updated.nama_armada}`);
    revalidatePath('/console');
    return { success: true, data: serializeBigInt(updated) };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function deleteMasterVehicleAction(id: number | string) {
  const auth = await requireRole(['LOGISTIK', 'SUPERADMIN']);
  if (!auth.authorized) return { success: false, error: auth.error };
  try {
    const idCheck = parsePositiveIntId(id, 'ID Armada Kendaraan');
    if (!idCheck.valid) {
      return { success: false, error: idCheck.error };
    }

    const deleted = await prisma.patrolVehicle.delete({
      where: { id: idCheck.value },
    });
    await auditLog('DELETE_VEHICLE', `Menghapus armada patroli ID ${idCheck.value}: ${deleted.nomor_lambung} - ${deleted.nama_armada}`);
    revalidatePath('/console');
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

// ==============================================================================
// 3. MASTER JENIS BAHAN BAKAR (master_fuel_types)
// ==============================================================================
export async function getMasterFuelTypesAction() {
  try {
    const list = await prisma.masterFuelType.findMany({
      orderBy: { display_order: 'asc' },
      include: { _count: { select: { vehicles: true } } },
    });
    return { success: true, data: serializeBigInt(list) };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function createMasterFuelTypeAction(data: {
  key: string;
  label: string;
  default_price_per_liter?: number;
  display_order?: number;
  is_active?: boolean;
}) {
  const auth = await requireSuperadmin();
  if (!auth.authorized) return { success: false, error: auth.error };
  try {
    if (!data.key || !data.label) {
      return { success: false, error: 'Key dan Label Jenis Bahan Bakar wajib diisi!' };
    }
    const cleanKey = data.key.trim().toUpperCase().replace(/\s+/g, '_');
    const created = await prisma.masterFuelType.create({
      data: {
        key: cleanKey,
        label: data.label.trim(),
        default_price_per_liter: Number(data.default_price_per_liter || 6800.0),
        display_order: Number(data.display_order || 1),
        is_active: data.is_active !== undefined ? Boolean(data.is_active) : true,
      },
    });

    await auditLog('CREATE_FUEL_TYPE', `Menambah master BBM baru: ${created.label} (${cleanKey})`);
    revalidatePath('/console');
    return { success: true, data: serializeBigInt(created) };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function updateMasterFuelTypeAction(
  id: number | string,
  data: {
    key?: string;
    label?: string;
    default_price_per_liter?: number;
    display_order?: number;
    is_active?: boolean;
  }
) {
  const auth = await requireSuperadmin();
  if (!auth.authorized) return { success: false, error: auth.error };
  try {
    const idCheck = parsePositiveIntId(id, 'ID Master BBM');
    if (!idCheck.valid) return { success: false, error: idCheck.error };

    const updateData: any = {};
    if (data.key !== undefined) updateData.key = data.key.trim().toUpperCase().replace(/\s+/g, '_');
    if (data.label !== undefined) updateData.label = data.label.trim();
    if (data.default_price_per_liter !== undefined) updateData.default_price_per_liter = Number(data.default_price_per_liter);
    if (data.display_order !== undefined) updateData.display_order = Number(data.display_order);
    if (data.is_active !== undefined) updateData.is_active = Boolean(data.is_active);

    const updated = await prisma.masterFuelType.update({
      where: { id: idCheck.value },
      data: updateData,
    });

    await auditLog('UPDATE_FUEL_TYPE', `Memperbarui master BBM ID ${idCheck.value}: ${updated.label}`);
    revalidatePath('/console');
    return { success: true, data: serializeBigInt(updated) };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function deleteMasterFuelTypeAction(id: number | string) {
  const auth = await requireSuperadmin();
  if (!auth.authorized) return { success: false, error: auth.error };
  try {
    const idCheck = parsePositiveIntId(id, 'ID Master BBM');
    if (!idCheck.valid) return { success: false, error: idCheck.error };

    const deleted = await prisma.masterFuelType.delete({
      where: { id: idCheck.value },
    });

    await auditLog('DELETE_FUEL_TYPE', `Menghapus master BBM ID ${idCheck.value}: ${deleted.label}`);
    revalidatePath('/console');
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

// ==============================================================================
// 4. MASTER STATUS ALUR KLAIM BBM LOGISTIK (master_fuel_claim_statuses)
// ==============================================================================
export async function getMasterFuelClaimStatusesAction() {
  try {
    const list = await prisma.masterFuelClaimStatus.findMany({
      orderBy: { display_order: 'asc' },
      include: { _count: { select: { dispatches: true } } },
    });
    return { success: true, data: serializeBigInt(list) };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function createMasterFuelClaimStatusAction(data: {
  key: string;
  label: string;
  keterangan?: string;
  display_order?: number;
  is_active?: boolean;
}) {
  const auth = await requireSuperadmin();
  if (!auth.authorized) return { success: false, error: auth.error };
  try {
    if (!data.key || !data.label) {
      return { success: false, error: 'Key dan Label Status Klaim wajib diisi!' };
    }
    const cleanKey = data.key.trim().toUpperCase().replace(/\s+/g, '_');
    const created = await prisma.masterFuelClaimStatus.create({
      data: {
        key: cleanKey,
        label: data.label.trim(),
        keterangan: data.keterangan?.trim() || null,
        display_order: Number(data.display_order || 1),
        is_active: data.is_active !== undefined ? Boolean(data.is_active) : true,
      },
    });

    await auditLog('CREATE_FUEL_CLAIM_STATUS', `Menambah status klaim BBM baru: ${created.label} (${cleanKey})`);
    revalidatePath('/console');
    return { success: true, data: serializeBigInt(created) };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function updateMasterFuelClaimStatusAction(
  id: number | string,
  data: {
    key?: string;
    label?: string;
    keterangan?: string;
    display_order?: number;
    is_active?: boolean;
  }
) {
  const auth = await requireSuperadmin();
  if (!auth.authorized) return { success: false, error: auth.error };
  try {
    const idCheck = parsePositiveIntId(id, 'ID Status Klaim');
    if (!idCheck.valid) return { success: false, error: idCheck.error };

    const updateData: any = {};
    if (data.key !== undefined) updateData.key = data.key.trim().toUpperCase().replace(/\s+/g, '_');
    if (data.label !== undefined) updateData.label = data.label.trim();
    if (data.keterangan !== undefined) updateData.keterangan = data.keterangan.trim() || null;
    if (data.display_order !== undefined) updateData.display_order = Number(data.display_order);
    if (data.is_active !== undefined) updateData.is_active = Boolean(data.is_active);

    const updated = await prisma.masterFuelClaimStatus.update({
      where: { id: idCheck.value },
      data: updateData,
    });

    await auditLog('UPDATE_FUEL_CLAIM_STATUS', `Memperbarui status klaim BBM ID ${idCheck.value}: ${updated.label}`);
    revalidatePath('/console');
    return { success: true, data: serializeBigInt(updated) };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

// ==============================================================================
// 5. AUDIT LOGISTIK & REKAP KLAIM BBM BULANAN POLRI
// ==============================================================================
export async function getFuelAuditReportAction(stationId?: number | null, month?: number, year?: number) {
  try {
    const { FuelAuditService } = await import('@/infrastructure/services/fuel-audit.service');
    const report = await FuelAuditService.getMonthlyFuelAuditSummary(stationId, month, year);
    return { success: true, data: serializeBigInt(report) };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

// ==============================================================================
// 6. PENGAJUAN KLAIM STRUK BBM & SPIDOMETER PERSONEL LAPANGAN
// ==============================================================================
export async function submitFuelClaimAction(input: {
  complaintId?: string | number | null;
  dispatchId?: string | number | null;
  officerId: string | number;
  odometerKm?: number | null;
  liters: number;
  costRupiah: number;
  spbuName: string;
  receiptNumber?: string;
  purchaseDate?: string;
  purchaseTime?: string;
  fuelType?: string;
  fuelTypeId?: number | null;
  fundingSource?: FundingSource;
  vehicleLambung?: string;
  accumulatedDailyKm?: number;
  estimatedFairLiters?: number;
  strukPhotoUrl?: string;
  spidometerPhotoUrl?: string;
  notes?: string;
}) {
  const auth = await requireRole(['PERSONIL']);
  if (!auth.authorized) {
    return { success: false, error: auth.error };
  }

  try {
    // 1. Validasi Anti-Fraud Sisi Server: Cegah penyimpanan struk terindikasi manipulasi
    if (
      input.notes?.includes('[Audit AI: REKAYASA_DIGITAL') ||
      input.notes?.includes('[Audit AI: BUKAN_STRUK_SPBU')
    ) {
      return {
        success: false,
        error:
          'Pengajuan klaim ditolak sistem: Struk BBM terdeteksi sebagai rekayasa digital atau bukan struk resmi SPBU.',
      };
    }

    // 2. Validasi Anti-Double Struk (Duplikasi Nomor Struk / Transaksi SPBU)
    const cleanReceiptNo = (input.receiptNumber || '').trim();
    if (cleanReceiptNo && cleanReceiptNo !== '-' && cleanReceiptNo.length >= 3) {
      const receiptMarker = `No. Struk: ${cleanReceiptNo}`;
      const [existingDispatchClaim, existingLogbookClaim] = await Promise.all([
        prisma.complaintDispatch.findFirst({
          where: {
            fuel_claim_notes: { contains: receiptMarker },
          },
          select: { id: true, crew_leader_name: true, fuel_claim_notes: true },
        }),
        prisma.officerLogbook.findFirst({
          where: {
            activity_description: { contains: receiptMarker },
          },
          select: { id: true, activity_description: true },
        }),
      ]);

      if (existingDispatchClaim || existingLogbookClaim) {
        return {
          success: false,
          error: `⛔ Anti-Double Claim: Nomor Struk SPBU "${cleanReceiptNo}" sudah pernah diajukan sebelumnya di sistem! Satu struk fisik hanya berlaku untuk 1 kali klaim.`,
        };
      }
    }

    // 3. Validasi Integritas Foto Bukti Sisi Server (Maksimal 5MB, Magic Bytes, Format Sah)
    if (input.strukPhotoUrl) {
      const vStruk = validateBase64ImagePayload(input.strukPhotoUrl);
      if (!vStruk.valid) {
        return { success: false, error: 'Foto struk tidak valid: ' + vStruk.error };
      }
    }
    if (input.spidometerPhotoUrl) {
      const vSpido = validateBase64ImagePayload(input.spidometerPhotoUrl);
      if (!vSpido.valid) {
        return { success: false, error: 'Foto spidometer tidak valid: ' + vSpido.error };
      }
    }

    // 4. Evaluasi Jalur Hijau (Auto-Verified) vs Jalur Kuning (Butuh Review Baglog/Pawas)
    const fairLiters = Number(input.estimatedFairLiters || 0);
    const isWithinFairQuota = fairLiters > 0 ? input.liters <= Math.max(fairLiters * 1.25, 3.0) : true;
    const isAiVerified = Boolean(input.notes?.includes('[Audit AI: VALID') || input.notes?.includes('[Audit AI: ASLI'));
    const isAutoApproved = isWithinFairQuota && isAiVerified && Boolean(cleanReceiptNo);

    const statusKeyToUse = isAutoApproved ? 'DISETUJUI_BAGLOG' : 'DIAJUKAN_BAGLOG';
    const targetClaimStatus =
      (await prisma.masterFuelClaimStatus.findUnique({
        where: { key: statusKeyToUse },
      })) ||
      (await prisma.masterFuelClaimStatus.findUnique({
        where: { key: 'DIAJUKAN_BAGLOG' },
      }));

    let dispatch = null;
    if (input.dispatchId) {
      dispatch = await prisma.complaintDispatch.findUnique({
        where: { id: BigInt(input.dispatchId) },
      });
    } else if (input.complaintId) {
      dispatch = await prisma.complaintDispatch.findFirst({
        where: { complaint_id: BigInt(input.complaintId) },
        orderBy: { id: 'desc' },
      });
    }

    // Cegah Double Claim pada 1 Dispatch / Armada yang sama dalam tiket tersebut
    if (dispatch && dispatch.fuel_liters_used && Number(dispatch.fuel_liters_used) > 0 && dispatch.fuel_claim_notes) {
      const sameVehicle =
        !input.vehicleLambung ||
        dispatch.fuel_claim_notes.includes(`Randis: ${input.vehicleLambung}`);
      if (sameVehicle) {
        return {
          success: false,
          error: `⛔ Klaim BBM untuk penugasan/armada ini sudah pernah diajukan (${dispatch.fuel_liters_used} Liter). Tidak dapat melakukan klaim ganda pada regu yang sama.`,
        };
      }
    }

    const fundingLabel = input.fundingSource === FundingSource.KUPON ? 'KUPON DINAS' : 'PRIBADI/REIMBURSE';
    const verificationBadge = isAutoApproved
      ? 'JALUR HIJAU (AUTO-VERIFIED)'
      : 'JALUR KUNING (REVIEW BAGLOG/PAWAS)';

    const notesSummary = [
      `Skema: ${fundingLabel}`,
      `Jalur: ${verificationBadge}`,
      input.vehicleLambung ? `Randis: ${input.vehicleLambung}` : null,
      input.accumulatedDailyKm !== undefined ? `Akumulasi Giat: ${input.accumulatedDailyKm} KM (Wajar: ~${fairLiters} L)` : null,
      `SPBU: ${input.spbuName || '-'}`,
      input.purchaseDate ? `Tgl: ${input.purchaseDate}${input.purchaseTime ? ` ${input.purchaseTime}` : ''}` : null,
      input.fuelType ? `BBM: ${input.fuelType}` : null,
      cleanReceiptNo ? `No. Struk: ${cleanReceiptNo}` : null,
      input.odometerKm ? `Spidometer: ${input.odometerKm} KM` : null,
      input.notes ? `Catatan: ${input.notes}` : null,
    ].filter(Boolean).join(' | ');

    // Simpan foto bukti langsung format Base64 ke DB (tipe LONGTEXT) untuk integritas audit dan serverless persistence
    const savedStrukUrl = input.strukPhotoUrl || null;
    const savedSpidometerUrl = input.spidometerPhotoUrl || null;

    if (dispatch) {
      await prisma.complaintDispatch.update({
        where: { id: dispatch.id },
        data: {
          fuel_liters_used: input.liters,
          fuel_cost_estimated: input.costRupiah,
          fuel_claim_status_id: targetClaimStatus?.id || dispatch.fuel_claim_status_id,
          fuel_claim_notes: notesSummary,
        },
      });

      if (dispatch.complaint_id) {
        if (savedStrukUrl) {
          await prisma.complaintEvidence.create({
            data: {
              complaint_id: dispatch.complaint_id,
              incident_phase: 'STRUK_BBM',
              file_url: savedStrukUrl,
              caption: `[${fundingLabel}] Struk BBM ${input.spbuName || 'SPBU'} (${input.liters} L - Rp ${Number(input.costRupiah).toLocaleString('id-ID')})`.slice(0, 255),
              watermark_text: `${fundingLabel} • Struk: ${cleanReceiptNo || '-'}`.slice(0, 255),
            },
          });
        }
        if (savedSpidometerUrl) {
          await prisma.complaintEvidence.create({
            data: {
              complaint_id: dispatch.complaint_id,
              incident_phase: 'SPIDOMETER',
              file_url: savedSpidometerUrl,
              caption: `Foto Spidometer Fisik Randis ${input.vehicleLambung || ''} (${input.odometerKm || 0} KM)`.slice(0, 255),
              watermark_text: `Odometer Fisik: ${input.odometerKm || 0} KM`.slice(0, 255),
            },
          });
        }
      }
    } else {
      let resolvedOfficerId: bigint | null = null;
      try {
        const rawId = BigInt(input.officerId);
        const po =
          (auth.user?.role === 'PERSONIL' && auth.user?.identifier
            ? await prisma.policeOfficer.findUnique({ where: { nrp: auth.user.identifier } })
            : null) ||
          (await prisma.policeOfficer.findUnique({ where: { id: rawId } })) ||
          (await prisma.policeOfficer.findUnique({ where: { user_id: rawId } }));
        if (po) resolvedOfficerId = po.id;
      } catch (_) {}

      if (resolvedOfficerId) {
        // Catat klaim BBM patroli rutin ke Buku Mutasi Personel (officer_logbooks)
        const nowTime = input.purchaseTime || new Date().toTimeString().slice(0, 5);
        await prisma.officerLogbook.create({
          data: {
            officer_id: resolvedOfficerId,
            action_type: 'PATROLI',
            claimed_address: (input.spbuName || 'SPBU Rekanan Resmi Polri').slice(0, 250),
            claimed_lat: 0,
            claimed_lng: 0,
            actual_lat: 0,
            actual_lng: 0,
            deviation_meters: 0,
            start_time: nowTime,
            end_time: nowTime,
            photo_url: savedStrukUrl || null,
            activity_description: `[KLAIM BBM DIPA LOGISTIK - ${fundingLabel} - ${input.liters} Liter / Rp ${Number(input.costRupiah).toLocaleString('id-ID')}] ${notesSummary}`.slice(0, 1000),
            validation_status: isAutoApproved ? 'VALID' : 'BELUM_DIVALIDASI',
          },
        });
      }
    }

    try {
      revalidatePath('/console');
    } catch (_) {}

    return {
      success: true,
      message: isAutoApproved
        ? `✓ [${fundingLabel}] Klaim BBM ${input.liters} L lolos Jalur Hijau (Auto-Verified) & langsung tercatat di Bag Logistik!`
        : `✓ [${fundingLabel}] Klaim BBM ${input.liters} L berhasil diajukan ke Bag Logistik / Pawas (Status: Menunggu Verifikasi).`,
    };
  } catch (error: any) {
    return { success: false, error: error.message || 'Gagal mengajukan klaim BBM.' };
  }
}
