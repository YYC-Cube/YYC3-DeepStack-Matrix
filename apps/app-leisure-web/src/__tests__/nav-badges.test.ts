/**
 * @file: nav-badges.test.ts
 * @description: P5 冒烟 — src/lib/nav-badges.ts 底部导航角标: 已读水位增量/超期/房态细粒度/失败回落缓存
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-17
 * @status: active
 * @tags: [nav-badges],[smoke],[unit]
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  loadAllBadges,
  loadBadgeCache,
  loadBoardDetailed,
  loadChatUnread,
  loadCustOverdue,
  saveBadgeCache,
} from '@/lib/nav-badges'

// 冒烟只测角标本模块逻辑,传输层(@/lib/api)以桩替身(契约由 api.test.ts 覆盖)
vi.mock('@/lib/api', () => ({
  req: vi.fn(),
  client: {
    businessDateOf: vi.fn(() => '2026-12-17'),
    bookings: { list: vi.fn() },
  },
}))

import { client, req } from '@/lib/api'

const mockReq = vi.mocked(req)
const mockList = vi.mocked(client.bookings.list)

beforeEach(() => {
  localStorage.clear()
  mockReq.mockReset()
  mockList.mockReset()
})

describe('角标缓存(localStorage yyc3-nav-badges)', () => {
  it('saveBadgeCache → loadBadgeCache 往返一致', () => {
    saveBadgeCache({ chat: 3, cust: 1, booked: 2, cleaning: 5 })
    expect(loadBadgeCache()).toEqual({ chat: 3, cust: 1, booked: 2, cleaning: 5 })
  })

  it('无缓存返回空对象;损坏 JSON 静默回落 {}', () => {
    expect(loadBadgeCache()).toEqual({})
    localStorage.setItem('yyc3-nav-badges', '{broken-json')
    expect(loadBadgeCache()).toEqual({})
  })
})

describe('loadChatUnread(沟通未读=已读水位增量求和)', () => {
  it('有水位的群按 after 增量计数;水位 0 的群跳过', async () => {
    localStorage.setItem('yyc3-chat-read', JSON.stringify({ '1': 3, '2': 0 }))
    mockReq.mockImplementation(async (_m: string, path: string) => {
      if (path === '/chat/groups') return { rows: [{ id: 1, msgCount: 9 }, { id: 2, msgCount: 9 }, { id: 3, msgCount: 9 }] }
      if (path === '/chat/groups/1/messages?after=3') return { rows: [{}, {}, {}, {}] }
      return { rows: [] }
    })
    const total = await loadChatUnread()
    expect(total).toBe(4)
    // 群 2 水位 0 跳过、群 3 无水位跳过 → 只发生群 1 的一次增量拉取
    const paths = mockReq.mock.calls.map((c) => c[1])
    expect(paths).toEqual(['/chat/groups', '/chat/groups/1/messages?after=3'])
  })

  it('无任何已读水位 → 全部跳过,未读恒 0(存量历史不计未读)', async () => {
    mockReq.mockResolvedValue({ rows: [{ id: 1, msgCount: 100 }, { id: 2, msgCount: 100 }] })
    expect(await loadChatUnread()).toBe(0)
    expect(mockReq).toHaveBeenCalledTimes(1)
  })
})

describe('客资超期与房态细粒度', () => {
  it('loadCustOverdue 透传 daily-summary.overdue', async () => {
    mockReq.mockResolvedValue({ overdue: 7 })
    expect(await loadCustOverdue()).toBe(7)
    expect(mockReq).toHaveBeenCalledWith('GET', '/customers/daily-summary')
  })

  it('loadBoardDetailed: CLEANING 计清扫 + BOOKED 预约行数计待到店', async () => {
    mockReq.mockResolvedValue({ rows: [{ status: 'FREE' }, { status: 'CLEANING' }, { status: 'CLEANING' }, { status: 'OCCUPIED' }] })
    mockList.mockResolvedValue({ rows: [{}, {}] } as never)
    const r = await loadBoardDetailed()
    expect(r).toEqual({ booked: 2, cleaning: 2 })
    expect(mockList).toHaveBeenCalledWith({ businessDate: '2026-12-17', status: 'BOOKED', pageSize: 100 })
  })
})

describe('loadAllBadges(三数一次拉全 + 失败回落)', () => {
  it('全部成功:三数齐全并写入缓存', async () => {
    localStorage.setItem('yyc3-chat-read', JSON.stringify({ '9': 2 }))
    mockReq.mockImplementation(async (_m: string, path: string) => {
      if (path === '/chat/groups') return { rows: [{ id: 9, msgCount: 5 }] }
      if (path === '/chat/groups/9/messages?after=2') return { rows: [{}, {}] }
      if (path === '/customers/daily-summary') return { overdue: 4 }
      if (path === '/store/rooms?pageSize=100') return { rows: [{ status: 'CLEANING' }] }
      return { rows: [] }
    })
    mockList.mockResolvedValue({ rows: [{}] } as never)
    const b = await loadAllBadges()
    expect(b).toEqual({ chat: 2, cust: 4, booked: 1, cleaning: 1 })
    expect(loadBadgeCache()).toEqual(b)
  })

  it('单项失败:该项回落上次缓存值(弱网体验),其余照常', async () => {
    saveBadgeCache({ chat: 8, cust: 6, booked: 0, cleaning: 9 })
    localStorage.setItem('yyc3-chat-read', JSON.stringify({ '1': 1 }))
    mockReq.mockImplementation(async (_m: string, path: string) => {
      if (path === '/chat/groups') throw new Error('network down')
      if (path === '/customers/daily-summary') return { overdue: 1 }
      if (path === '/store/rooms?pageSize=100') return { rows: [] }
      return { rows: [] }
    })
    mockList.mockResolvedValue({ rows: [] } as never)
    const b = await loadAllBadges()
    expect(b).toEqual({ chat: 8, cust: 1, booked: 0, cleaning: 0 })
    // 失败回落值同样被校准进缓存(saveBadgeCache 全量覆盖)
    expect(loadBadgeCache()).toEqual(b)
  })
})
