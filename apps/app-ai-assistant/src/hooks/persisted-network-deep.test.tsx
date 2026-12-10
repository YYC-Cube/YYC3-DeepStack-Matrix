/**
 * @file: persisted-network-deep.test.tsx
 * @description: usePersistedList(IndexedDB 全方法) + useNetworkConfig(检测/更新/保存/重置/测试) 深测
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [hooks],[persisted],[network],[coverage]
 */
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usePersistedList } from './usePersistedState'
import { useNetworkConfig } from './useNetworkConfig'
import { idbClear, idbGetAll, idbPut } from '../lib/yyc3-storage'
import { getSharedChannel } from '../lib/broadcast-channel'
import type { StoreName } from '../types'

const STORE: StoreName = 'alertRules'

beforeEach(async () => {
  await idbClear(STORE)
})
afterEach(() => vi.restoreAllMocks())

describe('usePersistedList', () => {
  it('DB 为空时保留 initialData 并置 loaded', async () => {
    const { result } = renderHook(() => usePersistedList<{ id: string }>(STORE, [{ id: 'seed' }]))
    await waitFor(() => expect(result.current.loaded).toBe(true))
    expect(result.current.items).toEqual([{ id: 'seed' }])
  })

  it('DB 已有数据时用持久化数据覆盖 initialData', async () => {
    await idbPut(STORE, { id: 'db-1' })
    const { result } = renderHook(() => usePersistedList<{ id: string }>(STORE, [{ id: 'seed' }]))
    await waitFor(() => expect(result.current.loaded).toBe(true))
    await waitFor(() => expect(result.current.items.map((i) => i.id)).toContain('db-1'))
  })

  it('upsert 新增与更新两条路径都落库', async () => {
    const { result } = renderHook(() => usePersistedList<{ id: string; v?: number }>(STORE, []))
    await waitFor(() => expect(result.current.loaded).toBe(true))

    await act(async () => {
      await result.current.upsert({ id: 'u1', v: 1 })
    })
    expect(result.current.items.find((i) => i.id === 'u1')?.v).toBe(1)

    await act(async () => {
      await result.current.upsert({ id: 'u1', v: 2 })
    })
    expect(result.current.items.filter((i) => i.id === 'u1')).toHaveLength(1)
    expect(result.current.items[0].v).toBe(2)

    const stored = await idbGetAll<{ id: string; v: number }>(STORE)
    expect(stored.find((r) => r.id === 'u1')?.v).toBe(2)
  })

  it('setAll 非空替换并落库；空数组只清空', async () => {
    const { result } = renderHook(() => usePersistedList<{ id: string }>(STORE, []))
    await waitFor(() => expect(result.current.loaded).toBe(true))

    await act(async () => {
      await result.current.setAll([{ id: 'a' }, { id: 'b' }])
    })
    expect(result.current.items.map((i) => i.id)).toEqual(['a', 'b'])
    expect((await idbGetAll(STORE)).length).toBe(2)

    await act(async () => {
      await result.current.setAll([])
    })
    expect(result.current.items).toEqual([])
    expect((await idbGetAll(STORE)).length).toBe(0)
  })

  it('remove / clear 同步状态与 IndexedDB', async () => {
    const { result } = renderHook(() => usePersistedList<{ id: string }>(STORE, []))
    await waitFor(() => expect(result.current.loaded).toBe(true))

    await act(async () => {
      await result.current.setAll([{ id: 'x' }, { id: 'y' }])
    })
    await act(async () => {
      await result.current.remove('x')
    })
    expect(result.current.items.map((i) => i.id)).toEqual(['y'])

    await act(async () => {
      await result.current.clear()
    })
    expect(result.current.items).toEqual([])
    expect((await idbGetAll(STORE)).length).toBe(0)
  })

  it('prepend 插到首位并落库', async () => {
    const { result } = renderHook(() => usePersistedList<{ id: string }>(STORE, []))
    await waitFor(() => expect(result.current.loaded).toBe(true))

    await act(async () => {
      await result.current.setAll([{ id: 'old' }])
    })
    await act(async () => {
      await result.current.prepend({ id: 'new' })
    })
    expect(result.current.items.map((i) => i.id)).toEqual(['new', 'old'])
    expect((await idbGetAll(STORE)).length).toBe(2)
  })

  it('跨标签页事件：同 store 重载，异 store 忽略', async () => {
    const { result } = renderHook(() => usePersistedList<{ id: string }>(STORE, []))
    await waitFor(() => expect(result.current.loaded).toBe(true))

    await idbPut(STORE, { id: 'external' })
    const ch = getSharedChannel('yyc3_storage_sync')!

    await act(async () => {
      ch.onmessage?.({ data: { store: STORE, action: 'put', key: 'external', timestamp: Date.now() } } as MessageEvent)
      await new Promise((r) => setTimeout(r, 50))
    })
    expect(result.current.items.map((i) => i.id)).toContain('external')

    const before = result.current.items
    await act(async () => {
      ch.onmessage?.({ data: { store: 'reports', action: 'put', key: 'x', timestamp: Date.now() } } as MessageEvent)
      await new Promise((r) => setTimeout(r, 30))
    })
    expect(result.current.items).toEqual(before)
  })

  it('setItems 暴露原始 setter', async () => {
    const { result } = renderHook(() => usePersistedList<{ id: string }>(STORE, []))
    act(() => result.current.setItems([{ id: 'raw' }]))
    expect(result.current.items).toEqual([{ id: 'raw' }])
  })
})

vi.mock('../lib/network-utils', () => ({
  loadNetworkConfig: vi.fn(() => ({ serverAddress: '10.0.0.1', port: '3113', nasAddress: '', wsUrl: 'ws://10.0.0.1:3113/ws', mode: 'auto' })),
  saveNetworkConfig: vi.fn(),
  resetNetworkConfig: vi.fn(() => ({ serverAddress: '127.0.0.1', port: '9999', nasAddress: '', wsUrl: 'ws://127.0.0.1:9999/ws', mode: 'auto' })),
  generateWsUrl: vi.fn((a: string, p: string) => `ws://${a}:${p}/ws`),
  getLocalIP: vi.fn(async () => '10.0.0.5'),
  getNetworkInterfaces: vi.fn(async () => [{ name: 'en0', type: '有线以太网', ip: '10.0.0.5', status: 'active' }]),
  testWebSocketConnection: vi.fn(async () => ({ success: true, latency: 12, error: '' })),
}))

describe('useNetworkConfig', () => {
  it('初始状态来自 loadNetworkConfig', () => {
    const { result } = renderHook(() => useNetworkConfig())
    expect(result.current.config.serverAddress).toBe('10.0.0.1')
    expect(result.current.testStatus).toBe('idle')
    expect(result.current.detecting).toBe(false)
  })

  it('detectNetwork 成功写入 IP 与接口', async () => {
    const { result } = renderHook(() => useNetworkConfig())
    await act(async () => {
      await result.current.detectNetwork()
    })
    expect(result.current.localIP).toBe('10.0.0.5')
    expect(result.current.interfaces).toHaveLength(1)
    expect(result.current.detecting).toBe(false)
  })

  it('updateConfig 改动 serverAddress/port 时自动推导 wsUrl 并重置测试态', () => {
    const { result } = renderHook(() => useNetworkConfig())
    act(() => {
      result.current.updateConfig({ serverAddress: '192.168.1.9', port: '4000' })
    })
    expect(result.current.config.wsUrl).toBe('ws://192.168.1.9:4000/ws')
    expect(result.current.testStatus).toBe('idle')
  })

  it('updateConfig 只改非地址字段时不动 wsUrl', () => {
    const { result } = renderHook(() => useNetworkConfig())
    const before = result.current.config.wsUrl
    act(() => {
      result.current.updateConfig({ mode: 'manual' } as never)
    })
    expect(result.current.config.wsUrl).toBe(before)
    expect(result.current.config.mode).toBe('manual')
  })

  it('save 调用持久化', async () => {
    const { saveNetworkConfig } = await import('../lib/network-utils')
    const { result } = renderHook(() => useNetworkConfig())
    act(() => result.current.save())
    expect(saveNetworkConfig).toHaveBeenCalledWith(result.current.config)
  })

  it('reset 恢复默认并清空测试错误', () => {
    const { result } = renderHook(() => useNetworkConfig())
    act(() => result.current.reset())
    expect(result.current.config.serverAddress).toBe('127.0.0.1')
    expect(result.current.testError).toBe('')
  })

  it('testConnection 成功路径写入 latency', async () => {
    const { result } = renderHook(() => useNetworkConfig())
    let ok = false
    await act(async () => {
      ok = (await result.current.testConnection()).success
    })
    expect(ok).toBe(true)
    expect(result.current.testStatus).toBe('success')
    expect(result.current.testLatency).toBe(12)
  })

  it('testConnection 失败路径写入 error', async () => {
    const utils = await import('../lib/network-utils')
    vi.mocked(utils.testWebSocketConnection).mockResolvedValueOnce({ success: false, latency: 0, error: 'timeout' } as never)
    const { result } = renderHook(() => useNetworkConfig())
    await act(async () => {
      await result.current.testConnection()
    })
    expect(result.current.testStatus).toBe('failed')
    expect(result.current.testError).toBe('timeout')
  })
})
