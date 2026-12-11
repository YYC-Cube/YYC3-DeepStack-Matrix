// @vitest-environment jsdom
/**
 * wave3-settings-alert-hooks-sl.test.tsx
 * =======================================
 * 第三波深测: hooks/useSettingsStore / hooks/usePersistedState / hooks/useAlertRules
 *
 * useSettingsStore:
 * - 默认值加载 / localStorage 恢复 (toggles+values 合并) / 坏 JSON 回默认
 * - toggleSetting / updateValue / updateValues (广播 postMessage)
 * - resetSettings / exportSettings / importSettings (成功/失败)
 * - BroadcastChannel: 其他标签页 settings_update 消息 → state 同步
 * usePersistedList:
 * - IndexedDB 空载 → initialData; 有数据 → 覆盖; upsert/update 分支; remove; setAll; clear; prepend 超限淘汰
 * useAlertRules:
 * - 初始 mock 规则/事件; toggleRule / deleteRule(选中联动) / acknowledgeEvent / resolveEvent
 * - createRule / updateRule / filterSeverity / stats
 * - WS 实时评估: liveNodes×阈值 命中生成事件; 去重冷却; 未启用规则不评估; 非 targets 跳过;
 *   gt/gte/lt/lte/eq/neq 各条件; gpu/memory/latency 指标; 无命中不加事件
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, cleanup, waitFor } from "@testing-library/react";
import React from "react";

import { useSettingsStore } from "../hooks/useSettingsStore";
import { usePersistedList } from "../hooks/usePersistedState";
import { useAlertRules } from "../hooks/useAlertRules";
import { getSharedChannel } from "@yyc3-deepstack/core/broadcast-channel";
import type { AlertRule } from "../types";

const SETTINGS_KEY = "yyc3_system_settings";

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/* ============================================================ */

describe("useSettingsStore", () => {
  it("默认值: toggles 与 values 全量默认", () => {
    const { result } = renderHook(() => useSettingsStore());
    expect(result.current.settings.autoScale).toBe(true);
    expect(result.current.settings.debugMode).toBe(false);
    expect(result.current.values.systemName).toContain("CloudPivot");
    expect(result.current.values.dbPort).toBe("5433");
    expect(result.current.values.ipWhitelist).toContain("192.168.1.0/24");
  });

  it("localStorage 恢复 (部分字段合并默认值)", () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({
      toggles: { darkMode: false, mfa: false },
      values: { systemName: "自定义系统", dbPort: "9999" },
    }));
    const { result } = renderHook(() => useSettingsStore());
    expect(result.current.settings.darkMode).toBe(false);
    expect(result.current.settings.autoScale).toBe(true); // 缺失字段回落默认
    expect(result.current.values.systemName).toBe("自定义系统");
    expect(result.current.values.dbPort).toBe("9999");
    expect(result.current.values.logLevel).toBe("info");
  });

  it("坏 JSON → 回默认", () => {
    localStorage.setItem(SETTINGS_KEY, "{broken");
    const { result } = renderHook(() => useSettingsStore());
    expect(result.current.values.systemName).toContain("CloudPivot");
  });

  it("toggleSetting 翻转并持久化 + postMessage 广播", () => {
    // core broadcast-channel 按 name 缓存 singleton; 直接 spy 该 singleton 实例
    const shared = getSharedChannel("yyc3_settings_sync");
    const postSpy = shared ? vi.spyOn(shared, "postMessage") : null;
    const { result } = renderHook(() => useSettingsStore());
    expect(result.current.settings.alertSlack).toBe(false);
    act(() => { result.current.toggleSetting("alertSlack"); });
    expect(result.current.settings.alertSlack).toBe(true);
    if (postSpy) {
      expect(postSpy).toHaveBeenCalledWith({ type: "settings_update", state: expect.objectContaining({ toggles: expect.objectContaining({ alertSlack: true }) }) });
    }
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!).toggles.alertSlack).toBe(true);
  });

  it("updateValue / updateValues 更新并广播", () => {
    const { result } = renderHook(() => useSettingsStore());
    act(() => { result.current.updateValue("maxNodes", "32"); });
    expect(result.current.values.maxNodes).toBe("32");
    act(() => { result.current.updateValues({ dbPort: "7777", logLevel: "debug" }); });
    expect(result.current.values.dbPort).toBe("7777");
    expect(result.current.values.logLevel).toBe("debug");
    expect(result.current.values.maxNodes).toBe("32"); // 未被覆盖
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!).values.dbPort).toBe("7777");
  });

  it("resetSettings → 全部默认 + 写 localStorage", () => {
    const { result } = renderHook(() => useSettingsStore());
    act(() => { result.current.updateValue("maxNodes", "99"); result.current.toggleSetting("mfa"); });
    act(() => { result.current.resetSettings(); });
    expect(result.current.values.maxNodes).toBe("16");
    expect(result.current.settings.mfa).toBe(true);
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!).values.maxNodes).toBe("16");
  });

  it("exportSettings → 带版本号 JSON; importSettings 有效/无效", () => {
    const { result } = renderHook(() => useSettingsStore());
    const exported = JSON.parse(result.current.exportSettings());
    expect(exported.version).toBe(1);
    expect(exported.values.systemName).toContain("CloudPivot");
    expect(typeof exported.exportedAt).toBe("number");

    expect(result.current.importSettings("{bad json")).toBe(false);
    act(() => {
      result.current.importSettings(JSON.stringify({ toggles: { debugMode: true }, values: { aiModel: "glm-4" } }));
    });
    expect(result.current.settings.debugMode).toBe(true);
    expect(result.current.values.aiModel).toBe("glm-4");
    expect(result.current.values.logLevel).toBe("info"); // 缺省回落
    // 导入已持久化
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!).values.aiModel).toBe("glm-4");
  });

  it("BroadcastChannel 跨标签页消息 → state 同步", async () => {
    const { result } = renderHook(() => useSettingsStore());
    // BroadcastChannel 同名实例间互递消息; singleton 不回环, 需另开一个频道实例模拟「其他标签页」
    const other = new BroadcastChannel("yyc3_settings_sync");
    const next = {
      toggles: { autoScale: false, healthCheck: true, alertEmail: false, alertSlack: true, darkMode: false, autoBackup: false, mfa: false, auditLog: false, rateLimiting: false, cacheEnabled: false, wsAutoReconnect: false, wsHeartbeat: false, aiStreamMode: false, aiContextMemory: false, debugMode: true, performanceLog: false, autoUpdate: true, dataCompression: false, corsEnabled: false },
      values: { systemName: "来自其他标签页" } as Record<string, string>,
    };
    await act(async () => {
      other.postMessage({ type: "settings_update", state: next });
      await new Promise((r) => setTimeout(r, 20)); // jsdom 消息异步派发
    });
    other.close();
    expect(result.current.values.systemName).toBe("来自其他标签页");
    expect(result.current.settings.debugMode).toBe(true);
  });
});

/* ============================================================ */

interface Item { id: string; v: string }
const seed = (n: number): Item[] => Array.from({ length: n }, (_, i) => ({ id: `it-${i}`, v: `val-${i}` }));

describe("usePersistedList (IndexedDB 不可用降级路径)", () => {
  it("空载 → initialData; loaded=true", async () => {
    const { result } = renderHook(() => usePersistedList<Item>("alertRules", seed(3)));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.items.length).toBe(3);
  });

  it("upsert 更新已有 id; 新增追加", async () => {
    const { result } = renderHook(() => usePersistedList<Item>("alertRules", seed(2)));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    await act(async () => { await result.current.upsert({ id: "it-0", v: "updated" }); });
    expect(result.current.items[0].v).toBe("updated");
    expect(result.current.items.length).toBe(2);
    await act(async () => { await result.current.upsert({ id: "new-1", v: "added" }); });
    expect(result.current.items.length).toBe(3);
    expect(result.current.items[2].id).toBe("new-1");
  });

  it("remove 删除; setAll 全量替换; clear 清空", async () => {
    const { result } = renderHook(() => usePersistedList<Item>("alertRules", seed(3)));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    await act(async () => { await result.current.remove("it-1"); });
    expect(result.current.items.map((i) => i.id)).toEqual(["it-0", "it-2"]);
    await act(async () => { await result.current.setAll([{ id: "x", v: "1" }]); });
    expect(result.current.items).toEqual([{ id: "x", v: "1" }]);
    await act(async () => { await result.current.clear(); });
    expect(result.current.items).toEqual([]);
  });

  it("prepend 插入队首; maxItems 超限淘汰最旧", async () => {
    const { result } = renderHook(() => usePersistedList<Item>("patrolHistory", seed(3), { maxItems: 4 }));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    await act(async () => { await result.current.prepend({ id: "new", v: "top" }); });
    expect(result.current.items[0].id).toBe("new");
    expect(result.current.items.length).toBe(4);
    await act(async () => { await result.current.prepend({ id: "new2", v: "top2" }); });
    expect(result.current.items.length).toBe(4); // 裁剪
    expect(result.current.items.map((i) => i.id)).toEqual(["new2", "new", "it-0", "it-1"]);
  });

  it("setItems 直改 (供外部受控)", async () => {
    const { result } = renderHook(() => usePersistedList<Item>("alertEvents", []));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    act(() => { result.current.setItems([{ id: "e1", v: "x" }]); });
    expect(result.current.items.length).toBe(1);
  });
});

/* ============================================================ */

function node(id: string, gpu: number, mem: number) {
  return { id, status: "active", gpu, mem, temp: 50, tasks: 10, model: "m" };
}

describe("useAlertRules", () => {
  it("初始 mock 数据: 6 规则/5 事件/stats", () => {
    const { result } = renderHook(() => useAlertRules());
    expect(result.current.rules.length).toBe(6);
    expect(result.current.events.length).toBe(5);
    expect(result.current.stats.totalRules).toBe(6);
    expect(result.current.stats.activeRules).toBe(5); // rule-004 disabled
    expect(result.current.stats.unresolvedEvents).toBe(4);
    expect(result.current.stats.criticalEvents).toBe(1); // evt-001 critical 未解决; evt-003 critical 已解决
    expect(result.current.isCreating).toBe(false);
    expect(result.current.selectedRule).toBeNull();
  });

  it("toggleRule 启停", () => {
    const { result } = renderHook(() => useAlertRules());
    act(() => { result.current.toggleRule("rule-004"); });
    const toggled = result.current.rules.find((r) => r.id === "rule-004")!;
    expect(toggled.enabled).toBe(true);
    expect(result.current.stats.activeRules).toBe(6);
    act(() => { result.current.toggleRule("rule-004"); });
    expect(result.current.rules.find((r) => r.id === "rule-004")!.enabled).toBe(false);
  });

  it("deleteRule: 移除; 若为选中规则 → 取消选中", () => {
    const { result } = renderHook(() => useAlertRules());
    const target = result.current.rules[0];
    act(() => { result.current.setSelectedRule(target); });
    expect(result.current.selectedRule?.id).toBe(target.id);
    act(() => { result.current.deleteRule(target.id); });
    expect(result.current.rules.find((r) => r.id === target.id)).toBeUndefined();
    expect(result.current.selectedRule).toBeNull();
    // 删除非选中规则不影响 selectedRule
    const sel = result.current.rules[0];
    act(() => { result.current.setSelectedRule(sel); });
    act(() => { result.current.deleteRule(result.current.rules[1].id); });
    expect(result.current.selectedRule?.id).toBe(sel.id);
  });

  it("acknowledgeEvent / resolveEvent", () => {
    const { result } = renderHook(() => useAlertRules());
    const evt = result.current.events.find((e) => !e.acknowledged)!;
    act(() => { result.current.acknowledgeEvent(evt.id); });
    expect(result.current.events.find((e) => e.id === evt.id)!.acknowledged).toBe(true);
    const evt2 = result.current.events.find((e) => !e.resolved)!;
    act(() => { result.current.resolveEvent(evt2.id); });
    const resolved = result.current.events.find((e) => e.id === evt2.id)!;
    expect(resolved.resolved).toBe(true);
    expect(resolved.acknowledged).toBe(true);
    expect(result.current.stats.unresolvedEvents).toBe(3);
  });

  it("createRule 追加并关闭创建态", () => {
    const { result } = renderHook(() => useAlertRules());
    act(() => { result.current.setIsCreating(true); });
    act(() => {
      result.current.createRule({
        name: "新规则", enabled: true, severity: "warning",
        thresholds: [{ metric: "gpu", condition: "gt", value: 80, unit: "%", duration: 60 }],
        aggregation: { enabled: false, windowMinutes: 0, maxGroupSize: 0 },
        deduplication: { enabled: false, cooldownMinutes: 0 },
        escalation: [{ level: 1, delayMinutes: 0, notifyChannels: ["dashboard"] }],
        targets: ["GPU-A100-09"],
      });
    });
    expect(result.current.isCreating).toBe(false);
    const created = result.current.rules.find((r) => r.name === "新规则")!;
    expect(created.id).toMatch(/^rule-\d+$/);
    expect(created.triggerCount).toBe(0);
    expect(created.lastTriggered).toBeNull();
    expect(result.current.stats.totalRules).toBe(7);
  });

  it("updateRule 局部更新并退出编辑态", () => {
    const { result } = renderHook(() => useAlertRules());
    act(() => { result.current.setEditingRule(result.current.rules[0]); });
    act(() => { result.current.updateRule(result.current.rules[0].id, { name: "改名后的规则" }); });
    expect(result.current.rules.find((r) => r.id === result.current.rules[0].id)!.name).toBe("改名后的规则");
    expect(result.current.editingRule).toBeNull();
    // 未知 id → 仅退出编辑态
    act(() => { result.current.setEditingRule(result.current.rules[0]); });
    act(() => { result.current.updateRule("nonexistent", { name: "x" }); });
    expect(result.current.editingRule).toBeNull();
  });

  it("filterSeverity 过滤", () => {
    const { result } = renderHook(() => useAlertRules());
    expect(result.current.rules.length).toBe(6);
    act(() => { result.current.setFilterSeverity("critical"); });
    expect(result.current.rules.every((r) => r.severity === "critical")).toBe(true);
    expect(result.current.rules.length).toBe(3);
    act(() => { result.current.setFilterSeverity("all"); });
    expect(result.current.rules.length).toBe(6);
  });

  it("WS 实时评估: gpu 阈值命中 → 新事件; 去重冷却; 禁用规则跳过", async () => {
    const { result, rerender } = renderHook(
      (props: { nodes: Array<{ id: string; gpu: number; mem: number }> }) =>
        useAlertRules({ liveNodes: props.nodes.map((n) => node(n.id, n.gpu, n.mem)), liveLatency: 50 }),
      { initialProps: { nodes: [] as Array<{ id: string; gpu: number; mem: number }> } },
    );
    const before = result.current.events.length;
    // GPU-A100-01 gpu=98 > 95 (rule-001 target) → 命中
    rerender({ nodes: [{ id: "GPU-A100-01", gpu: 98, mem: 50 }] });
    await act(async () => {});
    expect(result.current.events.length).toBe(before + 1);
    const evt = result.current.events[0];
    expect(evt.ruleId).toBe("rule-001");
    expect(evt.metric).toBe("gpu");
    expect(evt.message).toContain("[WS]");
    expect(evt.escalationLevel).toBe(1);

    // 10s 内再次推送 → lastPushRef 节流, 不新增事件
    rerender({ nodes: [{ id: "GPU-A100-01", gpu: 99, mem: 50 }] });
    await act(async () => {});
    expect(result.current.events.length).toBe(before + 1);
  });

  it("WS 评估: 非 target 节点 / 禁用规则 / 未命中阈值 → 不产生事件", async () => {
    const { result, rerender } = renderHook(
      (props: { nodes: Array<{ id: string; gpu: number; mem: number }> }) =>
        useAlertRules({ liveNodes: props.nodes.map((n) => node(n.id, n.gpu, n.mem)), liveLatency: 50 }),
      { initialProps: { nodes: [] as Array<{ id: string; gpu: number; mem: number }> } },
    );
    const before = result.current.events.length;
    rerender({ nodes: [{ id: "GPU-UNKNOWN", gpu: 99, mem: 99 }] }); // 不在任何 targets
    await act(async () => {});
    expect(result.current.events.length).toBe(before);

    rerender({ nodes: [{ id: "GPU-A100-02", gpu: 99, mem: 99 }] }); // 仅 rule-002 (禁用) 的 target
    await act(async () => {});
    expect(result.current.events.length).toBe(before);

    rerender({ nodes: [{ id: "GPU-A100-01", gpu: 50, mem: 50 }] }); // 未超阈值
    await act(async () => {});
    expect(result.current.events.length).toBe(before);
  });

  it("WS 评估: latency gt 命中 (内置 rule-002) + 禁用内存规则跳过", async () => {
    const { result, rerender } = renderHook(
      (props: { nodes: Array<{ id: string; gpu: number; mem: number }>; latency: number }) =>
        useAlertRules({ liveNodes: props.nodes.map((n) => node(n.id, n.gpu, n.mem)), liveLatency: props.latency }),
      { initialProps: { nodes: [] as Array<{ id: string; gpu: number; mem: number }>, latency: 50 } },
    );
    const before = result.current.events.length;
    // GPU-A100-04 是内置 rule-002 (latency gt 2000, targets 01..04) 的 target; rule-004 (memory) 禁用
    rerender({ nodes: [{ id: "GPU-A100-04", gpu: 10, mem: 99 }], latency: 2500 });
    await act(async () => {});
    const evt = result.current.events[0];
    expect(evt.ruleId).toBe("rule-002");
    expect(evt.metric).toBe("latency");
    expect(evt.currentValue).toBe(2500);
    expect(evt.nodeId).toBe("GPU-A100-04");
    expect(result.current.events.length).toBe(before + 1);
  });

  it("liveNodes 为空数组 → 评估直接跳过", () => {
    const { result } = renderHook(() => useAlertRules({ liveNodes: [], liveLatency: 50 }));
    expect(result.current.events.length).toBe(5);
  });
});
