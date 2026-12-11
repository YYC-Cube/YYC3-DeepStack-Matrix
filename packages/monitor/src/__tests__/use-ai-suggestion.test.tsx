/**
 * @file: use-ai-suggestion.test.tsx
 * @description: useAISuggestion hook 深测 — zustand 单例 slice setState 重置种子/健康度权重与钳制/排序/stats/动作分发/fake timers 异步链路
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [monitor],[use-ai-suggestion],[hook],[zustand],[fake-timers],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { act, cleanup, renderHook } from './rtl';
import { useAISuggestion } from '../hooks/useAISuggestion';
import { useAISuggestionSlice } from '@yyc3-deepstack/store/ai-suggestion-slice';
import type { AIRecommendation, DetectedPattern } from '@yyc3-deepstack/core/types';

const pat = (id: string, severity: DetectedPattern['severity']): DetectedPattern => ({
  id,
  type: 'latency_spike',
  severity,
  title: `模式 ${id}`,
  description: 'desc',
  source: 'GPU-X',
  metric: 'm',
  detectedAt: 1_700_000_000_000,
  occurrences: 1,
  trend: 'stable',
});

const rec = (
  id: string,
  patternId: string,
  applied = false,
): AIRecommendation => ({
  id,
  patternId,
  action: `动作 ${id}`,
  description: 'd',
  impact: 'high',
  confidence: 90,
  autoExecutable: true,
  applied,
});

/** 恢复 slice 种子（模块级 zustand 单例，无内建 reset → setState 手动重置） */
function resetSlice(patterns: DetectedPattern[], recommendations: AIRecommendation[]) {
  useAISuggestionSlice.setState({
    patterns,
    recommendations,
    isAnalyzing: false,
    lastAnalyzedAt: Date.now() - 5 * 60000,
    enabledAutoSuggestion: true,
  });
}

describe('useAISuggestion', () => {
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

  it('空模式 → overallHealth=100；健康度按严重度权重扣减并钳制在 [0,100]', () => {
    resetSlice([], []);
    const h1 = renderHook(() => useAISuggestion());
    expect(h1.result.current.overallHealth).toBe(100);

    // critical 20 + high 10 + medium 5 → 100 - 35 = 65
    resetSlice(
      [pat('a', 'critical'), pat('b', 'high'), pat('c', 'medium')],
      [],
    );
    const h2 = renderHook(() => useAISuggestion());
    expect(h2.result.current.overallHealth).toBe(65);

    // 6 × critical = 120 → 钳制为 0
    resetSlice(
      Array.from({ length: 6 }, (_, i) => pat(`p${i}`, 'critical')),
      [],
    );
    const h3 = renderHook(() => useAISuggestion());
    expect(h3.result.current.overallHealth).toBe(0);
  });

  it('patterns 输出按严重度排序（critical → high → medium → low）', () => {
    resetSlice(
      [pat('l', 'low'), pat('m', 'medium'), pat('c', 'critical'), pat('h', 'high')],
      [],
    );
    const { result } = renderHook(() => useAISuggestion());
    expect(result.current.patterns.map((p) => p.severity)).toEqual([
      'critical', 'high', 'medium', 'low',
    ]);
    // 输入数组未被原地排序
    expect(useAISuggestionSlice.getState().patterns.map((p) => p.id)).toEqual(['l', 'm', 'c', 'h']);
  });

  it('stats：模式计数 + 建议 pending/applied 拆分', () => {
    resetSlice(
      [pat('a', 'critical'), pat('b', 'critical'), pat('c', 'high'), pat('d', 'low')],
      [rec('r1', 'a'), rec('r2', 'a', true), rec('r3', 'c'), rec('r4', 'd', true)],
    );
    const { result } = renderHook(() => useAISuggestion());
    expect(result.current.stats).toEqual({
      totalPatterns: 4,
      criticalCount: 2,
      highCount: 1,
      mediumCount: 0,
      lowCount: 1,
      totalRecommendations: 2,
      appliedCount: 2,
    });
  });

  it('getRecommendationsForPattern：按 patternId 过滤', () => {
    resetSlice(
      [pat('a', 'high')],
      [rec('r1', 'a'), rec('r2', 'a'), rec('r3', 'zzz')],
    );
    const { result } = renderHook(() => useAISuggestion());
    expect(result.current.getRecommendationsForPattern('a').map((r) => r.id)).toEqual(['r1', 'r2']);
    expect(result.current.getRecommendationsForPattern('none')).toEqual([]);
  });

  it('setEnabledAutoSuggestion：切换开关状态', () => {
    resetSlice([], []);
    const { result } = renderHook(() => useAISuggestion());
    expect(result.current.enabledAutoSuggestion).toBe(true);
    act(() => {
      result.current.setEnabledAutoSuggestion(false);
    });
    expect(useAISuggestionSlice.getState().enabledAutoSuggestion).toBe(false);
  });

  it('dismissRecommendation：仅移除单条建议', () => {
    resetSlice([pat('a', 'high')], [rec('r1', 'a'), rec('r2', 'a')]);
    const { result } = renderHook(() => useAISuggestion());
    act(() => {
      result.current.dismissRecommendation('r1');
    });
    expect(useAISuggestionSlice.getState().recommendations.map((r) => r.id)).toEqual(['r2']);
    expect(useAISuggestionSlice.getState().patterns).toHaveLength(1);
    expect(toast.info).toHaveBeenCalledWith('建议已忽略');
  });

  it('dismissPattern：级联移除同 patternId 的建议', () => {
    resetSlice(
      [pat('a', 'high'), pat('b', 'medium')],
      [rec('r1', 'a'), rec('r2', 'b'), rec('r3', 'a')],
    );
    const { result } = renderHook(() => useAISuggestion());
    act(() => {
      result.current.dismissPattern('a');
    });
    const s = useAISuggestionSlice.getState();
    expect(s.patterns.map((p) => p.id)).toEqual(['b']);
    expect(s.recommendations.map((r) => r.id)).toEqual(['r2']);
    expect(toast.info).toHaveBeenCalledWith('异常模式已忽略');
  });

  it('applyRecommendation：异步延迟后置 applied=true + 双 toast', async () => {
    resetSlice([pat('a', 'high')], [rec('r1', 'a')]);
    const { result } = renderHook(() => useAISuggestion());
    let promise: Promise<void> = Promise.resolve();
    act(() => {
      promise = result.current.applyRecommendation('r1');
    });
    await act(async () => {
      // 延迟区间 1200 + rand(1000) → 推进 2400 覆盖
      await vi.advanceTimersByTimeAsync(2400);
      await promise;
    });
    expect(useAISuggestionSlice.getState().recommendations[0].applied).toBe(true);
    expect(toast.info).toHaveBeenCalledWith('正在执行: 动作 r1');
    expect(toast.success).toHaveBeenCalledWith('已应用: 动作 r1');
  });

  it('applyRecommendation：不存在的 id → 静默返回', async () => {
    resetSlice([pat('a', 'high')], [rec('r1', 'a')]);
    const { result } = renderHook(() => useAISuggestion());
    let promise: Promise<void> = Promise.resolve();
    act(() => {
      promise = result.current.applyRecommendation('nope');
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2400);
      await promise;
    });
    expect(toast.info).not.toHaveBeenCalled();
    expect(useAISuggestionSlice.getState().recommendations[0].applied).toBe(false);
  });

  it('runAnalysis：isAnalyzing 翻转 + lastAnalyzedAt 更新 + 双 toast', async () => {
    resetSlice([pat('a', 'high')], []);
    const before = Date.now();
    const { result } = renderHook(() => useAISuggestion());
    let promise: Promise<void> = Promise.resolve();
    act(() => {
      promise = result.current.runAnalysis();
    });
    expect(useAISuggestionSlice.getState().isAnalyzing).toBe(true);
    expect(toast.info).toHaveBeenCalledWith('AI 正在分析系统状态...');

    await act(async () => {
      // 延迟区间 2000 + rand(1500) → 推进 3600 覆盖
      await vi.advanceTimersByTimeAsync(3600);
      await promise;
    });
    const s = useAISuggestionSlice.getState();
    expect(s.isAnalyzing).toBe(false);
    expect(s.lastAnalyzedAt).toBeGreaterThanOrEqual(before + 2000);
    expect(toast.success).toHaveBeenCalledWith('AI 分析完成', {
      description: '检测到 1 个异常模式',
    });
  });
});
