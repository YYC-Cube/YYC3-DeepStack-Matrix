/**
 * R2/R4 回归(Mimosa 候选甄别报告 2026-12-12):room 模块跨店资源访问
 * - R2 setCallStatus:他店叫钟 → 404 且不触达流转/审计(修复前 findUnique({id}) 可跨店 DONE/CANCELLED)
 * - R4 open:他店包厢 → 404 且不产生房账(roomSession.create 不触达)
 * - R4 close:他店房账 → 404 且不触达结算(roomSession.update / stageFeeTxn.create 不触达)
 * - R4 createCall:他店包厢 → 404;同店包厢×他店销售经理 → 404(跨店资源引用)
 * mock Prisma 单测(不起真实 PG);归属校验模式 = billPreview 的 operator.storeId 比对
 */
import { describe, expect, it, vi } from 'vitest'
import { NotFoundException } from '@nestjs/common'
import { RoomService } from '../src/modules/room/room.module.js'

type Rec = Record<string, unknown>

function makePrisma() {
  const prisma: Rec = {
    $transaction: vi.fn(),
    room: { findUnique: vi.fn(), update: vi.fn() },
    roomSession: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), findMany: vi.fn() },
    roomSessionArtist: { findMany: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
    roomCall: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    artistBooking: { findFirst: vi.fn() },
    artist: { findUnique: vi.fn() },
    store: { findUnique: vi.fn() },
    showSession: { findFirst: vi.fn(), findMany: vi.fn(), updateMany: vi.fn() },
    selfOrder: { findMany: vi.fn() },
    stageFeeTxn: { findMany: vi.fn(), create: vi.fn() },
    auditLog: { create: vi.fn() },
  }
  prisma.$transaction = vi.fn(async (fn: (tx: Rec) => Promise<unknown>) => fn(prisma))
  return prisma
}

function makeSvc(prisma: Rec, extra: { session?: Rec; dispatch?: Rec } = {}) {
  const session = extra.session ?? { startIn: vi.fn(), finishIn: vi.fn(), quoteIn: vi.fn() }
  const dispatch = extra.dispatch ?? { validateAndLog: vi.fn() }
  const svc = new RoomService(
    prisma as never,
    session as never,
    {} as never,
    dispatch as never,
  )
  return { svc, session, dispatch }
}

// Operator 未导出,按结构类型对齐 room.module.ts 的 { sub, name, storeId?, scope }
const adminOfStore1 = { sub: 1, name: 'op', storeId: 1, scope: 'ADMIN' } as const

describe('R2 room setCallStatus 租户绑定', () => {
  it('他店叫钟 → NotFound 且不触达流转/审计', async () => {
    const prisma = makePrisma()
    // 叫钟 id=7 属 store 2;操作者属 store 1
    prisma.roomCall.findUnique.mockResolvedValueOnce({ id: 7, storeId: 2, status: 'QUEUED', voiceText: '请阿福到B01' })
    const { svc } = makeSvc(prisma)
    await expect(svc.setCallStatus(7, 'DONE', adminOfStore1)).rejects.toThrow(NotFoundException)
    expect(prisma.roomCall.update).not.toHaveBeenCalled()
    expect(prisma.auditLog.create).not.toHaveBeenCalled()
  })

  it('本店叫钟 → 正常流转 DONE 并落审计', async () => {
    const prisma = makePrisma()
    prisma.roomCall.findUnique.mockResolvedValueOnce({ id: 7, storeId: 1, status: 'QUEUED', voiceText: null })
    prisma.roomCall.update.mockResolvedValueOnce({ id: 7, status: 'DONE' })
    const { svc } = makeSvc(prisma)
    await expect(svc.setCallStatus(7, 'DONE', adminOfStore1)).resolves.toEqual({ ok: true })
    expect(prisma.roomCall.update).toHaveBeenCalledWith({ where: { id: 7 }, data: { status: 'DONE' } })
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1)
  })
})

describe('R4 room open 跨店开房', () => {
  it('他店包厢 → NotFound 且不产生房账/不改房态', async () => {
    const prisma = makePrisma()
    // 包厢 id=3 属 store 2;A 店 ADMIN 对其开房 → 修复后 404
    prisma.room.findUnique.mockResolvedValueOnce({ id: 3, storeId: 2, roomNo: 'B01', status: 'FREE' })
    const { svc, dispatch } = makeSvc(prisma)
    await expect(
      svc.open({ roomId: 3, artistIds: [5] }, adminOfStore1),
    ).rejects.toThrow(NotFoundException)
    expect(prisma.roomSession.create).not.toHaveBeenCalled()
    expect(prisma.room.update).not.toHaveBeenCalled()
    expect(dispatch.validateAndLog).not.toHaveBeenCalled()
  })

  it('本店包厢 → 正常开房(房账创建 + 房态 OCCUPIED + 审计)', async () => {
    const prisma = makePrisma()
    prisma.room.findUnique.mockResolvedValueOnce({ id: 3, storeId: 1, roomNo: 'B01', status: 'FREE' })
    prisma.artistBooking.findFirst.mockResolvedValue(null)
    prisma.store.findUnique.mockResolvedValueOnce({ id: 1, businessDayCutTime: '08:00' })
    prisma.roomSession.create.mockResolvedValueOnce({ id: 9 })
    prisma.roomSessionArtist.create.mockResolvedValue({})
    prisma.room.update.mockResolvedValue({})
    prisma.auditLog.create.mockResolvedValue({})
    const { svc, session, dispatch } = makeSvc(prisma)
    ;(session.startIn as ReturnType<typeof vi.fn>).mockResolvedValue(undefined)
    ;(dispatch.validateAndLog as ReturnType<typeof vi.fn>).mockResolvedValue({ mode: 'SEQUENTIAL', overridden: [] })
    const out = await svc.open({ roomId: 3, artistIds: [5] }, adminOfStore1)
    expect(out.roomSessionId).toBe(9)
    expect(prisma.roomSession.create).toHaveBeenCalledTimes(1)
    expect(prisma.room.update).toHaveBeenCalledWith({ where: { id: 3 }, data: { status: 'OCCUPIED' } })
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1)
  })
})

describe('R4 room close 跨店结算', () => {
  it('他店房账 → NotFound 且不触达结算写路径', async () => {
    const prisma = makePrisma()
    // 房账 id=5 属 store 2;A 店 ADMIN 关房结算 → 修复后 404(关房涉结算金额)
    prisma.roomSession.findUnique.mockResolvedValueOnce({ id: 5, storeId: 2, status: 'OPEN', roomId: 3 })
    const { svc } = makeSvc(prisma)
    await expect(
      svc.close({ roomSessionId: 5, settleType: 'CASH' }, adminOfStore1),
    ).rejects.toThrow(NotFoundException)
    expect(prisma.roomSession.update).not.toHaveBeenCalled()
    expect(prisma.stageFeeTxn.create).not.toHaveBeenCalled()
    expect(prisma.room.update).not.toHaveBeenCalled()
    expect(prisma.auditLog.create).not.toHaveBeenCalled()
  })
})

describe('R4 room createCall 跨店资源引用', () => {
  it('他店包厢 → NotFound 且不写叫钟队列', async () => {
    const prisma = makePrisma()
    prisma.room.findUnique.mockResolvedValueOnce({ id: 3, storeId: 2, roomNo: 'B01' })
    const { svc } = makeSvc(prisma)
    await expect(
      svc.createCall({ roomId: 3, artistId: 8 }, adminOfStore1),
    ).rejects.toThrow(NotFoundException)
    expect(prisma.roomCall.create).not.toHaveBeenCalled()
  })

  it('同店包厢 × 他店销售经理 → NotFound 且不写叫钟队列', async () => {
    const prisma = makePrisma()
    prisma.room.findUnique.mockResolvedValueOnce({ id: 3, storeId: 1, roomNo: 'B01' })
    prisma.artist.findUnique.mockResolvedValueOnce({ id: 8, storeId: 2, stageName: '阿福', realName: '王福' })
    const { svc } = makeSvc(prisma)
    await expect(
      svc.createCall({ roomId: 3, artistId: 8 }, adminOfStore1),
    ).rejects.toThrow(NotFoundException)
    expect(prisma.roomCall.create).not.toHaveBeenCalled()
    expect(prisma.auditLog.create).not.toHaveBeenCalled()
  })

  it('同店包厢 × 同店销售经理 → 正常叫钟(voiceText 组装 + 审计)', async () => {
    const prisma = makePrisma()
    prisma.room.findUnique.mockResolvedValueOnce({ id: 3, storeId: 1, roomNo: 'B01' })
    prisma.artist.findUnique.mockResolvedValueOnce({ id: 8, storeId: 1, stageName: '阿福', realName: '王福' })
    prisma.store.findUnique.mockResolvedValueOnce({ id: 1, businessDayCutTime: '08:00' })
    prisma.roomCall.create.mockResolvedValueOnce({ id: 11 })
    prisma.auditLog.create.mockResolvedValue({})
    const { svc } = makeSvc(prisma)
    const out = await svc.createCall({ roomId: 3, artistId: 8 }, adminOfStore1)
    expect(out.callId).toBe(11)
    expect(out.voiceText).toContain('阿福')
    expect(out.voiceText).toContain('B01')
    const arg = prisma.roomCall.create.mock.calls[0]![0] as { data: Record<string, unknown> }
    expect(arg.data.storeId).toBe(1)
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1)
  })
})
