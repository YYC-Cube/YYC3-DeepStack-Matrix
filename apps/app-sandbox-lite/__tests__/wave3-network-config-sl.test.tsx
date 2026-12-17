// @vitest-environment jsdom
/**
 * wave3-network-config-sl.test.tsx
 * =================================
 * 第三波深测: lib/network-utils / hooks/useNetworkConfig / components/NetworkConfig
 *
 * network-utils:
 * - generateWsUrl / DEFAULT_NETWORK_CONFIG / loadNetworkConfig (缺省/合并/坏 JSON)
 * - saveNetworkConfig / resetNetworkConfig
 * - getLocalIP (WebRTC stub 有 IP / 0.0.0.0 / 抛错降级)
 * - getNetworkInterfaces (wifi 分支 / 有线分支 / 离线 inactive / 非 loopback 追加 lo0)
 * - testWebSocketConnection (open 成功 / onerror / onclose reason / 构造抛错 / 超时)
 * - testHTTPConnection (成功 / abort 超时 / 网络错误)
 * useNetworkConfig:
 * - updateConfig 自动生成 wsUrl / save / reset / testConnection 状态机 / detectNetwork
 * NetworkConfig:
 * - open=false 渲染 null; 四个 Tab; WiFi 扫描(fake timers)/连接/断开/密码; 手动配置 wsUrl 自动生成
 * - history Tab: 自动重连开关/优先 SSID/间隔与重试钳制/历史列表/重连按钮; 测试连接成败 toast
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, cleanup, waitFor, renderHook } from "@testing-library/react";
import React from "react";

import {
  generateWsUrl,
  DEFAULT_NETWORK_CONFIG,
  loadNetworkConfig,
  saveNetworkConfig,
  resetNetworkConfig,
  getLocalIP,
  getNetworkInterfaces,
  testWebSocketConnection,
  testHTTPConnection,
} from "../lib/network-utils";
import { useNetworkConfig } from "../hooks/useNetworkConfig";
import { NetworkConfig } from "../components/NetworkConfig";
import { wifiNetworkStore } from "../stores/dashboard-stores";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

import { toast } from "sonner";

/* ── WebSocket 桩 (可控 open/error/close 时序) ── */
class MockWS {
  static instances: MockWS[] = [];
  url: string;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: ((ev: { reason?: string }) => void) | null = null;
  constructor(url: string) { this.url = url; MockWS.instances.push(this); }
  close() {}
}
const realSetTimeout = globalThis.setTimeout;

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  wifiNetworkStore.reset();
  vi.stubGlobal("WebSocket", MockWS as unknown as typeof WebSocket);
  MockWS.instances = [];
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/* ── WebRTC 桩 ── */
function stubRTC(sdp: string | null, throwErr = false) {
  vi.stubGlobal("RTCPeerConnection", class {
    constructor() { if (throwErr) throw new Error("no webrtc"); }
    createDataChannel() {}
    async createOffer() { return { sdp }; }
    async setLocalDescription() {}
    close() {}
  });
}

/* ============================================================ */

describe("network-utils — 配置读写", () => {
  it("generateWsUrl 拼接", () => {
    expect(generateWsUrl("10.0.0.5", "3113")).toBe("ws://10.0.0.5:3113/ws");
  });

  it("DEFAULT_NETWORK_CONFIG 内部一致", () => {
    expect(DEFAULT_NETWORK_CONFIG.wsUrl).toBe("ws://192.168.3.45:3113/ws");
    expect(DEFAULT_NETWORK_CONFIG.nasAddress).toBe("192.168.3.45:9898");
    expect(DEFAULT_NETWORK_CONFIG.mode).toBe("auto");
  });

  it("loadNetworkConfig: 空 → 默认; 有存储 → 合并; 坏 JSON → 默认", () => {
    expect(loadNetworkConfig().serverAddress).toBe("192.168.3.45");
    localStorage.setItem("network_config", JSON.stringify({ serverAddress: "9.9.9.9", port: "80" }));
    const cfg = loadNetworkConfig();
    expect(cfg.serverAddress).toBe("9.9.9.9");
    expect(cfg.port).toBe("80");
    expect(cfg.nasAddress).toBe("192.168.3.45:9898"); // 缺失字段回落默认
    localStorage.setItem("network_config", "{bad");
    expect(loadNetworkConfig().serverAddress).toBe("192.168.3.45");
  });

  it("saveNetworkConfig / resetNetworkConfig", () => {
    saveNetworkConfig({ ...DEFAULT_NETWORK_CONFIG, serverAddress: "1.1.1.1" });
    expect(JSON.parse(localStorage.getItem("network_config")!).serverAddress).toBe("1.1.1.1");
    const reset = resetNetworkConfig();
    expect(reset.serverAddress).toBe("192.168.3.45");
    expect(localStorage.getItem("network_config")).toBeNull();
  });
});

describe("network-utils — getLocalIP / getNetworkInterfaces", () => {
  it("WebRTC sdp 含候选 IP → 返回该 IP", async () => {
    stubRTC("o=- 1 2 IN IP4 127.0.0.1\r\nc=IN IP4 192.168.7.42\r\n");
    await expect(getLocalIP()).resolves.toBe("192.168.7.42");
  });

  it("sdp 0.0.0.0 或缺失 → 127.0.0.1; RTCPeerConnection 抛错 → 127.0.0.1", async () => {
    stubRTC("c=IN IP4 0.0.0.0");
    await expect(getLocalIP()).resolves.toBe("127.0.0.1");
    stubRTC(null);
    await expect(getLocalIP()).resolves.toBe("127.0.0.1");
    stubRTC(null, true);
    await expect(getLocalIP()).resolves.toBe("127.0.0.1");
  });

  it("getNetworkInterfaces: 4g → wlan0/WiFi active; 非 loopback IP 追加 lo0", async () => {
    stubRTC("c=IN IP4 192.168.7.42");
    Object.defineProperty(navigator, "connection", {
      value: { effectiveType: "4g", type: "wifi", downlink: 10, rtt: 50 }, configurable: true,
    });
    const ifaces = await getNetworkInterfaces();
    expect(ifaces.length).toBe(2);
    expect(ifaces[0]).toMatchObject({ name: "wlan0", type: "WiFi", ip: "192.168.7.42", status: "active" });
    expect(ifaces[1]).toMatchObject({ name: "lo0", ip: "127.0.0.1" });
  });

  it("getNetworkInterfaces: 非 4g → en0/有线以太网; 离线 → inactive; loopback 不追加", async () => {
    stubRTC("c=IN IP4 127.0.0.1");
    Object.defineProperty(navigator, "connection", { value: { effectiveType: "3g" }, configurable: true });
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    const ifaces = await getNetworkInterfaces();
    expect(ifaces.length).toBe(1);
    expect(ifaces[0].name).toBe("en0");
    expect(ifaces[0].type).toBe("有线以太网");
    expect(ifaces[0].status).toBe("inactive");
  });
});

describe("network-utils — testWebSocketConnection", () => {
  it("onopen → success + latency", async () => {
    const p = testWebSocketConnection("ws://mock:1/ws", 5000);
    const ws = MockWS.instances[0];
    await act(async () => { ws.onopen!(); });
    const res = await p;
    expect(res.success).toBe(true);
    expect(res.error).toBeUndefined();
  });

  it("onerror → 失败「连接被拒绝」", async () => {
    const p = testWebSocketConnection("ws://mock:1/ws", 5000);
    await act(async () => { MockWS.instances[0].onerror!(); });
    const res = await p;
    expect(res.success).toBe(false);
    expect(res.error).toBe("连接被拒绝");
  });

  it("onclose → 使用 event.reason; 无 reason → 默认文案", async () => {
    const p1 = testWebSocketConnection("ws://mock:1/ws", 5000);
    await act(async () => { MockWS.instances[0].onclose!({ reason: "auth failed" }); });
    expect((await p1).error).toBe("auth failed");

    const p2 = testWebSocketConnection("ws://mock:1/ws", 5000);
    await act(async () => { MockWS.instances[1].onclose!({}); });
    expect((await p2).error).toBe("连接已关闭");
  });

  it("构造抛错 → 网络不可达", async () => {
    vi.stubGlobal("WebSocket", class { constructor() { throw new Error("bad url"); } } as unknown as typeof WebSocket);
    const res = await testWebSocketConnection("ws://mock:1/ws", 5000);
    expect(res.success).toBe(false);
    expect(res.error).toBe("bad url");
  });

  it("超时 → 连接超时 (fake timers)", async () => {
    vi.useFakeTimers();
    const p = testWebSocketConnection("ws://mock:1/ws", 120);
    const f = vi.advanceTimersByTimeAsync(130);
    const res = await p;
    await f;
    expect(res.success).toBe(false);
    expect(res.error).toBe("连接超时");
    expect(res.latency).toBe(120);
  });
});

describe("network-utils — testHTTPConnection", () => {
  it("fetch 成功 → success", async () => {
    const fetchSpy = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", fetchSpy);
    const res = await testHTTPConnection("http://mock:1");
    expect(res.success).toBe(true);
    expect(fetchSpy).toHaveBeenCalledWith("http://mock:1", expect.objectContaining({ method: "HEAD", mode: "no-cors" }));
  });

  it("AbortError → 连接超时; 其他错误 → 网络不可达", async () => {
    const abortErr = new Error("The operation was aborted");
    abortErr.name = "AbortError";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(abortErr));
    const r1 = await testHTTPConnection("http://mock:1");
    expect(r1.success).toBe(false);
    expect(r1.error).toBe("连接超时");

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const r2 = await testHTTPConnection("http://mock:1");
    expect(r2.error).toBe("网络不可达");
  });
});

/* ============================================================ */

describe("useNetworkConfig", () => {
  async function setup() {
    stubRTC("c=IN IP4 127.0.0.1");
    Object.defineProperty(navigator, "connection", { value: { effectiveType: "4g" }, configurable: true });
    const rendered = renderHookSafe();
    await act(async () => {}); // mount detectNetwork 完成
    return rendered;
  }

  function renderHookSafe() {
    return renderHook(() => useNetworkConfig());
  }

  it("初始: 默认配置 + 挂载自动检测 (127.0.0.1 / wlan0)", async () => {
    const { result } = await setup();
    expect(result.current.config.wsUrl).toBe("ws://192.168.3.45:3113/ws");
    expect(result.current.localIP).toBe("127.0.0.1");
    expect(result.current.interfaces.length).toBe(1);
    expect(result.current.detecting).toBe(false);
    expect(result.current.testStatus).toBe("idle");
  });

  it("updateConfig: serverAddress/port → wsUrl 自动再生; 其余字段不重生成", async () => {
    const { result } = await setup();
    await act(async () => { result.current.updateConfig({ serverAddress: "10.1.1.1" }); });
    expect(result.current.config.wsUrl).toBe("ws://10.1.1.1:3113/ws");
    await act(async () => { result.current.updateConfig({ nasAddress: "nas:9898" }); });
    expect(result.current.config.nasAddress).toBe("nas:9898");
    expect(result.current.config.wsUrl).toBe("ws://10.1.1.1:3113/ws"); // 未被覆盖
  });

  it("save → localStorage 写入; reset → 回默认", async () => {
    const { result } = await setup();
    await act(async () => { result.current.updateConfig({ serverAddress: "10.1.1.1" }); });
    await act(async () => { result.current.save(); }); // save 闭包读取最新 state.config
    expect(JSON.parse(localStorage.getItem("network_config")!).serverAddress).toBe("10.1.1.1");
    await act(async () => { result.current.reset(); });
    expect(result.current.config.serverAddress).toBe("192.168.3.45");
    expect(result.current.testStatus).toBe("idle");
    expect(localStorage.getItem("network_config")).toBeNull();
  });

  it("testConnection: 成功 → success 状态; 失败 → failed + error", async () => {
    const { result } = await setup();
    const p1 = act(async () => { await result.current.testConnection(); });
    await act(async () => { MockWS.instances[0].onopen!(); });
    await p1;
    expect(result.current.testStatus).toBe("success");
    expect(result.current.testLatency).toBeGreaterThanOrEqual(0);
    expect(result.current.testError).toBe("");

    const p2 = act(async () => { await result.current.testConnection(); });
    await act(async () => { MockWS.instances[1].onerror!(); });
    await p2;
    expect(result.current.testStatus).toBe("failed");
    expect(result.current.testError).toBe("连接被拒绝");
  });
});

/* ============================================================ */

let onClose: () => void;
function openModal() {
  onClose = vi.fn() as unknown as () => void;
  render(<NetworkConfig open={true} onClose={onClose} />);
}
function clickTab(label: string) {
  fireEvent.click(screen.getByText(label));
}

describe("NetworkConfig — 组件", () => {
  it("open=false → 渲染 null; open=true → 标题 + 4 Tab + 底部按钮", () => {
    render(<NetworkConfig open={false} onClose={() => {}} />);
    expect(document.body.textContent).toBe("");

    openModal();
    expect(screen.getByText("网络连接配置")).toBeInTheDocument();
    for (const t of ["自动检测", "WiFi 配置", "手动配置", "连接历史"]) {
      expect(screen.getByText(t)).toBeInTheDocument();
    }
    expect(screen.getByText("测试连接")).toBeInTheDocument();
    expect(screen.getByText("保存配置")).toBeInTheDocument();
    expect(screen.getByText("重置默认")).toBeInTheDocument();
    // backdrop 点击关闭
    const backdrop = document.querySelector("div.absolute.inset-0")!;
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
    // X 按钮
    const xBtn = screen.getByText("网络连接配置").closest("div")!.parentElement!.querySelector("button");
    fireEvent.click(xBtn!);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("auto Tab: 本机 IP / 接口列表 / 在线状态 / 刷新检测", async () => {
    stubRTC("c=IN IP4 127.0.0.1");
    Object.defineProperty(navigator, "connection", { value: { effectiveType: "4g" }, configurable: true });
    openModal();
    await waitFor(() => {
      expect(screen.getAllByText("127.0.0.1").length).toBeGreaterThan(0);
    });
    // CI 慢机上接口列表/在线状态/网络类型晚于本机 IP 一拍到达（独立异步流）——
    // 同步 getByText 在 CI 两次同点位失败根因（run 49941434717/49948231078），
    // 统一 waitFor 等待完整渲染批次
    await waitFor(() => {
      expect(screen.getByText(/wlan0 \(WiFi\)/)).toBeInTheDocument();
      expect(screen.getByText("网络已连接")).toBeInTheDocument();
      expect(screen.getByText(/检测到的网络类型：4g/)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText("刷新检测"));
    await waitFor(() => {
      expect(screen.getAllByText("127.0.0.1").length).toBeGreaterThan(0);
    });
  });

  it("manual Tab: 三个输入 + wsUrl 自动生成; 保存 toast", async () => {
    openModal();
    clickTab("手动配置");
    const serverInput = screen.getByPlaceholderText("192.168.3.45");
    fireEvent.change(serverInput, { target: { value: "10.9.8.7" } });
    // useNetworkConfig.updateConfig 自动生成 wsUrl
    await waitFor(() => {
      expect(screen.getAllByDisplayValue("ws://10.9.8.7:3113/ws").length).toBeGreaterThan(0);
    });
    const portInput = screen.getByPlaceholderText("3113");
    fireEvent.change(portInput, { target: { value: "9999" } });
    await waitFor(() => {
      expect(screen.getAllByDisplayValue("ws://10.9.8.7:9999/ws").length).toBeGreaterThan(0);
    });
    fireEvent.click(screen.getByText("保存配置"));
    expect(toast.success).toHaveBeenCalledWith("网络配置已保存", expect.objectContaining({ description: "WebSocket: ws://10.9.8.7:9999/ws" }));
    // 重置默认
    fireEvent.click(screen.getByText("重置默认"));
    await waitFor(() => {
      expect(screen.getByPlaceholderText("192.168.3.45").getAttribute("value")).toBe("192.168.3.45");
    });
  });

  it("测试连接: 成功/失败 toast 分支", async () => {
    openModal();
    const p = act(async () => { fireEvent.click(screen.getByText("测试连接")); });
    await act(async () => { MockWS.instances[0].onopen!(); });
    await p;
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("连接成功"), expect.anything());

    const p2 = act(async () => { fireEvent.click(screen.getByText("测试连接")); });
    await act(async () => { MockWS.instances[1].onerror!(); });
    await p2;
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("连接失败: 连接被拒绝"), expect.anything());
  });

  it("wifi Tab: 扫描 (fake timers) → 网络列表渲染 + 连接/密码/断开", async () => {
    vi.useFakeTimers();
    openModal();
    clickTab("WiFi 配置");
    expect(screen.getByText(/请点击"扫描网络"发现可用 WiFi/)).toBeInTheDocument();
    fireEvent.click(screen.getByText("扫描网络"));
    await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("扫描完成，发现 6 个网络"), expect.anything());
    expect(screen.getByText("YYC3-Matrix-5G")).toBeInTheDocument();
    expect(screen.getByText(/WPA3 · 92%/)).toBeInTheDocument();

    // 连接: 点击「连接」→ 密码输入 → 确认
    const connectBtns = screen.getAllByText("连接").filter((b) => b.closest("button")?.textContent === "连接");
    fireEvent.click(connectBtns[0]);
    expect(screen.getByText("输入密码")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("WiFi 密码"), { target: { value: "secret123" } });
    fireEvent.click(screen.getAllByText("连接").pop()!);
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(toast.success).toHaveBeenCalledWith("已连接到 YYC3-Matrix-5G", expect.anything());
    // 连接后出现「断开」
    fireEvent.click(screen.getByText("断开"));
    expect(toast.info).toHaveBeenCalledWith("已断开 YYC3-Matrix-5G");
  });

  it("wifi 连接时保留已存密码 (输入为空回退 target.password)", async () => {
    vi.useFakeTimers();
    wifiNetworkStore.add({ ssid: "Saved-Net", signal: 80, security: "WPA2", connected: false, password: "old-pass" });
    openModal();
    clickTab("WiFi 配置");
    fireEvent.click(screen.getAllByText("连接")[0]);
    fireEvent.click(screen.getAllByText("连接").pop()!);
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    const stored = wifiNetworkStore.getAll().find((n) => n.ssid === "Saved-Net");
    expect(stored?.password).toBe("old-pass");
    expect(stored?.connected).toBe(true);
  });

  it("history Tab: 自动重连开关/间隔/重试钳制 + 优先 SSID + 历史列表与重连", async () => {
    vi.useFakeTimers();
    wifiNetworkStore.add({ ssid: "Hist-A", signal: 66, security: "WPA2", connected: false, lastConnectedAt: Date.now() - 1000 });
    wifiNetworkStore.add({ ssid: "Hist-B", signal: 90, security: "WPA3", connected: true, lastConnectedAt: Date.now() });
    openModal();
    clickTab("连接历史");
    expect(screen.getByText("自动重连设置")).toBeInTheDocument();
    // 开关切换 → toast 保存
    fireEvent.click(screen.getByTitle("已启用 - 点击关闭"));
    expect(toast.success).toHaveBeenCalledWith("自动重连设置已保存", expect.anything());
    fireEvent.click(screen.getByTitle("已启用"));
    expect(toast.success).toHaveBeenCalled();
    // preferredSsid 输入
    fireEvent.change(screen.getByPlaceholderText("Hist-B"), { target: { value: "Hist-A" } });
    expect(toast.success).toHaveBeenCalled();
    // 重连间隔 -/+ 钳制
    const minus = screen.getAllByRole("button").filter((b) => b.textContent === "-");
    const plus = screen.getAllByRole("button").filter((b) => b.textContent === "+");
    expect(screen.getByText(/5s/)).toBeInTheDocument(); // 默认 5s
    fireEvent.click(minus[0]); // 4
    expect(screen.getByText(/4s/)).toBeInTheDocument();
    for (let i = 0; i < 60; i++) fireEvent.click(plus[0]); // 钳制 60
    expect(screen.getByText(/60s/)).toBeInTheDocument();
    // 最大重试钳制 (默认 10)
    fireEvent.click(minus[1]); // 9
    expect(screen.getByText("9")).toBeInTheDocument();
    for (let i = 0; i < 45; i++) fireEvent.click(plus[1]); // 钳制 50
    expect(screen.getByText("50")).toBeInTheDocument();
    // 历史列表 (Hist-A/Hist-B) + 重连按钮
    expect(screen.getByText("Hist-A")).toBeInTheDocument();
    expect(screen.getByText("当前连接")).toBeInTheDocument();
    const reconnect = screen.getAllByText("重连")[0];
    fireEvent.click(reconnect);
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(toast.success).toHaveBeenCalledWith("已连接到 Hist-A", expect.anything());
    // 空历史状态
    wifiNetworkStore.reset();
    cleanup();
    openModal();
    clickTab("连接历史");
    expect(screen.getByText("暂无连接历史记录")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("自动")).toBeInTheDocument();
  });
});
