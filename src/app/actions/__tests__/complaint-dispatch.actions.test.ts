import { describe, it, expect, vi, beforeEach } from 'vitest';
import { acceptAndBroadcastCrossJurisdictionAction } from '../complaint/complaint-dispatch.actions';
import { fieldStepAction } from '../complaint/complaint-lifecycle.actions';
import { prisma as complaintProxyPrisma } from '../complaint/complaint-common';
import { UseCaseFactory } from '@/application/factories/use-case.factory';
import * as sessionLib from '@/lib/session';

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));

vi.mock('../complaint/complaint-query.actions', () => ({
  getActiveSpktDutyDetails: vi.fn().mockResolvedValue({
    kaSpktNama: 'Aiptu Joko',
    dutyOfficerNames: ['Bripka Andi'],
  }),
  getActiveSpktDutyOfficerPhone: vi.fn().mockResolvedValue(null),
}));

describe('complaint-dispatch.actions & complaint-common $transaction proxy', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('forwards transaction options { maxWait, timeout } through complaint-common prisma proxy', async () => {
    const executeTransaction = vi.fn().mockResolvedValue('done');
    vi.spyOn(UseCaseFactory, 'getComplaintRepository').mockReturnValue({
      executeTransaction,
    } as any);

    const cb = vi.fn();
    const opts = { maxWait: 15000, timeout: 30000 };
    const result = await complaintProxyPrisma.$transaction(cb, opts);

    expect(result).toBe('done');
    expect(executeTransaction).toHaveBeenCalledWith(cb, opts);
  });

  it('acceptAndBroadcastCrossJurisdictionAction loads units before tx, batches dispatches with createMany, and sets extended timeout', async () => {
    vi.spyOn(sessionLib, 'requireRole').mockResolvedValue({
      authorized: true,
      user: {
        userId: '1',
        fullName: 'Aiptu Joko Susilo',
        role: 'OPERATOR',
        stationId: 90010,
        stationName: 'Polsek Karanganyar Pekalongan',
      },
    } as any);

    const txMock = {
      complaint: {
        update: vi.fn().mockResolvedValue({ id: BigInt(42) }),
      },
      complaintAuditLog: {
        create: vi.fn().mockResolvedValue({ id: BigInt(1) }),
      },
      complaintDispatch: {
        deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
        createMany: vi.fn().mockResolvedValue({ count: 3 }),
        create: vi.fn(),
      },
      masterOperationalUnit: {
        findMany: vi.fn(),
      },
    };

    const findUnique = vi.fn().mockResolvedValue({
      id: BigInt(42),
      nomor_tiket: 'TICKET-1877510649',
      jenis_kejadian: 'Kecelakaan lalu lintas',
      tkp_alamat_teks: '120, Karanganyar, Pekalongan',
      tkp_lat: -7.03,
      tkp_lng: 109.61,
      urgensi: 'SEDANG',
      station_id: 90010,
      station: { id: 90010, station_name: 'Polsek Karanganyar Pekalongan' },
      dispatches: [],
      complaint_logs: [
        {
          actor_name: 'Aiptu Herman Sulistyo',
          actor_role: 'OPERATOR',
          created_at: new Date('2026-12-06T12:00:00Z'),
        },
      ],
    });

    const findMany = vi.fn().mockResolvedValue([{ id: 1 }, { id: 2 }, { id: 3 }]);
    const executeTransaction = vi.fn(async (fn: any, _opts?: any) => fn(txMock));

    vi.spyOn(UseCaseFactory, 'getComplaintRepository').mockReturnValue({
      findUnique,
      findMany,
      executeTransaction,
    } as any);

    const res = await acceptAndBroadcastCrossJurisdictionAction({
      complaintId: '42',
      actorName: 'Aiptu Joko Susilo',
      actorRole: 'OPERATOR',
    });

    expect(res.success).toBe(true);
    expect(findMany).toHaveBeenCalledWith('masterOperationalUnit', {
      where: { is_active: true },
      select: { id: true },
    });
    expect(txMock.masterOperationalUnit.findMany).not.toHaveBeenCalled();
    expect(executeTransaction).toHaveBeenCalledWith(expect.any(Function), {
      maxWait: 15000,
      timeout: 30000,
    });
    expect(txMock.complaintDispatch.deleteMany).toHaveBeenCalledWith({
      where: { complaint_id: BigInt(42) },
    });
    expect(txMock.complaintDispatch.createMany).toHaveBeenCalledWith({
      data: expect.arrayContaining([
        expect.objectContaining({ complaint_id: BigInt(42), unit_id: 1, station_id: 90010, is_primary_unit: true }),
        expect.objectContaining({ complaint_id: BigInt(42), unit_id: 2, station_id: 90010, is_primary_unit: false }),
        expect.objectContaining({ complaint_id: BigInt(42), unit_id: 3, station_id: 90010, is_primary_unit: false }),
      ]),
    });
    expect(txMock.complaintDispatch.create).not.toHaveBeenCalled();
  });

  it('fieldStepAction resolves PERSONIL officer by session NRP first so overlapping TiDB id/user_id cannot hijack officer_id', async () => {
    vi.spyOn(sessionLib, 'requireRole').mockResolvedValue({
      authorized: true,
      user: {
        userId: '360001',
        identifier: '12345678',
        fullName: 'Dino Surya Wijaya',
        role: 'PERSONIL',
      },
    } as any);

    const findUnique = vi.fn(async (_model: string, args: any) => {
      if (args?.where?.nrp === '12345678') {
        return { id: BigInt(330001) };
      }
      // Simulasi tabrakan ID: jika mencari user_id=330001 akan kembali petugas lain (270002)
      if (args?.where?.user_id === BigInt(330001)) {
        return { id: BigInt(270002) };
      }
      return null;
    });

    vi.spyOn(UseCaseFactory, 'getComplaintRepository').mockReturnValue({
      findUnique,
    } as any);

    const executeMock = vi.fn().mockResolvedValue({
      toJSON: () => ({ id: BigInt(840011), status: 'DIPROSES' }),
    });
    vi.spyOn(UseCaseFactory, 'getFieldStepActionUseCase').mockReturnValue({
      execute: executeMock,
    } as any);

    const res = await fieldStepAction({
      complaintId: '840011',
      step: 'DEPARTED',
      officerId: '330001',
      lat: -7.015,
      lng: 110.41,
    });

    expect(res.success).toBe(true);
    expect(findUnique).toHaveBeenCalledWith('policeOfficer', {
      where: { nrp: '12345678' },
      select: { id: true },
    });
    expect(executeMock).toHaveBeenCalledWith(
      expect.objectContaining({
        officerId: BigInt(330001),
      })
    );
  });
});
