import { describe, expect, it, vi } from 'vitest'
import { createLocalStore } from './create-local-store'
import {
  ALL_STORES,
  clearAllLocalStorage,
  idbClear,
  idbCount,
  idbDelete,
  idbGet,
  idbGetAll,
  idbPut,
  LOCALSTORAGE_KEYS,
  onStorageChange,
} from './yyc3-storage'
import { getSharedChannel, postToChannel, closeAllChannels } from './broadcast-channel'

interface Rec { id: string; v: string }

describe('create-local-store', () => {
  it('首次写入默认值,add/getById/getAll 增查', () => {
    const store = createLocalStore<Rec>('t_clstore', [{ id: 'a', v: '1' }])
    expect(store.getAll().length).toBe(1)
    store.add({ id: 'b', v: '2' })
    expect(store.getAll().length).toBe(2)
    expect(store.getById('a')?.v).toBe('1')
    expect(store.count()).toBe(2)
  })

  it('update/remove/removeBatch', () => {
    const store = createLocalStore<Rec>('t_clstore_u', [{ id: 'a', v: '1' }])
    store.update('a', { v: '9' })
    expect(store.getById('a')?.v).toBe('9')
    expect(store.remove('a')).toBe(true)
    expect(store.remove('ghost')).toBe(false)
    store.add({ id: 'b', v: '1' })
    store.add({ id: 'c', v: '2' })
    expect(store.removeBatch(['b', 'c'])).toBe(2)
    localStorage.removeItem('t_clstore_u')
  })

  it('持久化到 localStorage(重开实例可读)', () => {
    const s1 = createLocalStore<Rec>('t_clstore2', [])
    s1.add({ id: 'k', v: 'persisted' })
    const s2 = createLocalStore<Rec>('t_clstore2', [])
    expect(s2.getById('k')?.v).toBe('persisted')
    localStorage.removeItem('t_clstore2')
  })

  it('reset/exportData/importData', () => {
    const store = createLocalStore<Rec>('t_clstore_r', [{ id: 'a', v: '1' }])
    const json = store.exportData()
    expect(json).toContain('a')
    store.reset()
    expect(store.getAll().length).toBe(1) // 回到 defaults
    expect(store.importData(json)).toBe(true)
  })
})

describe('yyc3-storage(IndexedDB,fake-indexeddb)', () => {
  const STORE = ALL_STORES[0]

  it('idbPut/idbGet/idbGetAll 往返', async () => {
    await idbPut(STORE, { id: 'x1', v: 'hello' })
    const got = await idbGet<{ id: string; v: string }>(STORE, 'x1')
    expect(got?.v).toBe('hello')
    const all = await idbGetAll(STORE)
    expect(all.length).toBeGreaterThan(0)
  })

  it('idbCount/idbDelete/idbClear', async () => {
    await idbPut(STORE, { id: 'x2' })
    await idbPut(STORE, { id: 'x3' })
    await idbDelete(STORE, 'x2')
    expect(await idbGet(STORE, 'x2')).toBeUndefined()
    expect(await idbCount(STORE)).toBeGreaterThanOrEqual(1)
    await idbClear(STORE)
    expect(await idbCount(STORE)).toBe(0)
  })

  it('onStorageChange 订阅返回退订函数', async () => {
    const off = onStorageChange(vi.fn())
    expect(off).toBeTypeOf('function')
    off()
  })

  it('LOCALSTORAGE_KEYS/clearAllLocalStorage 不抛错', () => {
    expect(() => clearAllLocalStorage()).not.toThrow()
    expect(Array.isArray(ALL_STORES)).toBe(true)
  })
})

describe('broadcast-channel', () => {
  it('同名通道共享实例', () => {
    const a = getSharedChannel('app-ai-test')
    const b = getSharedChannel('app-ai-test')
    expect(a).toBe(b)
  })

  it('postToChannel 不抛错', () => {
    expect(() => postToChannel('app-ai-test', { hello: 1 })).not.toThrow()
  })

  it('closeAllChannels 后可重建', () => {
    closeAllChannels()
    expect(getSharedChannel('app-ai-test-2')).not.toBeNull()
  })
})
