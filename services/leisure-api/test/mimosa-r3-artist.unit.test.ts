/**
 * R3 回归(Mimosa 候选甄别报告 2026-12-12):artist 档案系列跨店读改删
 * - update / auditArtist:归属核验补 storeId,他店 id → 400「销售经理不存在或已删除」且不触达写库
 * - softDelete:先按 {id, storeId} 核归属,他店 id → 400;本店有流水 → 40906 禁删语义保留
 * - batchUpdate:他店 id 跳过(updated=0),不触达写库
 * - create:控制器忽略 body.storeId,一律落当前登录用户门店(跨店建档入口封死)
 * mock Prisma 单测(不起真实 PG);归属模式 = setAvatar 的 findFirst {id, storeId}
 */
import { describe, expect, it, vi } from 'vitest'
import { BadRequestException } from '@nestjs/common'
import { ArtistService, ArtistController } from '../src/modules/artist/artist.module.js'
import type { Request } from 'express'

type Rec = Record<string, unknown>

function makePrisma() {
  return {
    artist: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    stageFeeTxn: { count: vi.fn() },
    ticketTxn: { count: vi.fn() },
    showSession: { count: vi.fn() },
    approval: { findFirst: vi.fn(), create: vi.fn(), findMany: vi.fn() },
    auditLog: { create: vi.fn() },
  }
}

function makeSvc() {
  const prisma = makePrisma()
  const svc = new ArtistService(prisma as never, {} as never)
  return { svc, prisma }
}

/** 本店(store 1)在档档案的 update/batch 字段兜底形状 */
const ownRow = {
  id: 4,
  storeId: 1,
  groupId: null,
  supervisorName: null,
  levelId: null,
  realName: '王福',
  stageName: '阿福',
  gender: 1,
  phone: null,
  badgeNo: null,
  performanceTarget: 0,
  maxTotalShows: 0,
  maxCrossRooms: 0,
  firstShowMinMinutes: 0,
  sameRoomMinMinutes: 0,
  tipFixed: 0,
  hourlyRate: 0,
  auditStatus: 'PENDING',
}

describe('R3 artist update 跨店改档案', () => {
  it('他店 id → BadRequest 且不触达写库/审计;归属查询须带 storeId', async () => {
    const { svc, prisma } = makeSvc()
    // 档案 id=4 实际属 store 2;A 店 artist:edit token 修改 → 修复后拒绝
    prisma.artist.findFirst.mockResolvedValueOnce(null)
    await expect(svc.update(4, { hourlyRate: 99 }, 1, 1)).rejects.toThrow(BadRequestException)
    expect(prisma.artist.findFirst.mock.calls[0]![0]!.where).toMatchObject({ id: 4, storeId: 1 })
    expect(prisma.artist.update).not.toHaveBeenCalled()
    expect(prisma.auditLog.create).not.toHaveBeenCalled()
  })

  it('本店 id → 正常更新金额字段并落审计', async () => {
    const { svc, prisma } = makeSvc()
    prisma.artist.findFirst.mockResolvedValueOnce({ ...ownRow })
    prisma.artist.update.mockResolvedValueOnce({ ...ownRow, hourlyRate: 99 })
    await expect(svc.update(4, { hourlyRate: 99 }, 1, 1)).resolves.toBeUndefined()
    expect(prisma.artist.update).toHaveBeenCalledTimes(1)
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1)
    const arg = prisma.artist.update.mock.calls[0]![0] as { where: { id: number }; data: Record<string, unknown> }
    expect(arg.where).toEqual({ id: 4 })
    expect(arg.data.hourlyRate).toBe(99)
  })
})

describe('R3 artist softDelete 跨店软删', () => {
  it('他店 id → BadRequest 且不触达软删', async () => {
    const { svc, prisma } = makeSvc()
    prisma.artist.findFirst.mockResolvedValueOnce(null)
    await expect(svc.softDelete(4, 1, 1)).rejects.toThrow(BadRequestException)
    expect(prisma.artist.findFirst.mock.calls[0]![0]!.where).toMatchObject({ id: 4, storeId: 1 })
    expect(prisma.artist.update).not.toHaveBeenCalled()
    // 流水计数不应在他店档案上发生
    expect(prisma.stageFeeTxn.count).not.toHaveBeenCalled()
  })

  it('本店 id 无流水 → 正常软删并落审计', async () => {
    const { svc, prisma } = makeSvc()
    prisma.artist.findFirst.mockResolvedValueOnce({ ...ownRow })
    prisma.stageFeeTxn.count.mockResolvedValue(0)
    prisma.ticketTxn.count.mockResolvedValue(0)
    prisma.showSession.count.mockResolvedValue(0)
    prisma.artist.update.mockResolvedValue({})
    await expect(svc.softDelete(4, 1, 1)).resolves.toBeUndefined()
    expect(prisma.artist.update).toHaveBeenCalledWith({ where: { id: 4 }, data: { deletedAt: expect.any(Date) } })
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1)
  })

  it('本店 id 有台费流水 → 保留「有流水禁删」语义(不软删)', async () => {
    const { svc, prisma } = makeSvc()
    prisma.artist.findFirst.mockResolvedValueOnce({ ...ownRow })
    prisma.stageFeeTxn.count.mockResolvedValue(2)
    prisma.ticketTxn.count.mockResolvedValue(0)
    prisma.showSession.count.mockResolvedValue(0)
    await expect(svc.softDelete(4, 1, 1)).rejects.toThrow(/业务流水/)
    expect(prisma.artist.update).not.toHaveBeenCalled()
  })
})

describe('R3 artist batchUpdate 跨店批量改', () => {
  it('全部为他店 id → 跳过不写库,updated=0', async () => {
    const { svc, prisma } = makeSvc()
    prisma.artist.findFirst.mockResolvedValue(null)
    await expect(svc.batchUpdate({ ids: [10, 11], levelId: 3 }, 1, 1)).resolves.toEqual({ updated: 0 })
    expect(prisma.artist.findFirst).toHaveBeenCalledTimes(2)
    expect(prisma.artist.findFirst.mock.calls[0]![0]!.where).toMatchObject({ id: 10, storeId: 1 })
    expect(prisma.artist.update).not.toHaveBeenCalled()
    expect(prisma.auditLog.create).not.toHaveBeenCalled()
  })

  it('本店 id → 正常批量设置并逐条审计', async () => {
    const { svc, prisma } = makeSvc()
    prisma.artist.findFirst.mockResolvedValueOnce({ ...ownRow })
    prisma.artist.update.mockResolvedValue({})
    await expect(svc.batchUpdate({ ids: [4], levelId: 3 }, 1, 1)).resolves.toEqual({ updated: 1 })
    expect(prisma.artist.update).toHaveBeenCalledTimes(1)
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1)
  })
})

describe('R3 artist auditArtist 跨店审核流转', () => {
  it('他店 id → BadRequest 且不触达审核写库', async () => {
    const { svc, prisma } = makeSvc()
    prisma.artist.findFirst.mockResolvedValueOnce(null)
    await expect(svc.auditArtist(4, 'APPROVED', 1, 1)).rejects.toThrow(BadRequestException)
    expect(prisma.artist.findFirst.mock.calls[0]![0]!.where).toMatchObject({ id: 4, storeId: 1 })
    expect(prisma.artist.update).not.toHaveBeenCalled()
    expect(prisma.auditLog.create).not.toHaveBeenCalled()
  })

  it('本店 id → 正常审核流转', async () => {
    const { svc, prisma } = makeSvc()
    prisma.artist.findFirst.mockResolvedValueOnce({ ...ownRow })
    prisma.artist.update.mockResolvedValue({})
    await expect(svc.auditArtist(4, 'APPROVED', 1, 1)).resolves.toBeUndefined()
    expect(prisma.artist.update).toHaveBeenCalledWith({ where: { id: 4 }, data: { auditStatus: 'APPROVED' } })
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1)
  })
})

describe('R3 artist create 跨店建档收敛(controller)', () => {
  it('body 携带他店 storeId → 忽略,建档一律落当前登录用户门店', async () => {
    const createSpy = vi.fn().mockResolvedValue({ id: 1 })
    const controller = new ArtistController({ create: createSpy } as never)
    const req = { user: { sub: 5, storeId: 1 } } as unknown as Request
    // 攻击 payload:body.storeId=2 试图跨店建档
    const body = { realName: '李代', storeId: 2 } as Rec
    await controller.create(req, body as never)
    const args = createSpy.mock.calls[0] as unknown[]
    expect(args[1]).toBe(5) // operatorId
    expect(args[2]).toBe(1) // storeId=当前登录用户门店,而非 body.storeId=2
  })
})
