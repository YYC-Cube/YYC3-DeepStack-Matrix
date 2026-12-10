/**
 * @file: yyc3-storage-portability.test.ts
 * @description: yyc3-storage 批量/导入导出/统计/全清 深测 — 覆盖 CLI 数据迁移链路
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [lib],[storage],[indexeddb],[coverage]
 */
import { describe, expect, it, vi } from 'vitest'
import {
  ALL_STORES,
  LOCALSTORAGE_KEYS,
  clearAllStorage,
  exportAllData,
  getStorageStats,
  idbClear,
  idbCount,
  idbGetAll,
  idbPutMany,
  importAllData,
  onStorageChange,
} from './yyc3-storage'
import { getSharedChannel } from './broadcast-channel'

const STORE_A = ALL_STORES[0]
const STORE_B = ALL_STORES[1]

describe('idbPutMany 批量写入', () => {
  it('批量写入后可按 store 全量读回', async () => {
    await idbClear(STORE_A)
    await idbPutMany(STORE_A, [
      { id: 'bulk-1', v: 'a' },
      { id: 'bulk-2', v: 'b' },
    ])
    const all = await idbGetAll<{ id: string; v: string }>(STORE_A)
    expect(all.map((r) => r.id).sort()).toEqual(['bulk-1', 'bulk-2'])
    expect(await idbCount(STORE_A)).toBe(2)
  })
})

describe('exportAllData / importAllData', () => {
  it('exportAllData 覆盖全部 store 键并带出已写入记录', async () => {
    await idbClear(STORE_A)
    await idbPutMany(STORE_A, [{ id: 'exp-1', v: 'x' }])
    const dump = await exportAllData()

    expect(Object.keys(dump).sort()).toEqual([...ALL_STORES].sort())
    expect(dump[STORE_A].some((r) => (r as { id: string }).id === 'exp-1')).toBe(true)
  })

  it('importAllData 只导入非空数组并返回计数', async () => {
    await idbClear(STORE_A)
    await idbClear(STORE_B)
    const result = await importAllData({
      [STORE_A]: [{ id: 'imp-1' }, { id: 'imp-2' }],
      [STORE_B]: [],
    } as never)

    expect(result.imported).toBe(2)
    expect(result.stores).toEqual([STORE_A])
    expect(await idbCount(STORE_A)).toBe(2)
    expect(await idbCount(STORE_B)).toBe(0)
  })

  it('export → import 往返一致（CLI 迁移闭环）', async () => {
    await idbClear(STORE_A)
    await idbPutMany(STORE_A, [{ id: 'rt-1', v: 'round-trip' }])
    const dump = await exportAllData()

    await idbClear(STORE_A)
    expect(await idbCount(STORE_A)).toBe(0)

    await importAllData({ [STORE_A]: dump[STORE_A] as { id: string }[] } as never)
    const restored = await idbGetAll<{ id: string; v: string }>(STORE_A)
    expect(restored.find((r) => r.id === 'rt-1')?.v).toBe('round-trip')
  })
})

describe('getStorageStats / clearAllStorage', () => {
  it('getStorageStats 覆盖全部 store 并汇总记录数', async () => {
    await idbClear(STORE_A)
    await idbPutMany(STORE_A, [{ id: 'st-1' }, { id: 'st-2' }])
    const stats = await getStorageStats()

    expect(stats.stores).toHaveLength(ALL_STORES.length)
    expect(stats.totalRecords).toBeGreaterThanOrEqual(2)
    expect(stats.stores.find((s) => s.name === STORE_A)?.count).toBe(2)
  })

  it('clearAllStorage 同时清 localStorage 与 IndexedDB', async () => {
    localStorage.setItem(LOCALSTORAGE_KEYS.session, 'demo')
    localStorage.setItem('unrelated_key', 'keep')
    await idbPutMany(STORE_A, [{ id: 'clr-1' }])

    await clearAllStorage()

    expect(localStorage.getItem(LOCALSTORAGE_KEYS.session)).toBeNull()
    expect(localStorage.getItem('unrelated_key')).toBe('keep')
    expect(await idbCount(STORE_A)).toBe(0)
  })
})

describe('onStorageChange 跨标签页回调', () => {
  it('监听器收到事件，退订后不再收到', () => {
    const seen: string[] = []
    const off = onStorageChange((e) => {
      seen.push(e.action)
    })

    const ch = getSharedChannel('yyc3_storage_sync')!
    ch.onmessage?.({ data: { store: STORE_A, action: 'put', key: 'k1', timestamp: Date.now() } } as MessageEvent)

    expect(seen).toEqual(['put'])
    off()

    ch.onmessage?.({ data: { store: STORE_A, action: 'delete', key: 'k1', timestamp: Date.now() } } as MessageEvent)
    expect(seen).toEqual(['put'])
  })

  it('单个监听器抛错不影响其他监听器', () => {
    const seen: string[] = []
    const offBad = onStorageChange(() => {
      throw new Error('listener boom')
    })
    const offGood = onStorageChange((e) => {
      seen.push(e.key)
    })

    const ch = getSharedChannel('yyc3_storage_sync')!
    expect(() => {
      ch.onmessage?.({ data: { store: STORE_A, action: 'clear', key: 'k2', timestamp: Date.now() } } as MessageEvent)
    }).not.toThrow()
    expect(seen).toContain('k2')

    offBad()
    offGood()
  })

  it('未初始化的退订调用安全（找不到监听器）', () => {
    const off = onStorageChange(vi.fn())
    off()
    expect(() => off()).not.toThrow()
  })
})
