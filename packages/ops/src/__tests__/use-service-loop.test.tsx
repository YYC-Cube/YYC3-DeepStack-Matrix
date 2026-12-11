/**
 * @file: use-service-loop.test.tsx
 * @description: useServiceLoop hook 深测 — 六阶段流水线全链路（fake timers）/中止 ABORTED 分支/运行历史统计/清空
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ops],[use-service-loop],[hook],[fake-timers],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from './rtl';
import { toast } from 'sonner';
import { DATA_FLOW_EDGES, STAGE_META, useServiceLoop } from '../hooks/useServiceLoop';

function probeHook<T>(useHook: () => T): { current: T } {
  const ref: { current: T } = { current: undefined as unknown as T };
  function Probe() {
    ref.current = useHook();
    return null;
  }
  render(<Probe />);
  return ref;
}

beforeEach(() => {
  cleanup();
  localStorage.clear();
  vi.useFakeTimers();
  vi.spyOn(Math, 'random').mockReturnValue(0.5); // 每阶段延时 = 800 + 0.5*1200 = 1400ms
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** 驱动一次完整六阶段运行（6 × 1400ms + 余量） */
async function runToCompletion(h: { current: ReturnType<typeof useServiceLoop> }, trigger?: 'manual' | 'auto' | 'alert') {
  let promise!: Promise<void>;
  act(() => { promise = h.current.startLoop(trigger); });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1400 * 6 + 500);
    await promise;
  });
}

describe('useServiceLoop', () => {
  it('静态元信息：6 阶段 / 4 数据流节点 / 6 条边', () => {
    const h = probeHook(useServiceLoop);
    expect(h.current.stageMeta).toBe(STAGE_META);
    expect(STAGE_META.map((s) => s.key)).toEqual([
      'monitor', 'analyze', 'decide', 'execute', 'verify', 'optimize',
    ]);
    expect(h.current.dataFlowNodes).toHaveLength(4);
    expect(h.current.dataFlowEdges).toBe(DATA_FLOW_EDGES);
    expect(DATA_FLOW_EDGES).toHaveLength(6);
    expect(h.current.currentRun).toBeNull();
    expect(h.current.currentStageIndex).toBe(-1);
    expect(h.current.isRunning).toBe(false);
    expect(h.current.autoMode).toBe(false);
    expect(h.current.stats).toEqual({ totalRuns: 0, successRuns: 0, errorRuns: 0, avgDuration: 0 });
  });

  it('完整闭环：六阶段依次 completed（含 summary/details/metrics），历史 +1，统计更新', async () => {
    const infoSpy = vi.spyOn(toast, 'info');
    const successSpy = vi.spyOn(toast, 'success');
    const h = probeHook(useServiceLoop);
    await act(async () => {}); // 冲刷 IDB 加载 effect

    await runToCompletion(h, 'manual');

    const run = h.current.currentRun!;
    expect(run.overallStatus).toBe('completed');
    expect(run.trigger).toBe('manual');
    expect(run.completedAt).not.toBeNull();
    expect(run.stages.map((s) => s.status)).toEqual(Array(6).fill('completed'));
    expect(run.stages[0].summary).toContain('采集 13 个节点数据');
    expect(run.stages[0].metrics).toEqual({ nodes_scanned: 13, anomalies: 2, data_points: 1560 });
    expect(run.stages[5].details.length).toBeGreaterThan(0);
    // 每阶段 duration > 0
    expect(run.stages.every((s) => (s.duration ?? 0) > 0)).toBe(true);

    expect(h.current.isRunning).toBe(false);
    expect(h.current.history).toHaveLength(1);
    expect(h.current.stats.totalRuns).toBe(1);
    expect(h.current.stats.successRuns).toBe(1);
    expect(h.current.stats.avgDuration).toBeGreaterThan(0);
    expect(infoSpy).toHaveBeenCalledWith('🔄 闭环流程已启动', { description: '触发方式: 手动' });
    expect(successSpy).toHaveBeenCalledWith('✅ 闭环流程完成', expect.objectContaining({ description: expect.stringContaining('s') }));
  });

  it('运行中重复 startLoop 被拒绝（isRunning 防重入）', async () => {
    const h = probeHook(useServiceLoop);
    let promise!: Promise<void>;
    act(() => { promise = h.current.startLoop('manual'); });
    // 第 1 阶段进行中
    await act(async () => { await vi.advanceTimersByTimeAsync(700); });
    expect(h.current.isRunning).toBe(true);

    let second!: Promise<void>;
    act(() => { second = h.current.startLoop('auto'); }); // 应立即 return
    await act(async () => { await second; });
    expect(h.current.history).toHaveLength(0);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1400 * 6);
      await promise;
    });
    expect(h.current.history).toHaveLength(1); // 只有第一次运行入历史
  });

  it('中止：中途 abort → ABORTED 分支 → overallStatus=error 且不入历史', async () => {
    const infoSpy = vi.spyOn(toast, 'info');
    const h = probeHook(useServiceLoop);
    await act(async () => {});

    let promise!: Promise<void>;
    act(() => { promise = h.current.startLoop('manual'); });
    // 第 1 阶段延时中途设置中止标记
    await act(async () => { await vi.advanceTimersByTimeAsync(700); });
    act(() => { h.current.abortLoop(); });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1400 * 6);
      await promise;
    });

    expect(h.current.currentRun!.overallStatus).toBe('error');
    expect(h.current.currentRun!.completedAt).not.toBeNull();
    expect(h.current.isRunning).toBe(false);
    expect(infoSpy).toHaveBeenCalledWith('闭环流程已中止');
    expect(h.current.history).toHaveLength(0); // 中止不写历史
    expect(h.current.stats.totalRuns).toBe(0);
  });

  it('currentStageIndex 跟随阶段推进；trigger=alert 的 toast 文案', async () => {
    const h = probeHook(useServiceLoop);
    let promise!: Promise<void>;
    act(() => { promise = h.current.startLoop('alert'); });
    expect(h.current.currentStageIndex).toBe(0);
    expect(h.current.currentRun!.id).toMatch(/^loop-\d+-\d+$/);

    await act(async () => { await vi.advanceTimersByTimeAsync(1400); });
    expect(h.current.currentStageIndex).toBe(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1400 * 5 + 500);
      await promise;
    });
    expect(h.current.currentStageIndex).toBe(5);
    // alert trigger 文案
    expect(h.current.history[0].trigger).toBe('alert');
  });

  it('setAutoMode 开关 + clearHistory 清空并 toast', async () => {
    const infoSpy = vi.spyOn(toast, 'info');
    const h = probeHook(useServiceLoop);
    await runToCompletion(h);
    expect(h.current.history).toHaveLength(1);

    act(() => { h.current.setAutoMode(true); });
    expect(h.current.autoMode).toBe(true);
    act(() => { h.current.setAutoMode(false); });
    expect(h.current.autoMode).toBe(false);

    act(() => { h.current.clearHistory(); });
    expect(h.current.history).toHaveLength(0);
    expect(infoSpy).toHaveBeenCalledWith('历史记录已清空');
  });

  it('stats.avgDuration 等于单次运行耗时（fake Date 下 = 6 × 1400ms）', async () => {
    const h = probeHook(useServiceLoop);
    await runToCompletion(h);
    const stats = h.current.stats;
    const run = h.current.history[0];
    expect(stats.avgDuration).toBe(Math.round((run.completedAt! - run.startedAt) || 0));
    expect(stats.errorRuns).toBe(0);
  });
});
