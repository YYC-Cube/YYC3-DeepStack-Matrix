/**
 * R1 回归(Mimosa 候选甄别报告 2026-12-12):stage-fee pricing-slots 双端点
 * - svc.upsertPricingSlot 更新路径:先按 {id, storeId} 核归属,他店 id → 404;data 不含 storeId(行不可改挂他店)
 * - svc.deletePricingSlot:先按 {id, storeId} 核归属,他店 id → 404 且不触达写库
 * - controller 双路由补 @RequirePerm('feerule:manage')(装饰器元数据断言,PERM_KEY 同 jwt.guard)
 * mock Prisma 单测(不起真实 PG);跨店用例:另一 storeId 的记录 → 期望 NotFound(按本模块「不存在」口径)
 */
import 'reflect-metadata'
import { describe, expect, it, vi } from 'vitest'
import { NotFoundException, RequestMethod } from '@nestjs/common'
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants'
import type { Request } from 'express'
import { StageFeeService, StageFeeController } from '../src/modules/stage-fee/stage-fee.module.js'
import { PERM_KEY } from '../src/common/guards/jwt.guard.js'

function makePrisma() {
  return {
    pricingSlot: {
      findFirst: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
    },
  }
}

function makeSvc() {
  const prisma = makePrisma()
  const svc = new StageFeeService(prisma as never, {} as never)
  return { svc, prisma }
}

const slotBody = {
  roomTypeId: 2,
  name: '晚高峰',
  startClock: '18:00',
  endClock: '22:00',
  unitPrice: 188,
}

describe('R1 stage-fee pricing-slots 租户绑定(svc)', () => {
  it('deletePricingSlot:他店时段槽 → NotFound 且不触达写库', async () => {
    const { svc, prisma } = makeSvc()
    // 时段槽 id=7 实际属于 store 2;操作者属 store 1
    prisma.pricingSlot.findFirst.mockResolvedValueOnce(null)
    await expect(svc.deletePricingSlot(7, 1)).rejects.toThrow(NotFoundException)
    // 归属查询须带 storeId 绑定
    expect(prisma.pricingSlot.findFirst).toHaveBeenCalledWith({
      where: { id: 7, storeId: 1, deletedAt: null },
    })
    expect(prisma.pricingSlot.update).not.toHaveBeenCalled()
  })

  it('deletePricingSlot:本店时段槽 → 正常软删(deletedAt + status=0)', async () => {
    const { svc, prisma } = makeSvc()
    prisma.pricingSlot.findFirst.mockResolvedValueOnce({ id: 7, storeId: 1 })
    prisma.pricingSlot.update.mockResolvedValueOnce({ id: 7 })
    await expect(svc.deletePricingSlot(7, 1)).resolves.toEqual({ ok: true })
    expect(prisma.pricingSlot.update).toHaveBeenCalledTimes(1)
    expect(prisma.pricingSlot.update.mock.calls[0]![0]).toMatchObject({
      where: { id: 7 },
      data: { status: 0 },
    })
  })

  it('upsertPricingSlot 更新:他店 id → NotFound 且行不被改挂/不被改价', async () => {
    const { svc, prisma } = makeSvc()
    // 复现路径:id>0 的行属他店,操作者以本店 storeId 携带 id>0 → 修复后 404,不触达 update
    prisma.pricingSlot.findFirst.mockResolvedValueOnce(null)
    await expect(
      svc.upsertPricingSlot({ ...slotBody, id: 7, storeId: 1, unitPrice: 1 }),
    ).rejects.toThrow(NotFoundException)
    expect(prisma.pricingSlot.update).not.toHaveBeenCalled()
    expect(prisma.pricingSlot.create).not.toHaveBeenCalled()
  })

  it('upsertPricingSlot 更新:本店 id → 正常更新,且 update data 不含 storeId(禁止改写归属)', async () => {
    const { svc, prisma } = makeSvc()
    prisma.pricingSlot.findFirst.mockResolvedValueOnce({ id: 3, storeId: 1 })
    prisma.pricingSlot.update.mockResolvedValueOnce({ id: 3 })
    await expect(svc.upsertPricingSlot({ ...slotBody, id: 3, storeId: 1 })).resolves.toEqual({ id: 3 })
    expect(prisma.pricingSlot.update).toHaveBeenCalledTimes(1)
    const arg = prisma.pricingSlot.update.mock.calls[0]![0] as { where: { id: number }; data: Record<string, unknown> }
    expect(arg.where).toEqual({ id: 3 })
    expect('storeId' in arg.data).toBe(false)
  })

  it('upsertPricingSlot 新建:走 create 且 data 注入当前用户 storeId', async () => {
    const { svc, prisma } = makeSvc()
    prisma.pricingSlot.create.mockResolvedValueOnce({ id: 9 })
    await expect(svc.upsertPricingSlot({ ...slotBody, storeId: 1 })).resolves.toEqual({ id: 9 })
    const arg = prisma.pricingSlot.create.mock.calls[0]![0] as { data: Record<string, unknown> }
    expect(arg.data.storeId).toBe(1)
    expect(prisma.pricingSlot.update).not.toHaveBeenCalled()
  })
})

describe('R1 stage-fee pricing-slots 权限码(controller)', () => {
  function findRoute(route: 'POST' | 'DELETE', path: string): PropertyDescriptor | undefined {
    const proto = StageFeeController.prototype as unknown as Record<string, unknown>
    for (const key of Object.getOwnPropertyNames(proto)) {
      const d = Object.getOwnPropertyDescriptor(proto, key)
      if (d?.value === undefined || typeof d.value !== 'function') continue
      const routePath = Reflect.getMetadata(PATH_METADATA, d.value) as string | undefined
      // METHOD_METADATA 存 RequestMethod 数值枚举(POST=1 / DELETE=3)
      const routeMethod = Reflect.getMetadata(METHOD_METADATA, d.value) as number | undefined
      if (routePath === path && routeMethod === RequestMethod[route]) return d
    }
    return undefined
  }

  it('POST /pricing-slots 补 @RequirePerm(feerule:manage)', () => {
    const d = findRoute('POST', 'pricing-slots')
    expect(d).toBeDefined()
    const perms = Reflect.getMetadata(PERM_KEY, d!.value as object) as string[] | undefined
    expect(perms).toEqual(['feerule:manage'])
  })

  it('DELETE /pricing-slots/:id 补 @RequirePerm(feerule:manage)', () => {
    const d = findRoute('DELETE', 'pricing-slots/:id')
    expect(d).toBeDefined()
    const perms = Reflect.getMetadata(PERM_KEY, d!.value as object) as string[] | undefined
    expect(perms).toEqual(['feerule:manage'])
  })

  it('控制器:delete 取当前登录用户门店传入 svc(归属校验锚定)', async () => {
    const { svc, prisma } = makeSvc()
    prisma.pricingSlot.findFirst.mockResolvedValueOnce({ id: 7, storeId: 3 })
    prisma.pricingSlot.update.mockResolvedValueOnce({ id: 7 })
    const controller = new StageFeeController(svc)
    const req = { user: { sub: 1, storeId: 3 } } as unknown as Request
    await controller.deletePricingSlot(req, 7)
    expect(prisma.pricingSlot.findFirst).toHaveBeenCalledWith({
      where: { id: 7, storeId: 3, deletedAt: null },
    })
  })
})
