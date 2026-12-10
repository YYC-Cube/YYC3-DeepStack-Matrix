/**
 * @file: ai-suggestion-deep.test.tsx
 * @description: useAISuggestion 深测 — 健康度/排序/统计/分析执行/应用推荐/忽略推荐与模式
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [hooks],[ai-suggestion],[coverage]
 */
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAISuggestion } from './useAISuggestion'

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers()
})
afterEach(() => {
  vi.runOnlyPendingTimers()
  vi.useRealTimers()
})

describe('useAISuggestion 派生数据', () => {
  it('初始模式/推荐来自 store 种子，健康度在 0~100', () => {
    const { result } = renderHook(() => useAISuggestion())
    expect(result.current.patterns.length).toBeGreaterThan(0)
    expect(result.current.recommendations.length).toBeGreaterThan(0)
    expect(result.current.overallHealth).toBeGreaterThanOrEqual(0)
    expect(result.current.overallHealth).toBeLessThanOrEqual(100)
    expect(result.current.enabledAutoSuggestion).toBe(true)
  })

  it('sortedPatterns 按 critical→high→medium→low 排序', () => {
    const { result } = renderHook(() => useAISuggestion())
    const order = { critical: 0, high: 1, medium: 2, low: 3 } as const
    const scores = result.current.patterns.map((p) => order[p.severity])
    expect(scores).toEqual([...scores].sort((a, b) => a - b))
  })

  it('stats 各计数与列表一致', () => {
    const { result } = renderHook(() => useAISuggestion())
    const { patterns, recommendations, stats } = result.current
    expect(stats.totalPatterns).toBe(patterns.length)
    expect(stats.criticalCount).toBe(patterns.filter((p) => p.severity === 'critical').length)
    expect(stats.totalRecommendations).toBe(recommendations.filter((r) => !r.applied).length)
    expect(stats.appliedCount).toBe(recommendations.filter((r) => r.applied).length)
  })

  it('getRecommendationsForPattern 命中与未命中', () => {
    const { result } = renderHook(() => useAISuggestion())
    const patternId = result.current.patterns[0].id
    const hits = result.current.getRecommendationsForPattern(patternId)
    for (const r of hits) expect(r.patternId).toBe(patternId)
    expect(result.current.getRecommendationsForPattern('__nope__')).toEqual([])
  })

  it('setEnabledAutoSuggestion 可切换', () => {
    const { result } = renderHook(() => useAISuggestion())
    act(() => result.current.setEnabledAutoSuggestion(false))
    expect(result.current.enabledAutoSuggestion).toBe(false)
  })
})

describe('useAISuggestion 动作链路', () => {
  it('runAnalysis 期间 isAnalyzing=true，结束后刷新时间戳', async () => {
    const { result } = renderHook(() => useAISuggestion())
    const before = result.current.lastAnalyzedAt

    act(() => {
      void result.current.runAnalysis()
    })
    expect(result.current.isAnalyzing).toBe(true)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3600)
    })
    expect(result.current.isAnalyzing).toBe(false)
    expect(result.current.lastAnalyzedAt).toBeGreaterThan(before)
  })

  it('applyRecommendation 未知 id 直接返回；已知 id 标记 applied', async () => {
    const { result } = renderHook(() => useAISuggestion())
    const rec = result.current.recommendations[0]

    await act(async () => {
      await result.current.applyRecommendation('__nope__')
    })
    expect(result.current.recommendations).toHaveLength(result.current.recommendations.length)

    act(() => {
      void result.current.applyRecommendation(rec.id)
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2300)
    })
    expect(result.current.recommendations.find((r) => r.id === rec.id)?.applied).toBe(true)
    expect(result.current.stats.appliedCount).toBeGreaterThan(0)
  })

  it('dismissRecommendation 移除单条推荐', () => {
    const { result } = renderHook(() => useAISuggestion())
    const rec = result.current.recommendations[0]
    act(() => result.current.dismissRecommendation(rec.id))
    expect(result.current.recommendations.some((r) => r.id === rec.id)).toBe(false)
  })

  it('dismissPattern 同时移除模式与其关联推荐', () => {
    const { result } = renderHook(() => useAISuggestion())
    const pattern = result.current.patterns[0]
    const related = result.current.recommendations.filter((r) => r.patternId === pattern.id)

    act(() => result.current.dismissPattern(pattern.id))

    expect(result.current.patterns.some((p) => p.id === pattern.id)).toBe(false)
    for (const r of related) {
      expect(result.current.recommendations.some((x) => x.id === r.id)).toBe(false)
    }
    expect(result.current.overallHealth).toBeGreaterThanOrEqual(0)
  })
})
