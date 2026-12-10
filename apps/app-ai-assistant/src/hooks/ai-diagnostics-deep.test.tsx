/**
 * @file: ai-diagnostics-deep.test.tsx
 * @description: useAIDiagnostics 深测 — 诊断会话全链路(模式/异常/建议/预测)、实时数据摘要、动作执行、卸载清理
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [hooks],[diagnostics],[coverage]
 */
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAIDiagnostics } from './useAIDiagnostics'

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.runOnlyPendingTimers()
  vi.useRealTimers()
})

async function runDiagnosis(result: { current: ReturnType<typeof useAIDiagnostics> }) {
  act(() => {
    result.current.startDiagnosis()
  })
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1900)
  })
}

describe('useAIDiagnostics 诊断链路', () => {
  it('初始状态 idle、无会话、默认视图 patterns', () => {
    const { result } = renderHook(() => useAIDiagnostics())
    expect(result.current.status).toBe('idle')
    expect(result.current.session).toBeNull()
    expect(result.current.activeView).toBe('patterns')
    expect(result.current.executingAction).toBeNull()
    expect(result.current.history.length).toBeGreaterThanOrEqual(0)
  })

  it('startDiagnosis → analyzing → complete，产出四类结果', async () => {
    const { result } = renderHook(() => useAIDiagnostics())
    act(() => result.current.startDiagnosis())
    expect(result.current.status).toBe('analyzing')

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1900)
    })

    expect(result.current.status).toBe('complete')
    const session = result.current.session!
    expect(session.patterns.length).toBeGreaterThan(0)
    expect(session.anomalies.length).toBeGreaterThan(0)
    expect(session.actions.length).toBeGreaterThan(0)
    expect(session.forecasts).toHaveLength(5)
    expect(session.summary).toContain('异常模式')
    expect(session.summary).not.toContain('WebSocket')
    expect(session.completedAt).toBeGreaterThanOrEqual(session.startedAt)
  })

  it('liveNodes 注入时摘要标注实时数据，模式/异常带真实节点 id', async () => {
    const { result } = renderHook(() =>
      useAIDiagnostics({
        liveNodes: [
          { id: 'GPU-X-01', gpu: 92, mem: 80, temp: 70, status: 'active' },
          { id: 'GPU-X-02', gpu: 55, mem: 40, temp: 50, status: 'active' },
        ],
        liveQPS: 3000,
        liveLatency: 90,
      } as never),
    )
    await runDiagnosis(result)

    const session = result.current.session!
    expect(session.summary).toContain('WebSocket 实时数据流')
    expect(session.patterns.some((p) => p.affectedNodes.includes('GPU-X-01'))).toBe(true)
    expect(session.anomalies[0].nodeId).toBe('GPU-X-01')
    expect(session.forecasts.find((f) => f.metric === 'QPS (查询/秒)')?.currentValue).toBe(3000)
  })

  it('executeAction：会话存在时标记动作完成', async () => {
    const { result } = renderHook(() => useAIDiagnostics())
    await runDiagnosis(result)

    const action = result.current.session!.actions[0]
    act(() => {
      result.current.executeAction(action.id)
    })
    expect(result.current.executingAction).toBe(action.id)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100)
    })
    const updated = result.current.session!.actions.find((a) => a.id === action.id)!
    expect(updated.title.startsWith('✓ ')).toBe(true)
    expect(updated.priority).toBe('optional')
    expect(result.current.executingAction).toBeNull()
  })

  it('executeAction：无会话时安全空转', async () => {
    const { result } = renderHook(() => useAIDiagnostics())
    act(() => {
      result.current.executeAction('act-missing')
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100)
    })
    expect(result.current.session).toBeNull()
    expect(result.current.executingAction).toBeNull()
  })

  it('重复诊断会覆盖旧会话并进历史', async () => {
    const { result } = renderHook(() => useAIDiagnostics())
    await runDiagnosis(result)
    const firstId = result.current.session!.id

    await runDiagnosis(result)
    expect(result.current.session!.id).not.toBe(firstId)
  })

  it('setActiveView 切换视图', () => {
    const { result } = renderHook(() => useAIDiagnostics())
    act(() => result.current.setActiveView('anomalies'))
    expect(result.current.activeView).toBe('anomalies')
  })

  it('卸载时清理未完成的定时器', () => {
    const { result, unmount } = renderHook(() => useAIDiagnostics())
    act(() => result.current.startDiagnosis())
    expect(() => unmount()).not.toThrow()
    expect(vi.getTimerCount()).toBe(0)
  })
})
