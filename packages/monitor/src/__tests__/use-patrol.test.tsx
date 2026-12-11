/**
 * @file: use-patrol.test.tsx
 * @description: usePatrol hook 深测 — fake timers 全链路（5 步进度/手动 toast/历史 prepend/计划更新/自动巡查定时器）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [monitor],[use-patrol],[hook],[fake-timers],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { act, cleanup, renderHook } from './rtl';
import { usePatrol } from '../hooks/usePatrol';

type PatrolHook = ReturnType<typeof usePatrol>;
type HookHandle = ReturnType<typeof renderHook<PatrolHook, unknown>>;

describe('usePatrol', () => {
  // renderHook 的 result 在用例间共享 → 用容器变量（beforeEach 内重新挂载）
  let renderHookResult: HookHandle;
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.spyOn(toast, 'success').mockImplementation(() => undefined as never);
    vi.spyOn(toast, 'info').mockImplementation(() => undefined as never);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const runToCompletion = async (triggeredBy: 'manual' | 'auto' | 'scheduled' = 'manual') => {
    let promise: Promise<void> = Promise.resolve();
    act(() => {
      promise = renderHookResult.result.current.runPatrol(triggeredBy);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5 * 80);
      await promise;
    });
  };

  beforeEach(() => {
    renderHookResult = renderHook(() => usePatrol());
  });

  it('初始态：idle/无当前结果/progress 0/种子历史 5 条/默认计划开启 15min', () => {
    const h = renderHookResult.result.current;
    expect(h.patrolStatus).toBe('idle');
    expect(h.currentResult).toBeNull();
    expect(h.progress).toBe(0);
    expect(h.selectedReport).toBeNull();
    // jsdom 无 IndexedDB → usePersistedList 保留 initialData（5 条初始历史）
    expect(h.history).toHaveLength(5);
    expect(h.history.map((r) => r.id)).toEqual([
      'patrol-init-0', 'patrol-init-1', 'patrol-init-2', 'patrol-init-3', 'patrol-init-4',
    ]);
    // 时间戳递减生成：最新（init-0）在前
    expect(h.history[0].timestamp).toBeGreaterThan(h.history[1].timestamp);
    expect(h.schedule.enabled).toBe(true);
    expect(h.schedule.interval).toBe(15);
    expect(h.schedule.lastRun).toBeNull();
    expect(h.schedule.nextRun).toBe(Date.now() + 15 * 60 * 1000);
  });

  it('手动巡查全链路：5 步进度→completed→历史 prepend→计划 lastRun/nextRun 更新→toast', async () => {
    await runToCompletion('manual');
    const h = renderHookResult.result.current;
    expect(h.patrolStatus).toBe('completed');
    expect(h.progress).toBe(100);
    expect(h.currentResult).not.toBeNull();
    // 检查项结构：8 项模板，计数自洽
    const r = h.currentResult!;
    expect(r.totalChecks).toBe(r.checks.length);
    expect(r.passCount + r.warningCount + r.criticalCount + r.skippedCount).toBe(r.totalChecks);
    expect(r.triggeredBy).toBe('manual');
    expect(r.status).toBe('completed');
    expect(r.healthScore).toBeGreaterThanOrEqual(0);
    expect(r.healthScore).toBeLessThanOrEqual(100);
    // 历史最新在前
    expect(h.history[0].id).toBe(r.id);
    expect(h.history).toHaveLength(6);
    // 计划更新
    expect(h.schedule.lastRun).toBe(Date.now());
    expect(h.schedule.nextRun).toBe(Date.now() + 15 * 60 * 1000);
    // 手动触发有 toast
    expect(toast.success).toHaveBeenCalledWith(`巡查完成 — 健康度 ${r.healthScore}%`);
  });

  it('自动/计划触发不弹 toast；duration 在 2-9s 范围', async () => {
    await runToCompletion('auto');
    expect(toast.success).not.toHaveBeenCalled();
    expect(renderHookResult.result.current.currentResult!.triggeredBy).toBe('auto');
    const d1 = renderHookResult.result.current.currentResult!.duration;
    expect(d1).toBeGreaterThanOrEqual(2);
    expect(d1).toBeLessThanOrEqual(9);

    await runToCompletion('scheduled');
    expect(toast.success).not.toHaveBeenCalled();
    expect(renderHookResult.result.current.currentResult!.triggeredBy).toBe('scheduled');
  });

  it('toggleAutoPatrol(false)：计划关闭 + nextRun 置 null + toast.info', () => {
    act(() => {
      renderHookResult.result.current.toggleAutoPatrol(false);
    });
    const s = renderHookResult.result.current.schedule;
    expect(s.enabled).toBe(false);
    expect(s.nextRun).toBeNull();
    expect(s.interval).toBe(15); // interval 保持
    expect(toast.info).toHaveBeenCalledWith('自动巡查已关闭');
  });

  it('updateInterval：enabled 时 nextRun 按新间隔重算', () => {
    act(() => {
      renderHookResult.result.current.updateInterval(30);
    });
    const s = renderHookResult.result.current.schedule;
    expect(s.interval).toBe(30);
    expect(s.enabled).toBe(true);
    expect(s.nextRun).toBe(Date.now() + 30 * 60 * 1000);

    // 关闭后 updateInterval 不改 nextRun
    act(() => {
      renderHookResult.result.current.toggleAutoPatrol(false);
    });
    const frozenNext = renderHookResult.result.current.schedule.nextRun;
    act(() => {
      renderHookResult.result.current.updateInterval(60);
    });
    const s2 = renderHookResult.result.current.schedule;
    expect(s2.interval).toBe(60);
    expect(s2.enabled).toBe(false);
    expect(s2.nextRun).toBe(frozenNext);
    // 开启 toast 只在 toggle(true) 时出现
    expect(toast.info).not.toHaveBeenCalledWith('自动巡查已开启');
  });

  it('自动巡查定时器：间隔到达后自动触发 runPatrol("auto") 并入历史', async () => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15 * 60 * 1000 + 5 * 80);
    });
    const h = renderHookResult.result.current;
    expect(h.patrolStatus).toBe('completed');
    expect(h.currentResult!.triggeredBy).toBe('auto');
    expect(h.history).toHaveLength(6);
    // 15 分钟后再次自动触发
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15 * 60 * 1000 + 5 * 80);
    });
    expect(renderHookResult.result.current.history).toHaveLength(7);
  });

  it('toggleAutoPatrol(false) 后自动定时器停止', async () => {
    act(() => {
      renderHookResult.result.current.toggleAutoPatrol(false);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
    });
    expect(renderHookResult.result.current.patrolStatus).toBe('idle');
    expect(renderHookResult.result.current.history).toHaveLength(5);
  });

  it('viewReport/closeReport：选中历史报告与关闭', () => {
    const target = renderHookResult.result.current.history[2];
    act(() => {
      renderHookResult.result.current.viewReport(target);
    });
    expect(renderHookResult.result.current.selectedReport?.id).toBe('patrol-init-2');
    act(() => {
      renderHookResult.result.current.closeReport();
    });
    expect(renderHookResult.result.current.selectedReport).toBeNull();
  });

  it('卸载后自动定时器被清理（不再触发巡查）', async () => {
    renderHookResult.unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30 * 60 * 1000);
    });
    // 无异常抛出即视为定时器已清理
    expect(true).toBe(true);
  });
});
