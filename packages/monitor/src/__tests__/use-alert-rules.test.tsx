/**
 * @file: use-alert-rules.test.tsx
 * @description: useAlertRules hook 深测 — CRUD/过滤/统计/事件确认解决 + WebSocket live 评估（阈值命中/去重冷却/10s 节流/禁用规则跳过）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [monitor],[use-alert-rules],[hook],[websocket],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from './rtl';
import { useAlertRules } from '../hooks/useAlertRules';
import type { AlertRulesOptions } from '@yyc3-deepstack/core/types';

type HookHandle = ReturnType<typeof renderHook<ReturnType<typeof useAlertRules>, AlertRulesOptions>>;

const LIVE_NODE = (id: string, gpu: number, mem = 50) => ({
  id, gpu, mem, temp: 60, status: 'online',
});

describe('useAlertRules', () => {
  let h: HookHandle;

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    // 固定到远期时间：模块加载时生成的种子事件时间戳（真实 now - N 分钟）必然远早于当前模拟时钟，
    // 保证种子事件永远不落入 WS live 事件的去重冷却窗口（断言与时区/真实时钟解耦）
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    h = renderHook((opts: AlertRulesOptions) => useAlertRules(opts), { initialProps: {} });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('默认种子：6 规则/5 事件 + 统计口径（active 5 / unresolved 4 / critical 1）', () => {
    const s = h.result.current;
    expect(s.rules).toHaveLength(6);
    expect(s.events).toHaveLength(5);
    expect(s.stats).toEqual({
      totalRules: 6,
      activeRules: 5, // rule-004 enabled=false
      unresolvedEvents: 4, // evt-003 resolved=true 被排除
      criticalEvents: 1, // evt-001 critical 未解决；evt-003 critical 已解决
    });
    expect(s.selectedRule).toBeNull();
    expect(s.isCreating).toBe(false);
    expect(s.editingRule).toBeNull();
    expect(s.filterSeverity).toBe('all');
  });

  it('toggleRule：禁用↔启用翻转（rule-004 默认关闭）', () => {
    act(() => {
      h.result.current.toggleRule('rule-004');
    });
    expect(h.result.current.stats.activeRules).toBe(6);
    const rule = h.result.current.rules.find((r) => r.id === 'rule-004');
    expect(rule?.enabled).toBe(true);

    act(() => {
      h.result.current.toggleRule('rule-004');
    });
    expect(h.result.current.stats.activeRules).toBe(5);
  });

  it('toggleRule 不存在 id → 无变化', () => {
    act(() => {
      h.result.current.toggleRule('rule-404');
    });
    expect(h.result.current.stats.totalRules).toBe(6);
  });

  it('createRule：生成 id/createdAt/lastTriggered=null/triggerCount=0 并退出创建态', () => {
    act(() => {
      h.result.current.setIsCreating(true);
    });
    const before = Date.now();
    act(() => {
      h.result.current.createRule({
        name: 'CPU 过载',
        enabled: true,
        severity: 'error',
        thresholds: [{ metric: 'cpu', condition: 'gt', value: 80, unit: '%', duration: 0 }],
        aggregation: { enabled: false, windowMinutes: 0, maxGroupSize: 0 },
        deduplication: { enabled: true, cooldownMinutes: 5 },
        escalation: [{ level: 1, delayMinutes: 0, notifyChannels: ['dashboard'] }],
        targets: ['GPU-H100-01'],
      });
    });
    const s = h.result.current;
    expect(s.isCreating).toBe(false);
    const created = s.rules.find((r) => r.name === 'CPU 过载');
    expect(created).toBeDefined();
    expect(created!.triggerCount).toBe(0);
    expect(created!.lastTriggered).toBeNull();
    expect(created!.createdAt).toBe(before);
    // id = rule-<Date.now() 后 6 位>
    expect(created!.id).toBe(`rule-${String(before).slice(-6)}`);
    expect(s.rules).toHaveLength(7);
  });

  it('updateRule：部分更新合并 + 退出编辑态；不存在 id 仍退出编辑态', () => {
    act(() => {
      h.result.current.setEditingRule(h.result.current.rules[0]);
    });
    act(() => {
      h.result.current.updateRule('rule-001', { name: 'GPU 过热(改名)', enabled: false });
    });
    const s = h.result.current;
    expect(s.editingRule).toBeNull();
    const updated = s.rules.find((r) => r.id === 'rule-001');
    expect(updated?.name).toBe('GPU 过热(改名)');
    expect(updated?.enabled).toBe(false);
    expect(updated?.severity).toBe('critical'); // 未更新字段保持
    expect(updated?.triggerCount).toBe(23);

    act(() => {
      h.result.current.updateRule('rule-404', { name: 'ghost' });
    });
    expect(h.result.current.editingRule).toBeNull();
    expect(h.result.current.rules).toHaveLength(6);
  });

  it('deleteRule：移除规则；选中态为同一规则时同步清空', () => {
    act(() => {
      h.result.current.setSelectedRule(h.result.current.rules[0]);
    });
    act(() => {
      h.result.current.deleteRule('rule-001');
    });
    expect(h.result.current.rules.find((r) => r.id === 'rule-001')).toBeUndefined();
    expect(h.result.current.selectedRule).toBeNull();

    // 删除非选中规则 → selectedRule 不受影响
    act(() => {
      h.result.current.setSelectedRule(h.result.current.rules[0]);
    });
    const keepId = h.result.current.selectedRule!.id;
    act(() => {
      h.result.current.deleteRule('rule-006');
    });
    expect(h.result.current.selectedRule!.id).toBe(keepId);
  });

  it('acknowledgeEvent/resolveEvent：确认与解决（解决同时置 acknowledged）', () => {
    act(() => {
      h.result.current.acknowledgeEvent('evt-001');
    });
    expect(h.result.current.events.find((e) => e.id === 'evt-001')?.acknowledged).toBe(true);

    act(() => {
      h.result.current.resolveEvent('evt-002');
    });
    const resolved = h.result.current.events.find((e) => e.id === 'evt-002');
    expect(resolved?.resolved).toBe(true);
    expect(resolved?.acknowledged).toBe(true);
    expect(h.result.current.stats.unresolvedEvents).toBe(3);
  });

  it('filterSeverity：按严重级别过滤规则视图', () => {
    act(() => {
      h.result.current.setFilterSeverity('critical');
    });
    expect(h.result.current.rules.map((r) => r.id).sort()).toEqual(['rule-001', 'rule-004', 'rule-005']);

    act(() => {
      h.result.current.setFilterSeverity('warning');
    });
    expect(h.result.current.rules.map((r) => r.id).sort()).toEqual(['rule-002', 'rule-003']);

    act(() => {
      h.result.current.setFilterSeverity('info');
    });
    expect(h.result.current.rules.map((r) => r.id)).toEqual(['rule-006']);

    act(() => {
      h.result.current.setFilterSeverity('error');
    });
    expect(h.result.current.rules).toHaveLength(0);

    act(() => {
      h.result.current.setFilterSeverity('all');
    });
    expect(h.result.current.rules).toHaveLength(6);
  });

  it('live 评估：命中阈值生成 [WS] 事件（gpu/latency 指标）', () => {
    act(() => {
      h.rerender({
        liveNodes: [LIVE_NODE('GPU-A100-01', 99)],
        liveLatency: 2500,
      });
    });
    const wsEvents = h.result.current.events.filter((e) => e.id.startsWith('evt-ws-'));
    // rule-001 gpu>95 (targets 含 A100-01) + rule-002 latency>2000 (targets 含 A100-01)
    expect(wsEvents).toHaveLength(2);
    const gpuEvt = wsEvents.find((e) => e.metric === 'gpu');
    expect(gpuEvt?.message).toBe('[WS] GPU-A100-01 gpu = 99.0 (阈值 gt 95%)');
    expect(gpuEvt?.severity).toBe('critical');
    expect(gpuEvt?.escalationLevel).toBe(1);
    expect(gpuEvt?.acknowledged).toBe(false);
    const latEvt = wsEvents.find((e) => e.metric === 'latency');
    expect(latEvt?.currentValue).toBe(2500);
    expect(latEvt?.threshold).toBe(2000);
  });

  it('live 评估：未命中阈值/不在 targets/规则禁用 → 不产生事件', () => {
    act(() => {
      h.rerender({
        // GPU-A100-04 不在 rule-001 targets；mem 95 只会命中 rule-004（disabled）；gpu 90 未超 95
        liveNodes: [LIVE_NODE('GPU-A100-04', 90, 95), LIVE_NODE('GPU-H100-01', 60)],
        liveLatency: 500,
      });
    });
    expect(h.result.current.events.filter((e) => e.id.startsWith('evt-ws-'))).toHaveLength(0);
  });

  it('10s 节流：同一窗口内多次推送只评估一次', () => {
    // 每次传入全新数组引用，确保 effect 依赖变化 → 真正进入评估路径（节流/去重逻辑生效）
    const opts = () => ({
      liveNodes: [LIVE_NODE('GPU-A100-01', 99)],
      liveLatency: 2500,
    });
    act(() => {
      h.rerender(opts());
    });
    expect(h.result.current.events.filter((e) => e.id.startsWith('evt-ws-'))).toHaveLength(2);

    // 5s 后再次推送（新数组触发 effect）→ 被节流拦截
    vi.setSystemTime(Date.now() + 5000);
    act(() => {
      h.rerender({ ...opts(), liveNodes: [LIVE_NODE('GPU-A100-01', 99.5)] });
    });
    expect(h.result.current.events.filter((e) => e.id.startsWith('evt-ws-'))).toHaveLength(2);

    // 11s 后（冷却 15min 未到，但节流解除）→ 去重仍拦截（同 rule+node+metric 未解决且在 cooldown 内）
    vi.setSystemTime(Date.now() + 6000);
    act(() => {
      h.rerender(opts());
    });
    expect(h.result.current.events.filter((e) => e.id.startsWith('evt-ws-'))).toHaveLength(2);
  });

  it('resolved 事件不再参与去重；未解决事件在冷却期内被拦截', () => {
    const opts = () => ({ liveNodes: [LIVE_NODE('GPU-A100-01', 99)], liveLatency: 2500 });
    act(() => {
      h.rerender(opts());
    });
    expect(h.result.current.events.filter((e) => e.id.startsWith('evt-ws-'))).toHaveLength(2);

    // 解决 gpu 告警 → 推进 2min（节流解除，但 < rule-002 的 10min 冷却）
    // → gpu 事件因已 resolved 重新生成；latency 事件被去重拦截
    const gpuEvt = h.result.current.events.find((e) => e.id.startsWith('evt-ws-') && e.metric === 'gpu')!;
    act(() => {
      h.result.current.resolveEvent(gpuEvt.id);
    });
    vi.setSystemTime(Date.now() + 2 * 60 * 1000);
    act(() => {
      h.rerender(opts());
    });
    const gpuEvents = h.result.current.events.filter(
      (e) => e.id.startsWith('evt-ws-') && e.metric === 'gpu',
    );
    expect(gpuEvents).toHaveLength(2);
    expect(gpuEvents[1].id).not.toBe(gpuEvt.id);
    expect(h.result.current.events.filter((e) => e.id.startsWith('evt-ws-') && e.metric === 'latency')).toHaveLength(1);

    // 推进超过 rule-002 冷却（10min）→ latency 也再生成一条
    vi.setSystemTime(Date.now() + 11 * 60 * 1000);
    act(() => {
      h.rerender(opts());
    });
    expect(h.result.current.events.filter((e) => e.id.startsWith('evt-ws-') && e.metric === 'latency')).toHaveLength(2);
  });

  it('liveNodes 为空数组/undefined → 评估直接短路', () => {
    act(() => {
      h.rerender({ liveNodes: [] });
    });
    act(() => {
      h.rerender({});
    });
    expect(h.result.current.events.filter((e) => e.id.startsWith('evt-ws-'))).toHaveLength(0);
  });
});
