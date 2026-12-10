/**
 * @file: dashboard-helpers.test.ts
 * @description: dashboard-stores 便捷查询/更新工具深测 — 自动重连配置读写 + 跟进任务四类过滤
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [stores],[dashboard],[coverage]
 */
import { beforeEach, describe, expect, it } from 'vitest'
import {
  followUpStore,
  getFollowUpsByAssignee,
  getFollowUpsByPriority,
  getOverdueFollowUps,
  getPendingFollowUps,
  getWifiAutoReconnectConfig,
  updateWifiAutoReconnectConfig,
  wifiAutoReconnectStore,
} from './dashboard-stores'

beforeEach(() => {
  wifiAutoReconnectStore.reset()
  followUpStore.reset()
})

describe('wifi 自动重连配置', () => {
  it('默认返回种子配置（单例首条）', () => {
    const cfg = getWifiAutoReconnectConfig()
    expect(cfg.id).toBe('wifi-ar-config')
    expect(cfg.enabled).toBe(true)
    expect(cfg.intervalSeconds).toBeGreaterThan(0)
  })

  it('update 合并局部字段并刷新 lastUpdatedAt', () => {
    const before = getWifiAutoReconnectConfig()
    const updated = updateWifiAutoReconnectConfig({ intervalSeconds: 9, preferredSsid: 'YYC3-5G' })
    expect(updated?.intervalSeconds).toBe(9)
    expect(updated?.preferredSsid).toBe('YYC3-5G')
    expect(updated?.maxRetries).toBe(before.maxRetries)
    expect(updated?.lastUpdatedAt).toBeGreaterThanOrEqual(before.lastUpdatedAt)

    expect(getWifiAutoReconnectConfig().intervalSeconds).toBe(9)
  })
})

describe('跟进任务过滤', () => {
  it('getPendingFollowUps 只含 pending/in_progress', () => {
    const pending = getPendingFollowUps()
    expect(pending.length).toBeGreaterThan(0)
    for (const fu of pending) expect(['pending', 'in_progress']).toContain(fu.status)

    const completed = followUpStore.getAll().find((fu) => fu.status === 'completed')
    if (completed) {
      expect(getPendingFollowUps().some((fu) => fu.id === completed.id)).toBe(false)
    }
  })

  it('getOverdueFollowUps 只含未完成且 dueDate 已过', () => {
    followUpStore.add({
      id: 'fu-overdue',
      taskId: 'TASK-X',
      taskName: '过期任务',
      assignee: 'usr-9',
      assigneeName: '测试',
      priority: 'high',
      status: 'pending',
      dueDate: Date.now() - 86400000,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      category: 'maintenance',
    })

    const overdue = getOverdueFollowUps()
    expect(overdue.some((fu) => fu.id === 'fu-overdue')).toBe(true)
    for (const fu of overdue) {
      expect(['pending', 'in_progress']).toContain(fu.status)
      expect(fu.dueDate).toBeLessThan(Date.now())
    }
  })

  it('getFollowUpsByPriority 按优先级过滤（含未命中）', () => {
    const critical = getFollowUpsByPriority('critical')
    expect(critical.length).toBeGreaterThan(0)
    for (const fu of critical) expect(fu.priority).toBe('critical')
    expect(getFollowUpsByPriority('low')).toEqual([])
  })

  it('getFollowUpsByAssignee 按负责人过滤（含未命中）', () => {
    const sample = followUpStore.getAll()[0]
    const mine = getFollowUpsByAssignee(sample.assignee)
    expect(mine.length).toBeGreaterThan(0)
    for (const fu of mine) expect(fu.assignee).toBe(sample.assignee)
    expect(getFollowUpsByAssignee('__nobody__')).toEqual([])
  })
})
