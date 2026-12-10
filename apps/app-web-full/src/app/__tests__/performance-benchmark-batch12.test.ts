/**
 * @file: performance-benchmark-batch12.test.ts
 * @description: 批次 12 — PerformanceBenchmark 六类基准/报告聚合/建议分支（16 分支，收口分支门禁）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [lib],[benchmark],[coverage]
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PerformanceBenchmark, createPerformanceBenchmark } from '../lib/performance-benchmark'

afterEach(() => {
  vi.restoreAllMocks()
  delete (performance as unknown as Record<string, unknown>).memory
})

describe('PerformanceBenchmark 全量基准', () => {
  it('runAllBenchmarks：6 套件 18 指标，报告聚合分类与耗时', async () => {
    const bench = new PerformanceBenchmark({ api: { maxResponseTime: 500, minThroughput: 0, maxErrorRate: 100 } })
    const report = await bench.runAllBenchmarks()

    expect(report.suites).toHaveLength(6)
    expect(report.summary.total).toBe(18)
    expect(report.summary.passed + report.summary.failed).toBe(18)
    expect(report.summary.passRate).toBeGreaterThanOrEqual(0)
    expect(report.summary.passRate).toBeLessThanOrEqual(100)
    expect(report.summary.averageDuration).toBeGreaterThanOrEqual(0)
    expect(report.summary.categories.cpu.total).toBe(3)
    expect(report.summary.categories.memory.total).toBe(3)
    expect(report.summary.categories.io.total).toBe(3)
    expect(report.summary.categories.network.total).toBe(2)
    expect(report.summary.categories.render.total).toBe(4)
    expect(report.summary.categories.api.total).toBe(3)
    expect(report.generatedAt).toMatch(/T/)
  })

  it('全指标失败：每条建议分支均出现（CPU/内存/IO/网络/渲染/API）', async () => {
    const bench = new PerformanceBenchmark({
      cpu: { maxUsage: 0, maxLoadAverage: 0 },
      memory: { maxUsage: 0, maxHeapUsed: 0, maxLeakRate: 0 },
      io: { maxReadLatency: 0, maxWriteLatency: 0, minThroughput: Number.MAX_SAFE_INTEGER },
      network: { maxLatency: 0, minBandwidth: Number.MAX_SAFE_INTEGER, maxErrorRate: 0 },
      render: { maxFcp: 0, maxLcp: 0, maxFid: 0, maxCls: 0 },
      api: { maxResponseTime: 0, minThroughput: Number.MAX_SAFE_INTEGER, maxErrorRate: 0 },
    })
    const report = await bench.runAllBenchmarks()
    // GC 暂停与 Compute Score 阈值写死（50ms/1000ops），随机实现下可能通过 → 至少 16 失败
    expect(report.summary.failed).toBeGreaterThanOrEqual(16)
    expect(report.summary.passRate).toBeLessThanOrEqual(20)
    const joined = report.recommendations.join('\n')
    expect(joined).toContain('优化 CPU 密集型任务')
    expect(joined).toContain('检查内存泄漏')
    expect(joined).toContain('优化存储访问模式')
    expect(joined).toContain('使用 CDN')
    expect(joined).toContain('优化关键渲染路径')
    expect(joined).toContain('优化数据库查询')
  })

  it('空套件报告：passRate/平均耗时为 0；getSuites/clearSuites', async () => {
    const bench = new PerformanceBenchmark()
    const empty = bench.generateReport()
    expect(empty.summary.total).toBe(0)
    expect(empty.summary.passRate).toBe(0)
    expect(empty.summary.averageDuration).toBe(0)
    expect(empty.recommendations).toEqual([])

    await bench.runCPUBenchmark()
    expect(bench.getSuites()).toHaveLength(1)
    bench.clearSuites()
    expect(bench.getSuites()).toEqual([])
  })

  it('单套件可独立运行；阈值覆盖生效', async () => {
    const strict = new PerformanceBenchmark({ cpu: { maxUsage: 0, maxLoadAverage: 0 } })
    const cpu = await strict.runCPUBenchmark()
    expect(cpu.category).toBe('cpu')
    expect(cpu.metrics.some((m) => m.name === 'CPU Usage' && !m.passed)).toBe(true)

    const bench = new PerformanceBenchmark({ io: { minThroughput: 0, maxReadLatency: 1000, maxWriteLatency: 1000 } })
    expect((await bench.runMemoryBenchmark()).category).toBe('memory')
    expect((await bench.runIOBenchmark()).category).toBe('io')
    expect((await bench.runNetworkBenchmark()).category).toBe('network')
    expect((await bench.runRenderBenchmark()).category).toBe('render')
    expect((await bench.runAPIBenchmark()).category).toBe('api')
  })

  it('performance.memory 存在时走真实堆分支；paint 条目存在时取真实 FCP/LCP', async () => {
    Object.defineProperty(performance, 'memory', {
      configurable: true,
      value: { totalJSHeapSize: 2_000_000, usedJSHeapSize: 1_000_000, jsHeapSizeLimit: 4_000_000 },
    })
    const entriesSpy = vi.spyOn(performance, 'getEntriesByType').mockImplementation((type: string) => {
      if (type === 'paint') {
        return [{ name: 'first-contentful-paint', startTime: 123 } as PerformanceEntry]
      }
      if (type === 'largest-contentful-paint') {
        return [{ startTime: 456 } as PerformanceEntry]
      }
      return []
    })

    const bench = new PerformanceBenchmark({
      memory: { maxUsage: 100, maxHeapUsed: Number.MAX_SAFE_INTEGER, maxLeakRate: 0 },
      render: { maxFcp: 10_000, maxLcp: 10_000, maxFid: 10_000, maxCls: 1 },
      api: { maxResponseTime: 10_000, minThroughput: 0, maxErrorRate: 100 },
    })
    const memorySuite = await bench.runMemoryBenchmark()
    const usageMetric = memorySuite.metrics.find((m) => m.name === 'Memory Usage')!
    expect((usageMetric.metadata as { usedPercent: number }).usedPercent).toBeCloseTo(25, 5)

    const renderSuite = await bench.runRenderBenchmark()
    expect(renderSuite.metrics.find((m) => m.name === 'First Contentful Paint')?.value).toBe(123)
    expect(renderSuite.metrics.find((m) => m.name === 'Largest Contentful Paint')?.value).toBe(456)
    entriesSpy.mockRestore()
  })

  it('无 performance.memory / 无 paint 条目 → 回退分支', async () => {
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([])
    const bench = new PerformanceBenchmark({
      memory: { maxUsage: 100, maxHeapUsed: Number.MAX_SAFE_INTEGER, maxLeakRate: 0 },
      render: { maxFcp: 10_000, maxLcp: 10_000, maxFid: 10_000, maxCls: 1 },
    })
    const memorySuite = await bench.runMemoryBenchmark()
    const usageMetric = memorySuite.metrics.find((m) => m.name === 'Memory Usage')!
    expect((usageMetric.metadata as { usedPercent: number }).usedPercent).toBe(50)

    const renderSuite = await bench.runRenderBenchmark()
    expect(renderSuite.metrics.find((m) => m.name === 'First Contentful Paint')?.passed).toBe(true)
  })

  it('工厂函数创建独立实例', () => {
    const a = createPerformanceBenchmark()
    const b = createPerformanceBenchmark()
    expect(a).not.toBe(b)
  })
})
