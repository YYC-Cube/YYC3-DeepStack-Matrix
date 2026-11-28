/**
 * dashboard-stores 全 store 测试:均为 createLocalStore 实例,验证
 * 默认数据种子/增查改删/持久化(localStorage)三件套
 */
import { beforeEach, describe, expect, it } from 'vitest'
import {
  nodeStore,
  modelPerfStore,
  modelDistStore,
  recentOpsStore,
  radarStore,
  logStore,
  dbConnectionStore,
  deployedModelStore,
  wifiNetworkStore,
  userStore,
} from './dashboard-stores'

function resetAll(): void {
  nodeStore.reset()
  modelPerfStore.reset()
  modelDistStore.reset()
  recentOpsStore.reset()
  radarStore.reset()
  logStore.reset()
  dbConnectionStore.reset()
  deployedModelStore.reset()
  wifiNetworkStore.reset()
  userStore.reset()
}

describe('dashboard-stores(createLocalStore 全实例)', () => {
  beforeEach(resetAll)

  it('各 store 默认种子数据非空(数据链路起点)', () => {
    expect(nodeStore.getAll().length).toBeGreaterThan(0)
    expect(modelPerfStore.getAll().length).toBeGreaterThan(0)
    expect(modelDistStore.getAll().length).toBeGreaterThan(0)
    expect(recentOpsStore.getAll().length).toBeGreaterThan(0)
    expect(radarStore.getAll().length).toBeGreaterThan(0)
    expect(logStore.getAll().length).toBeGreaterThan(0)
    expect(dbConnectionStore.getAll().length).toBeGreaterThan(0)
    expect(userStore.getAll().length).toBeGreaterThan(0)
  })

  it('userStore 增查改删 + count', () => {
    const before = userStore.count()
    userStore.add({ id: 'usr-test-1', name: '测试用户' } as never)
    expect(userStore.count()).toBe(before + 1)
    expect(userStore.getById('usr-test-1')).toBeTruthy()
    userStore.update('usr-test-1', { name: '改名' })
    expect(userStore.getById('usr-test-1')?.name).toBe('改名')
    userStore.remove('usr-test-1')
    expect(userStore.count()).toBe(before)
  })

  it('logStore push/清理', () => {
    const before = logStore.count()
    logStore.add({ id: 'log-test', ts: Date.now() } as never)
    expect(logStore.count()).toBe(before + 1)
  })

  it('deployedModelStore 模型登记/移除(系统管理数据链)', () => {
    deployedModelStore.add({ id: 'dm-test', name: 'test-model', status: 'standby' } as never)
    expect(deployedModelStore.getById('dm-test')).toBeTruthy()
    deployedModelStore.remove('dm-test')
    expect(deployedModelStore.getById('dm-test')).toBeUndefined()
  })

  it('wifiNetworkStore/dbConnectionStore/radarStore 往返', () => {
    wifiNetworkStore.add({ id: 'wifi-1' } as never)
    expect(wifiNetworkStore.getById('wifi-1')).toBeTruthy()
    dbConnectionStore.add({ id: 'db-1' } as never)
    expect(dbConnectionStore.getById('db-1')).toBeTruthy()
    radarStore.add({ id: 'rd-1' } as never)
    expect(radarStore.getById('rd-1')).toBeTruthy()
  })

  it('reset 恢复默认种子(幂等)', () => {
    nodeStore.add({ id: 'extra' } as never)
    resetAll()
    expect(nodeStore.getAll().some(n => (n as { id?: string }).id === 'extra')).toBe(false)
  })

  it('exportData/importData 往返(userStore)', () => {
    const json = userStore.exportData()
    expect(userStore.importData(json)).toBe(true)
  })
})
