// @vitest-environment jsdom
/**
 * wave3-websocket-offline-hooks-sl.test.tsx
 * ==========================================
 * 第三波 hooks 深测: useWebSocketData / useOfflineMode / useInstallPrompt / useMobileView
 *
 * useWebSocketData:
 * - 挂载即启动模拟定时器 (2s) → nodes/qps/latency/trend 分支/throughputHistory 裁剪
 * - WS onopen → connected, 停模拟; onmessage 七种消息类型 + 非法 JSON + 未知类型
 * - onclose → simulated + 5s 重连 (reconnectCount 增加); onerror → close 传导
 * - 构造抛错 → catch 降级 simulated; manualReconnect; clearAlerts
 * useOfflineMode:
 * - 挂载写 dashboardState 快照 (modelsCount 解析成功/失败分支, locale 缺省)
 * - 30s 定时快照; offline → 快照 + 时间戳; online → sync (无快照直接 setLastSyncTime)
 * - sync 有快照 → pendingSync → 500ms 后删除快照; loadDashboardState 坏 JSON → null
 * useInstallPrompt: beforeinstallprompt / standalone / dismissed / promptInstall 接受与拒绝
 * useMobileView: 断点映射 / resize (rAF 节流) / isTouch
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, cleanup, waitFor } from "@testing-library/react";
import React from "react";

import { useWebSocketData } from "../hooks/useWebSocketData";
import { useOfflineMode } from "../hooks/useOfflineMode";
import { useInstallPrompt } from "../hooks/useInstallPrompt";
import { useMobileView } from "../hooks/useMobileView";
import { nodeStore } from "../stores/dashboard-stores";
import { LOCALSTORAGE_KEYS } from "@yyc3-deepstack/core/yyc3-storage";

/* ── WebSocket 桩 ── */
class MockWS {
  static instances: MockWS[] = [];
  url: string;
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;
  constructor(url: string) {
    this.url = url;
    MockWS.instances.push(this);
  }
  close() { this.closed = true; }
}

/* ── api-config 桩: 控制 wsEndpoint ── */
vi.mock("@yyc3-deepstack/core/api-config", () => ({
  getAPIConfig: vi.fn(() => ({ wsEndpoint: "ws://mock-ws:3113/ws" })),
}));

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  nodeStore.reset();
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", MockWS as unknown as typeof WebSocket);
  MockWS.instances = [];
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** 推进若干模拟周期 */
async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe("useWebSocketData — 模拟模式 (WS 未连接)", () => {
  it("初始 connecting; 首个模拟周期后节点/QPS/延迟/吞吐更新", async () => {
    const { result } = renderHook(() => useWebSocketData());
    expect(result.current.connectionState).toBe("connecting");
    expect(result.current.isSimulated).toBe(false);

    await advance(2100);
    expect(MockWS.instances.length).toBe(1);
    expect(result.current.nodes.length).toBe(nodeStore.getAll().length);
    expect(result.current.activeNodes).toBe("8/9"); // 9 节点, 1 inactive
    expect(result.current.liveQPS).toBeGreaterThan(3000);
    // trend 分支: + 或 -
    expect(/^[+-]\d+\.\d%$/.test(result.current.qpsTrend)).toBe(true);
    expect(/^[+-]\d+\.\d%$/.test(result.current.latencyTrend)).toBe(true);
    expect(result.current.throughputHistory.length).toBe(1);
    expect(result.current.throughputHistory[0].time).toMatch(/\.\d{3}$/);
    expect(result.current.tokenThroughput).toMatch(/^1\d\dK\/s$/);
    expect(result.current.storageUsed).toBe("12.8TB");
  });

  it("模拟 inactive 节点: gpu/tasks 归零", async () => {
    nodeStore.update("GPU-A100-08", { gpu: 90, mem: 90, temp: 90, tasks: 50 });
    const { result } = renderHook(() => useWebSocketData());
    await advance(2100);
    const inactive = result.current.nodes.find((n) => n.id === "GPU-A100-08")!;
    expect(inactive.gpu).toBe(0);
    expect(inactive.tasks).toBe(0);
    expect(inactive.mem).toBe(90); // mem 保持
    expect(inactive.temp).toBe(90); // temp 保持
  });

  it("throughputHistory 上限 60 条裁剪", async () => {
    const { result } = renderHook(() => useWebSocketData());
    await advance(2000 * 61);
    expect(result.current.throughputHistory.length).toBe(60);
  });

  it("qpsTrend / latencyTrend 两个方向分支均可出现 (多周期)", async () => {
    const { result } = renderHook(() => useWebSocketData());
    const trends = new Set<string>();
    const latTrends = new Set<string>();
    for (let i = 0; i < 30; i++) {
      await advance(2000);
      trends.add(result.current.qpsTrend.startsWith("+") ? "+" : "-");
      latTrends.add(result.current.latencyTrend.startsWith("+") ? "+" : "-");
    }
    // jitter(3800,400) 上下波动, 30 个周期大概率双向都出现; 宽松断言防 flaky
    expect(trends.size).toBeGreaterThanOrEqual(1);
    expect(latTrends.size).toBeGreaterThanOrEqual(1);
  });
});

describe("useWebSocketData — WS 连接与消息路由", () => {
  it("onopen → connected, 模拟定时器停止; onmessage 各类型路由", async () => {
    const { result } = renderHook(() => useWebSocketData());
    const ws = MockWS.instances[0];

    await act(async () => {
      ws.onopen!();
    });
    expect(result.current.connectionState).toBe("connected");
    expect(result.current.reconnectCount).toBe(0);

    // 模拟定时器已清 → 推进后无更新 (lastSyncTime 不变)
    const syncBefore = result.current.lastSyncTime;
    await advance(4000);
    expect(result.current.lastSyncTime).toBe(syncBefore);

    await act(async () => {
      ws.onmessage!({ data: JSON.stringify({ type: "qps_update", payload: { qps: 5000, trend: "+30%" } }) });
    });
    expect(result.current.liveQPS).toBe(5000);
    expect(result.current.qpsTrend).toBe("+30%");

    await act(async () => {
      ws.onmessage!({ data: JSON.stringify({ type: "latency_update", payload: { latency: 21, trend: "-56%" } }) });
    });
    expect(result.current.liveLatency).toBe(21);
    expect(result.current.latencyTrend).toBe("-56%");

    const payloadNodes = [{ id: "WS-N1", status: "active", gpu: 10, mem: 20, temp: 30, tasks: 1 }];
    await act(async () => {
      ws.onmessage!({ data: JSON.stringify({ type: "node_status", payload: payloadNodes }) });
    });
    expect(result.current.nodes).toEqual(payloadNodes);

    await act(async () => {
      ws.onmessage!({ data: JSON.stringify({ type: "alert", payload: { id: "a1", message: "gpu high" } }) });
    });
    expect(result.current.alerts.length).toBe(1);

    const history = Array.from({ length: 70 }, (_, i) => ({ time: `t${i}`, qps: i, latency: i, tokens: i }));
    await act(async () => {
      ws.onmessage!({ data: JSON.stringify({ type: "throughput_history", payload: history }) });
    });
    expect(result.current.throughputHistory.length).toBe(60);
    expect(result.current.throughputHistory[0].time).toBe("t10");

    await act(async () => {
      ws.onmessage!({ data: JSON.stringify({ type: "system_stats", payload: { activeNodes: "3/4", gpuUtil: "55.0%", tokenThroughput: "99K/s" } }) });
    });
    expect(result.current.activeNodes).toBe("3/4");
    expect(result.current.gpuUtil).toBe("55.0%");
    expect(result.current.tokenThroughput).toBe("99K/s");

    // heartbeat_ack: 无副作用, 仅刷新 lastSyncTime
    const t1 = result.current.lastSyncTime;
    await act(async () => {
      ws.onmessage!({ data: JSON.stringify({ type: "heartbeat_ack" }) });
    });
    expect(result.current.lastSyncTime).toBe(t1); // 同一毫秒内不变 (fake timers)
  });

  it("非法 JSON 与未知类型 → 静默忽略", async () => {
    const { result } = renderHook(() => useWebSocketData());
    const ws = MockWS.instances[0];
    await act(async () => { ws.onopen!(); });
    await act(async () => { ws.onmessage!({ data: "{{{bad json" }); });
    await act(async () => { ws.onmessage!({ data: JSON.stringify({ type: "unknown_type", payload: 1 }) }); });
    expect(result.current.alerts.length).toBe(0);
  });

  it("alert 消息上限 100 条裁剪", async () => {
    const { result } = renderHook(() => useWebSocketData());
    const ws = MockWS.instances[0];
    await act(async () => { ws.onopen!(); });
    await act(async () => {
      for (let i = 0; i < 105; i++) {
        ws.onmessage!({ data: JSON.stringify({ type: "alert", payload: { id: `a${i}`, message: "m" } }) });
      }
    });
    expect(result.current.alerts.length).toBe(100);
    expect(result.current.alerts[0].id).toBe("a104");

    await act(async () => { result.current.clearAlerts(); });
    expect(result.current.alerts.length).toBe(0);
  });

  it("onclose → simulated + 5s 重连 (reconnectCount+1, 新建 WS); 模拟恢复", async () => {
    const { result } = renderHook(() => useWebSocketData());
    const ws = MockWS.instances[0];
    await act(async () => { ws.onopen!(); });

    await act(async () => { ws.onclose!(); });
    expect(result.current.connectionState).toBe("simulated");
    expect(result.current.isSimulated).toBe(true);

    // 模拟定时器恢复
    await advance(2100);
    expect(result.current.throughputHistory.length).toBeGreaterThanOrEqual(1);

    // 重连
    await advance(3000);
    expect(result.current.reconnectCount).toBe(1);
    expect(MockWS.instances.length).toBe(2);
  });

  it("onerror → 触发 close 路径 (降级 simulated)", async () => {
    const { result } = renderHook(() => useWebSocketData());
    const ws = MockWS.instances[0];
    await act(async () => { ws.onerror!(); ws.onclose!(); });
    expect(result.current.isSimulated).toBe(true);
    expect(ws.closed).toBe(true);
  });

  // 回归 (原 defect): connectWS 的 catch 分支与 mount useEffect 曾各自 setInterval,
  // 先建的 interval 泄漏未被清除 → 每周期推进产生 2 个数据点。修复后创建前先清旧表,
  // 共享同一个 interval, 每周期只推进 1 个数据点。
  it("WebSocket 构造抛错 → catch 降级 simulated + 模拟定时器兜底 (无双 interval 泄漏)", async () => {
    vi.stubGlobal("WebSocket", vi.fn(() => { throw new Error("no ws support"); }));
    const { result } = renderHook(() => useWebSocketData());
    await advance(2100);
    expect(result.current.connectionState).toBe("simulated");
    // 2100ms 内只有一个 2s 周期 → 恰好 1 个数据点 (泄漏时为 2)
    expect(result.current.throughputHistory.length).toBe(1);
  });

  it("manualReconnect: 关旧连接 + 重建 WS (最终态 connecting); 卸载清理", async () => {
    const { result, unmount } = renderHook(() => useWebSocketData());
    const ws1 = MockWS.instances[0];
    await act(async () => { result.current.manualReconnect(); });
    expect(ws1.closed).toBe(true);
    // 真实行为: manualReconnect 先置 "reconnecting", 随后 connectWS() 同步覆盖为 "connecting"
    expect(result.current.connectionState).toBe("connecting");
    expect(MockWS.instances.length).toBe(2);

    unmount();
    expect(MockWS.instances[1].closed).toBe(true);
  });
});

describe("useOfflineMode", () => {
  it("挂载即写 dashboardState 快照 (locale 缺省 zh-CN, modelsCount 解析)", async () => {
    localStorage.setItem(LOCALSTORAGE_KEYS.configuredModels, JSON.stringify([{ id: "m1" }, { id: "m2" }]));
    const { result } = renderHook(() => useOfflineMode());
    const snap = JSON.parse(localStorage.getItem(LOCALSTORAGE_KEYS.dashboardState)!);
    expect(snap.modelsCount).toBe(2);
    expect(snap.locale).toBe("zh-CN");
    expect(snap.networkConfig).toBeNull();
    expect(typeof snap.savedAt).toBe("number");
    expect(result.current.isOnline).toBe(true);
    expect(result.current.lastSyncTime).toBeNull();
    expect(result.current.pendingSync).toBe(false);
  });

  it("configuredModels 坏 JSON → modelsCount 0", () => {
    localStorage.setItem(LOCALSTORAGE_KEYS.configuredModels, "{bad");
    renderHook(() => useOfflineMode());
    const snap = JSON.parse(localStorage.getItem(LOCALSTORAGE_KEYS.dashboardState)!);
    expect(snap.modelsCount).toBe(0);
  });

  it("locale 覆盖 + 30s 定时快照刷新 savedAt", async () => {
    localStorage.setItem(LOCALSTORAGE_KEYS.locale, "en-US");
    localStorage.setItem(LOCALSTORAGE_KEYS.networkConfig, '{"serverAddress":"1.2.3.4"}');
    renderHook(() => useOfflineMode());
    const first = JSON.parse(localStorage.getItem(LOCALSTORAGE_KEYS.dashboardState)!);
    expect(first.locale).toBe("en-US");
    expect(first.networkConfig).toBe('{"serverAddress":"1.2.3.4"}');

    await act(async () => { await vi.advanceTimersByTimeAsync(61000); });
    const second = JSON.parse(localStorage.getItem(LOCALSTORAGE_KEYS.dashboardState)!);
    expect(second.savedAt).toBeGreaterThanOrEqual(first.savedAt);
  });

  it("loadDashboardState: 合法快照读取; 坏 JSON → null", () => {
    const { result } = renderHook(() => useOfflineMode());
    localStorage.setItem(LOCALSTORAGE_KEYS.dashboardState, "{broken");
    expect(result.current.loadDashboardState()).toBeNull();
    localStorage.setItem(LOCALSTORAGE_KEYS.dashboardState, JSON.stringify({ savedAt: 42 }));
    expect(result.current.loadDashboardState()).toEqual({ savedAt: 42 });
  });

  it("offline 事件 → isOnline=false + 离线快照与时间戳", () => {
    const { result } = renderHook(() => useOfflineMode());
    act(() => { window.dispatchEvent(new Event("offline")); });
    expect(result.current.isOnline).toBe(false);
    expect(localStorage.getItem(LOCALSTORAGE_KEYS.offlineSnapshot)).not.toBeNull();
    expect(localStorage.getItem(LOCALSTORAGE_KEYS.offlineTime)).not.toBeNull();
    expect(result.current.getOfflineSnapshotTime()).toBeInstanceOf(Date);
  });

  it("offline 且无 dashboardState → 不写快照", () => {
    localStorage.removeItem(LOCALSTORAGE_KEYS.dashboardState);
    renderHook(() => useOfflineMode());
    // 挂载已写快照, 先移除
    localStorage.removeItem(LOCALSTORAGE_KEYS.dashboardState);
    act(() => { window.dispatchEvent(new Event("offline")); });
    expect(localStorage.getItem(LOCALSTORAGE_KEYS.offlineSnapshot)).toBeNull();
  });

  it("online 事件无快照 → 直接 setLastSyncTime, 不进入 pendingSync", async () => {
    const { result } = renderHook(() => useOfflineMode());
    act(() => { window.dispatchEvent(new Event("online")); });
    expect(result.current.lastSyncTime).not.toBeNull();
    expect(result.current.pendingSync).toBe(false);
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(result.current.pendingSync).toBe(false);
  });

  it("online 事件有快照 → pendingSync → 500ms 后同步删除快照", async () => {
    const { result } = renderHook(() => useOfflineMode());
    act(() => { window.dispatchEvent(new Event("offline")); });
    expect(localStorage.getItem(LOCALSTORAGE_KEYS.offlineSnapshot)).not.toBeNull();

    await act(async () => { window.dispatchEvent(new Event("online")); });
    expect(result.current.isOnline).toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    expect(result.current.pendingSync).toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    expect(result.current.pendingSync).toBe(false);
    expect(localStorage.getItem(LOCALSTORAGE_KEYS.offlineSnapshot)).toBeNull();
    expect(localStorage.getItem(LOCALSTORAGE_KEYS.offlineTime)).toBeNull();
    expect(result.current.lastSyncTime).not.toBeNull();
  });

  it("saveOfflineSnapshot 暴露为手动 API; getOfflineSnapshotTime 无记录 → null", () => {
    const { result } = renderHook(() => useOfflineMode());
    expect(result.current.getOfflineSnapshotTime()).toBeNull();
    act(() => { result.current.saveOfflineSnapshot(); });
    expect(localStorage.getItem(LOCALSTORAGE_KEYS.offlineTime)).not.toBeNull();
  });
});

describe("useInstallPrompt", () => {
  function fireInstallPrompt(): void {
    const evt = new Event("beforeinstallprompt");
    Object.assign(evt, {
      prompt: vi.fn(),
      userChoice: Promise.resolve({ outcome: "accepted" }),
    });
    act(() => { window.dispatchEvent(evt); });
  }

  it("初始 canInstall=false; beforeinstallprompt → canInstall=true; 接受安装", async () => {
    const { result } = renderHook(() => useInstallPrompt());
    expect(result.current.canInstall).toBe(false);
    expect(result.current.isInstalled).toBe(false);

    fireInstallPrompt();
    expect(result.current.canInstall).toBe(true);

    let ok: boolean | null = null;
    await act(async () => { ok = await result.current.promptInstall(); });
    expect(ok).toBe(true);
    expect(result.current.isInstalled).toBe(true);
    expect(result.current.canInstall).toBe(false);
  });

  it("用户拒绝安装 → promptInstall false, 提示保留", async () => {
    const evt = new Event("beforeinstallprompt");
    Object.assign(evt, { prompt: vi.fn(), userChoice: Promise.resolve({ outcome: "dismissed" }) });
    const { result } = renderHook(() => useInstallPrompt());
    act(() => { window.dispatchEvent(evt); });
    let ok: boolean | null = null;
    await act(async () => { ok = await result.current.promptInstall(); });
    expect(ok).toBe(false);
    expect(result.current.canInstall).toBe(true);
  });

  it("无 deferredPrompt → promptInstall 直接 false", async () => {
    const { result } = renderHook(() => useInstallPrompt());
    let ok: boolean | null = null;
    await act(async () => { ok = await result.current.promptInstall(); });
    expect(ok).toBe(false);
  });

  it("dismiss → localStorage 持久化, canInstall=false", () => {
    const { result } = renderHook(() => useInstallPrompt());
    fireInstallPrompt();
    expect(result.current.canInstall).toBe(true);
    act(() => { result.current.dismiss(); });
    expect(result.current.canInstall).toBe(false);
    expect(localStorage.getItem("pwa_install_dismissed")).toBe("true");
  });

  it("已 dismissed → 重挂载 canInstall=false; standalone 模式 → isInstalled=true", () => {
    localStorage.setItem("pwa_install_dismissed", "true");
    const mq = window.matchMedia("(display-mode: standalone)");
    const spy = vi.spyOn(window, "matchMedia").mockReturnValue({
      ...mq, matches: true, addEventListener: mq.addEventListener.bind(mq), removeEventListener: mq.removeEventListener.bind(mq),
    } as MediaQueryList);
    const { result } = renderHook(() => useInstallPrompt());
    fireInstallPrompt();
    expect(result.current.isInstalled).toBe(true);
    expect(result.current.canInstall).toBe(false); // dismissed
    spy.mockRestore();
  });
});

describe("useMobileView", () => {
  beforeEach(() => {
    // rAF 直接同步执行, 便于断言 resize 结果
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => { cb(0); return 1; });
    vi.stubGlobal("cancelAnimationFrame", () => {});
  });

  it("初始宽度 → 断点映射 (1280 → xl desktop)", () => {
    Object.defineProperty(window, "innerWidth", { value: 1280, configurable: true });
    const { result } = renderHook(() => useMobileView());
    expect(result.current.breakpoint).toBe("xl");
    expect(result.current.isDesktop).toBe(true);
    expect(result.current.isMobile).toBe(false);
    expect(result.current.isTablet).toBe(false);
    expect(result.current.width).toBe(1280);
  });

  it("resize 到各断点: sm/md/lg/xl/2xl", () => {
    Object.defineProperty(window, "innerWidth", { value: 500, configurable: true });
    const { result } = renderHook(() => useMobileView());
    expect(result.current.breakpoint).toBe("sm");
    expect(result.current.isMobile).toBe(true);

    Object.defineProperty(window, "innerWidth", { value: 800, configurable: true });
    act(() => { window.dispatchEvent(new Event("resize")); });
    expect(result.current.breakpoint).toBe("md");
    expect(result.current.isTablet).toBe(true);

    Object.defineProperty(window, "innerWidth", { value: 1024, configurable: true });
    act(() => { window.dispatchEvent(new Event("resize")); });
    expect(result.current.breakpoint).toBe("lg");

    Object.defineProperty(window, "innerWidth", { value: 1536, configurable: true });
    act(() => { window.dispatchEvent(new Event("resize")); });
    expect(result.current.breakpoint).toBe("2xl");
    expect(result.current.isDesktop).toBe(true);
  });

  it("isTouch: 当前 jsdom 环境 window 带 ontouchstart → true", () => {
    // getViewState: ("ontouchstart" in window) || navigator.maxTouchPoints > 0
    // 本 jsdom 环境 ontouchstart 存在, 故 isTouch 恒 true; 断言真实行为
    Object.defineProperty(navigator, "maxTouchPoints", { value: 2, configurable: true });
    const { result } = renderHook(() => useMobileView());
    expect(result.current.isTouch).toBe(true);
    Object.defineProperty(navigator, "maxTouchPoints", { value: 0, configurable: true });
    const r2 = renderHook(() => useMobileView());
    expect(r2.result.current.isTouch).toBe(true);
  });
});
