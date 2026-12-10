/**
 * @file: performance-monitor-batch9.test.ts
 * @description: 批次 9 — PerformanceMonitor 采集/快照/阈值告警/评分/持久化（38 分支）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [lib],[performance],[coverage]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  PerformanceMonitor,
  createPerformanceMonitor,
  getPerformanceMonitor,
} from '../lib/performance-monitor'

type PerfStub = {
  now: () => number
  memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number }
  getEntriesByType: (type: string) => unknown[]
  getEntriesByName: (name: string) => unknown[]
}

function stubPerformance(overrides: Partial<PerfStub> = {}): PerfStub {
  const perf: PerfStub = {
    now: () => 1000,
    getEntriesByType: () => [],
    getEntriesByName: () => [],
    ...overrides,
  }
  vi.stubGlobal('performance', perf)
  return perf
}

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('requestAnimationFrame', vi.fn())
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('PerformanceMonitor 生命周期', () => {
  it('start 幂等；stop 后采集与快照不再触发', async () => {
    vi.useFakeTimers()
    stubPerformance()
    const monitor = new PerformanceMonitor({ persistenceEnabled: false, collectIntervalMs: 10, snapshotIntervalMs: 20 })
    monitor.start()
    monitor.start()
    await vi.advanceTimersByTimeAsync(20)
    const historyAfterStart = monitor.getHistory().length
    expect(historyAfterStart).toBeGreaterThan(0)
    expect(monitor.getSnapshots().length).toBeGreaterThan(0)

    monitor.stop()
    await vi.advanceTimersByTimeAsync(100)
    expect(monitor.getHistory().length).toBe(historyAfterStart)
  })

  it('采集定时器：写入历史、触发指标监听（监听器抛错被隔离）', async () => {
    vi.useFakeTimers()
    stubPerformance()
    const monitor = new PerformanceMonitor({ persistenceEnabled: false, collectIntervalMs: 100 })
    const seen: number[] = []
    monitor.onMetrics(() => {
      throw new Error('listener boom')
    })
    monitor.onMetrics((m) => seen.push(m.timestamp))
    monitor.start()
    await vi.advanceTimersByTimeAsync(100)
    expect(seen).toHaveLength(1)
    expect(monitor.getHistory()).toHaveLength(1)
    monitor.stop()
  })

  it('快照定时器自动创建快照', async () => {
    vi.useFakeTimers()
    stubPerformance()
    const monitor = new PerformanceMonitor({ persistenceEnabled: false, snapshotIntervalMs: 200, collectIntervalMs: 10_000 })
    monitor.start()
    await vi.advanceTimersByTimeAsync(200)
    expect(monitor.getSnapshots()).toHaveLength(1)
    monitor.stop()
  })
})

describe('PerformanceMonitor 指标与快照', () => {
  it('getCurrentMetrics：无 performance.memory → 零值；无导航条目 → 零值', () => {
    stubPerformance()
    const monitor = new PerformanceMonitor({ persistenceEnabled: false })
    const metrics = monitor.getCurrentMetrics()
    expect(metrics.memory).toEqual({ usedJSHeapSize: 0, totalJSHeapSize: 0, jsHeapSizeLimit: 0, usagePercentage: 0 })
    expect(metrics.timing.timeToInteractive).toBe(0)
    expect(metrics.resources).toEqual([])
    expect(metrics.network.latency).toBe(0)
    expect(metrics.network.bandwidth).toBe(0)
    expect(metrics.custom).toEqual({})
  })

  it('getCurrentMetrics：有 memory/导航/资源条目 → 计算百分比与延迟', () => {
    stubPerformance({
      memory: { usedJSHeapSize: 90, totalJSHeapSize: 100, jsHeapSizeLimit: 100 },
      getEntriesByType: (type) => {
        if (type === 'navigation') {
          return [{ startTime: 100, domContentLoadedEventEnd: 200, loadEventEnd: 400, domInteractive: 5100 }]
        }
        if (type === 'resource') {
          return [
            { name: 'a.js', initiatorType: 'script', transferSize: 1000, duration: 200, startTime: 10 },
            { name: 'b.css', initiatorType: 'link', transferSize: 0, duration: 100, startTime: 20 },
          ]
        }
        return []
      },
      getEntriesByName: (name) => [{ startTime: name === 'first-paint' ? 50 : 120 }],
    })
    const metrics = new PerformanceMonitor({ persistenceEnabled: false }).getCurrentMetrics()
    expect(metrics.memory.usagePercentage).toBe(90)
    expect(metrics.timing.domContentLoaded).toBe(100)
    expect(metrics.timing.loadComplete).toBe(300)
    expect(metrics.timing.firstPaint).toBe(50)
    expect(metrics.timing.firstContentfulPaint).toBe(120)
    expect(metrics.timing.timeToInteractive).toBe(5000)
    expect(metrics.resources).toHaveLength(2)
    expect(metrics.resources[1].size).toBe(0)
    expect(metrics.network.latency).toBe(150)
    expect(metrics.network.bandwidth).toBeGreaterThan(0)
  })

  it('getHistory/getSnapshots/getAlerts 支持 limit 与全量', async () => {
    stubPerformance()
    const monitor = new PerformanceMonitor({ persistenceEnabled: false })
    monitor.createSnapshot()
    monitor.createSnapshot()
    expect(monitor.getSnapshots()).toHaveLength(2)
    expect(monitor.getSnapshots(1)).toHaveLength(1)
    expect(monitor.getHistory()).toEqual([])
    expect(monitor.getHistory(5)).toEqual([])
    expect(monitor.getAlerts()).toEqual([])
    expect(monitor.getAlerts(3)).toEqual([])
  })

  it('createSnapshot 超上限裁剪；addCustomMetric 写入历史', () => {
    stubPerformance()
    const monitor = new PerformanceMonitor({ persistenceEnabled: false, maxSnapshots: 2, maxAlerts: 2 })
    monitor.createSnapshot()
    monitor.createSnapshot()
    const third = monitor.createSnapshot()
    expect(monitor.getSnapshots()).toHaveLength(2)
    expect(monitor.getSnapshots()[1].id).toBe(third.id)
    expect(third.duration).toBe(60000)
    expect(third.score).toBe(100)

    monitor.addCustomMetric('boot', 42)
    const history = monitor.getHistory()
    expect(history.at(-1)?.custom.boot).toBe(42)
  })
})

describe('PerformanceMonitor 阈值/告警/评分', () => {
  it('阈值命中：warning 与 critical 分级；非数值路径跳过', () => {
    stubPerformance({ getEntriesByType: (type) => (type === 'navigation' ? [{ startTime: 0, domContentLoadedEventEnd: 0, loadEventEnd: 0, domInteractive: 6000 }] : []) })
    const monitor = new PerformanceMonitor({ persistenceEnabled: false })
    monitor.updateThresholds([
      { metric: 'timing.timeToInteractive', warning: 3000, critical: 5000 },
      { metric: 'nope.path', warning: 1, critical: 2 },
      { metric: 'memory', warning: 1, critical: 2 },
    ])
    const snapshot = monitor.createSnapshot()
    expect(snapshot.alerts).toHaveLength(1)
    expect(snapshot.alerts[0].level).toBe('critical')
    expect(snapshot.alerts[0].metric).toBe('timing.timeToInteractive')
  })

  it('告警监听：采集定时器累积告警、退订与抛错隔离、maxAlerts 裁剪', async () => {
    vi.useFakeTimers()
    stubPerformance()
    const monitor = new PerformanceMonitor({ persistenceEnabled: false, maxAlerts: 2, collectIntervalMs: 10, snapshotIntervalMs: 10_000 })
    monitor.updateThresholds([{ metric: 'fps', warning: 0, critical: 1000 }])
    const received: string[] = []
    const offThrow = monitor.onAlert(() => {
      throw new Error('alert listener boom')
    })
    const off = monitor.onAlert((a) => received.push(a.level))
    monitor.start()
    await vi.advanceTimersByTimeAsync(30)
    monitor.stop()
    expect(received.length).toBeGreaterThanOrEqual(2)
    expect(monitor.getAlerts()).toHaveLength(2)
    off()
    offThrow()
  })

  it('评分：低 FPS/高内存/慢 TTI/高延迟逐级扣分，下限 0', () => {
    stubPerformance({
      memory: { usedJSHeapSize: 99, totalJSHeapSize: 100, jsHeapSizeLimit: 100 },
      getEntriesByType: (type) => {
        if (type === 'navigation') {
          return [{ startTime: 0, domContentLoadedEventEnd: 0, loadEventEnd: 0, domInteractive: 9000 }]
        }
        if (type === 'resource') {
          return [{ name: 'x', initiatorType: 'fetch', transferSize: 10, duration: 900, startTime: 0 }]
        }
        return []
      },
    })
    const monitor = new PerformanceMonitor({ persistenceEnabled: false })
    const score = monitor.getScore()
    expect(score).toBeGreaterThanOrEqual(0)
    expect(score).toBeLessThan(60)

    stubPerformance()
    expect(new PerformanceMonitor({ persistenceEnabled: false }).getScore()).toBe(100)
  })

  it('generateReport：四项建议 + critical 紧急建议 + 最近告警/快照', async () => {
    vi.useFakeTimers()
    stubPerformance({
      memory: { usedJSHeapSize: 90, totalJSHeapSize: 100, jsHeapSizeLimit: 100 },
      getEntriesByType: (type) => {
        if (type === 'navigation') {
          return [{ startTime: 0, domContentLoadedEventEnd: 0, loadEventEnd: 0, domInteractive: 4000 }]
        }
        if (type === 'resource') {
          return [{ name: 'x', initiatorType: 'fetch', transferSize: 100, duration: 300, startTime: 0 }]
        }
        return []
      },
    })
    const monitor = new PerformanceMonitor({ persistenceEnabled: false })
    monitor.updateThresholds([
      { metric: 'timing.timeToInteractive', warning: 1000, critical: 2000 },
      { metric: 'network.latency', warning: 100, critical: 200 },
    ])
    monitor.createSnapshot()
    monitor.createSnapshot()
    // 告警累积发生在采集定时器路径（createSnapshot 只入快照，不写告警池）
    monitor.start()
    await vi.advanceTimersByTimeAsync(1100)
    monitor.stop()
    const report = monitor.generateReport()
    expect(report.recommendations.some((r) => r.includes('内存使用率过高'))).toBe(true)
    expect(report.recommendations.some((r) => r.includes('交互时间过长'))).toBe(true)
    expect(report.recommendations.some((r) => r.includes('网络延迟较高'))).toBe(true)
    expect(report.recommendations.some((r) => r.startsWith('[紧急]'))).toBe(true)
    expect(report.alerts.length).toBeGreaterThan(0)
    expect(report.snapshots.length).toBeGreaterThan(0)
    expect(report.timestamp).toBeTypeOf('number')
  })

  it('低 FPS 阈值：快照内按 warning 分级', () => {
    stubPerformance()
    const monitor = new PerformanceMonitor({ persistenceEnabled: false })
    monitor.updateThresholds([{ metric: 'fps', warning: 55, critical: 120 }])
    const snapshot = monitor.createSnapshot()
    expect(snapshot.alerts[0].level).toBe('warning')
  })
})

describe('PerformanceMonitor 持久化', () => {
  it('快照持久化并从 storage 恢复；坏 JSON 忽略', () => {
    stubPerformance()
    const monitor = new PerformanceMonitor()
    const snapshot = monitor.createSnapshot()
    expect(localStorage.getItem('yyc3_performance_monitor')).toContain(snapshot.id)

    const restored = new PerformanceMonitor()
    expect(restored.getSnapshots().length).toBe(1)

    localStorage.setItem('yyc3_performance_monitor', 'broken{')
    expect(new PerformanceMonitor().getSnapshots()).toEqual([])
  })

  it('persistenceEnabled=false 不读写 storage', () => {
    stubPerformance()
    const monitor = new PerformanceMonitor({ persistenceEnabled: false })
    monitor.createSnapshot()
    expect(localStorage.getItem('yyc3_performance_monitor')).toBeNull()
  })

  it('saveToStorage 异常被吞掉', () => {
    stubPerformance()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    const monitor = new PerformanceMonitor()
    expect(() => monitor.createSnapshot()).not.toThrow()
  })

  it('clearHistory 清空指标与告警', () => {
    stubPerformance()
    const monitor = new PerformanceMonitor({ persistenceEnabled: false })
    monitor.addCustomMetric('x', 1)
    monitor.clearHistory()
    expect(monitor.getHistory()).toEqual([])
    expect(monitor.getAlerts()).toEqual([])
  })

  it('工厂函数：create 每次新实例；get 返回单例', () => {
    const a = createPerformanceMonitor({ persistenceEnabled: false })
    const b = createPerformanceMonitor({ persistenceEnabled: false })
    expect(a).not.toBe(b)

    const s1 = getPerformanceMonitor({ persistenceEnabled: false })
    const s2 = getPerformanceMonitor()
    expect(s1).toBe(s2)
  })
})
