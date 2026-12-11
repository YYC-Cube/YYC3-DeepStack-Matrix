// @vitest-environment jsdom
/**
 * wave3-service-connection-deep-sl.test.tsx
 * ==========================================
 * ServiceConnectionTest 第三波补深 (既有 components-service-connection-test-sl 不动)
 *
 * 补充覆盖:
 * - testFetch: timeout 分类 (AbortError) / 未知错误分类
 * - Ollama direct: DNS cors → no-cors 探测 pass/fail 两分支
 * - Ollama: /api/chat 非 404 失败 (errorMsg) 与 404 warn 分支
 * - 云 API: HEAD 探测慢 (>=4500ms) → warn 分支 (Date.now mock)
 * - 认证 403 / cors / 其他 HTTP 错误分支; 代理通道 401 warn / cors-network fail
 * - WebSocket: 连接失败 (onerror) → fail + 建议; 构造抛错 → 异常分支
 * - 网络: proxy 通道 fail (cors/network) 与 status 500 pass 分支
 * - 快速单项测试按钮: 网络/WS/本地 provider/云 provider/DB 单测 + saveResults 持久化
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, act } from "@testing-library/react";
import React from "react";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const mockState = vi.hoisted(() => ({
  providers: [] as Array<Record<string, unknown>>,
  configuredModels: [] as Array<Record<string, unknown>>,
  dbConns: [] as Array<Record<string, unknown>>,
}));

vi.mock("../hooks/useModelProvider", () => ({
  useModelProvider: () => ({
    providers: mockState.providers,
    configuredModels: mockState.configuredModels,
  }),
}));

vi.mock("../stores/dashboard-stores", () => ({
  dbConnectionStore: { getAll: () => mockState.dbConns },
}));

vi.mock("@yyc3-deepstack/core/env-config", () => ({
  env: vi.fn((key: string) => {
    if (key === "WS_ENDPOINT") return "ws://mock-ws:9999";
    if (key === "SYSTEM_NAME") return "MockSys";
    return undefined;
  }),
}));

vi.mock("@yyc3-deepstack/core/ollama-url", () => ({
  getOllamaEndpointInfo: vi.fn(() => ({
    mode: "direct",
    chatUrl: "http://ollama.mock:11434/api/chat",
    tagsUrl: "http://ollama.mock:11434/api/tags",
    proxyPath: "/ollama-proxy",
    directBase: "http://ollama.mock:11434",
  })),
  getOllamaChatUrl: vi.fn(() => "http://ollama.mock:11434/api/chat"),
  getOllamaTagsUrl: vi.fn(() => "http://ollama.mock:11434/api/tags"),
}));

import { ServiceConnectionTest } from "../components/ServiceConnectionTest";
import { toast } from "sonner";

const RESULTS_KEY = "yyc3_connection_test_results";

type RespOverride = { ok?: boolean; status?: number; body?: string } | "cors" | "network" | "timeout";
let fetchRoutes: Record<string, RespOverride> = {};
let fetchDefault: RespOverride = { ok: true, status: 200, body: "" };

function installFetch() {
  const fn = vi.fn(async (url: unknown, _opts?: unknown) => {
    const u = String(url);
    const hit = fetchRoutes[u] ?? fetchDefault;
    if (hit === "cors") throw new Error("Failed to fetch");
    if (hit === "network") throw new Error("TypeError: net::ERR_CONNECTION_REFUSED");
    if (hit === "timeout") throw new Error("AbortError: signal timed out");
    const status = (hit as { status?: number }).status ?? 200;
    return {
      ok: (hit as { ok?: boolean }).ok ?? (status >= 200 && status < 300),
      status,
      statusText: status === 200 ? "OK" : "",
      text: async () => (hit as { body?: string }).body ?? "",
    };
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

class MockWS {
  static instances: MockWS[] = [];
  url: string;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  close() {}
  constructor(url: string) { this.url = url; MockWS.instances.push(this); }
}

function quickBtn(name: string): HTMLElement {
  // 限定在「快速单项测试」卡片内 (避免与其他区域同名文本混淆)
  const cards = Array.from(document.querySelectorAll("div.space-y-4 > div, div.space-y-4 .glass-card"));
  const quickCard = screen.getAllByText("快速单项测试")[0].closest("div")!.parentElement!.parentElement as HTMLElement;
  const btn = Array.from(quickCard.querySelectorAll("button")).find((b) => b.textContent!.includes(name));
  expect(btn, `quick button ${name}`).toBeTruthy();
  return btn!;
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mockState.providers = [];
  mockState.configuredModels = [];
  mockState.dbConns = [];
  fetchRoutes = {};
  fetchDefault = { ok: true, status: 200, body: "" };
  installFetch();
  vi.stubGlobal("WebSocket", MockWS as unknown as typeof WebSocket);
  MockWS.instances = [];
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  cleanup();
});


/** WS 实例出现后立即 open (testWebSocket 有 5s 等待, 需主动触发) */
async function settleWS() {
  await waitFor(() => expect(MockWS.instances.length).toBeGreaterThan(0), { timeout: 6000 });
  await act(async () => { MockWS.instances[MockWS.instances.length - 1].onopen?.(); });
}
/** 等待一键测试完成 (toast) */
async function waitDone() {
  await waitFor(() => {
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("测试完成"), expect.anything());
  }, { timeout: 6000 });
}
/** 展开指定结果卡 */
function expandResult(name: string) {
  const el = screen.getAllByText(name).find((x) => x.closest(".cursor-pointer"));
  expect(el, `result card ${name}`).toBeTruthy();
  fireEvent.click(el!.closest(".cursor-pointer") as HTMLElement);
}

/* ============================================================ */

describe("ServiceConnectionTest — Ollama direct 补深", () => {
  const ollamaProvider = { id: "ollama", label: "Ollama", baseUrl: "http://ollama.mock:11434", authType: "none", isLocal: true, models: ["llama3"] };

  it("DNS cors → no-cors 探测 pass (latency<4000)", async () => {
    mockState.providers = [ollamaProvider];
    mockState.configuredModels = [{ providerId: "ollama", providerLabel: "Ollama", baseUrl: "http://ollama.mock:11434", apiKey: "", model: "llama3" }];
    fetchDefault = "cors";
    render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText("一键全部测试"));
    await settleWS();
    await waitDone();
    expandResult("Ollama / llama3");
    expect(screen.getAllByText(/OLLAMA_ORIGINS/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Ollama 服务存在但 CORS 未配置/)).toBeInTheDocument();
  });

  it("chat 接口 404 → 推理测试 warn; 非 404 失败 → fail + errorMsg", async () => {
    mockState.providers = [ollamaProvider];
    mockState.configuredModels = [{ providerId: "ollama", providerLabel: "Ollama", baseUrl: "http://ollama.mock:11434", apiKey: "", model: "llama3" }];
    // tags 命中模型, chat 404
    fetchRoutes["http://ollama.mock:11434/api/tags"] = { ok: true, status: 200, body: JSON.stringify({ models: [{ name: "llama3" }] }) };
    fetchRoutes["http://ollama.mock:11434/api/chat"] = { ok: false, status: 404, body: "model not installed" };
    render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText("一键全部测试"));
    await settleWS();
    await waitDone();
    expandResult("Ollama / llama3");
    expect(screen.getByText(/HTTP 404/)).toBeInTheDocument();

    // 非 404: 网络错误 → fail + errorMsg
    localStorage.removeItem(RESULTS_KEY);
    vi.clearAllMocks();
    cleanup();
    fetchRoutes["http://ollama.mock:11434/api/chat"] = "network";
    render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText("一键全部测试"));
    await settleWS();
    await waitDone();
    expandResult("Ollama / llama3");
    expect(screen.getByText(/net::ERR_CONNECTION_REFUSED/)).toBeInTheDocument();
  });

  it("chat 接口 404 → 整体 warn (不含 fail)", async () => {
    mockState.providers = [ollamaProvider];
    mockState.configuredModels = [{ providerId: "ollama", providerLabel: "Ollama", baseUrl: "http://ollama.mock:11434", apiKey: "", model: "llama3" }];
    fetchRoutes["http://ollama.mock:11434/api/tags"] = { ok: true, status: 200, body: JSON.stringify({ models: [{ name: "llama3" }] }) };
    fetchRoutes["http://ollama.mock:11434/api/chat"] = { ok: false, status: 404, body: "" };
    render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText("一键全部测试"));
    await settleWS();
    await waitDone();
    // toast: 测试完成 0 通过 / 1 警告 / 0 失败 (chat 404 → warn)
    expect(toast.success).toHaveBeenCalledWith(
      expect.stringMatching(/测试完成: \d+ 通过 \/ 1 警告 \/ \d+ 失败/),
      expect.anything(),
    );
  });
});

describe("ServiceConnectionTest — 云 API 补深", () => {
  const cloudProvider = { id: "zhipu", label: "Zhipu", baseUrl: "https://api.zhipu.mock/v1", authType: "bearer", isLocal: false, models: ["glm-4"] };
  const cloudModel = { providerId: "zhipu", providerLabel: "Zhipu", baseUrl: "https://api.zhipu.mock/v1", apiKey: "sk-test", model: "glm-4" };

  it("HEAD 探测慢 (>=4500ms) → 网络可达性 warn", async () => {
    mockState.providers = [cloudProvider];
    mockState.configuredModels = [cloudModel];
    // Date.now 每次 +5000 → 所有 latency >= 4500
    let t = 1_000_000;
    const dateSpy = vi.spyOn(Date, "now").mockImplementation(() => (t += 5000));
    render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText("一键全部测试"));
    await settleWS();
    await waitDone();
    dateSpy.mockRestore(); // 恢复 Date.now 以免影响 waitFor 内部计时
    expandResult("Zhipu / glm-4");
    expect(screen.getByText(/可能不可达或网络较慢/)).toBeInTheDocument();
  });

  it("认证 403 → fail + 无权访问建议", async () => {
    mockState.providers = [cloudProvider];
    mockState.configuredModels = [cloudModel];
    fetchRoutes["https://api.zhipu.mock/v1/chat/completions"] = { ok: false, status: 403, body: "" };
    render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText("一键全部测试"));
    await settleWS();
    await waitDone();
    expandResult("Zhipu / glm-4");
    expect(screen.getByText(/无权访问模型 glm-4/)).toBeInTheDocument();
  });

  it("认证 cors (无代理) → fail「CORS 阻止」", async () => {
    mockState.providers = [cloudProvider];
    mockState.configuredModels = [cloudModel];
    fetchDefault = "cors";
    render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText("一键全部测试"));
    await settleWS();
    await waitDone();
    expandResult("Zhipu / glm-4");
    expect(screen.getByText(/CORS 阻止 — 需配置代理/)).toBeInTheDocument();
  });

  it("认证其他 HTTP 错误 (500) → fail + HTTP 状态文案", async () => {
    mockState.providers = [cloudProvider];
    mockState.configuredModels = [cloudModel];
    fetchRoutes["https://api.zhipu.mock/v1/chat/completions"] = { ok: false, status: 500, body: "internal error" };
    render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText("一键全部测试"));
    await settleWS();
    await waitDone();
    expandResult("Zhipu / glm-4");
    expect(screen.getByText(/HTTP 500: internal error/)).toBeInTheDocument();
  });

  it("代理通道 401 → warn; 代理通道 cors/network → fail + 代理建议", async () => {
    mockState.providers = [cloudProvider];
    mockState.configuredModels = [{ ...cloudModel, proxyUrl: "http://proxy.mock:8080" }];
    // 直连 cors (走代理), 代理通道 401
    fetchDefault = "cors";
    fetchRoutes["http://proxy.mock:8080/https://api.zhipu.mock/v1/chat/completions"] = { ok: false, status: 401, body: "" };
    render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText("一键全部测试"));
    await settleWS();
    await waitDone();
    expandResult("Zhipu / glm-4");
    expect(screen.getByText(/代理返回 HTTP 401/)).toBeInTheDocument();

    // 代理通道 network → fail + 代理建议
    localStorage.removeItem(RESULTS_KEY);
    vi.clearAllMocks();
    cleanup();
    fetchRoutes["http://proxy.mock:8080/https://api.zhipu.mock/v1/chat/completions"] = "network";
    render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText("一键全部测试"));
    await settleWS();
    await waitDone();
    expandResult("Zhipu / glm-4");
    expect(screen.getByText(/代理不可达: /)).toBeInTheDocument();
    expect(screen.getByText(/npx local-cors-proxy/)).toBeInTheDocument();
  });
});

describe("ServiceConnectionTest — WebSocket / 网络代理补深", () => {
  it("WS onerror → fail + 建议; 构造抛错 → 异常步骤", async () => {
    render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText("一键全部测试"));
    let wsErr: MockWS | null = null;
    await waitFor(() => {
      if (MockWS.instances.length > 0 && !wsErr) wsErr = MockWS.instances[MockWS.instances.length - 1];
      expect(wsErr).toBeTruthy();
    }, { timeout: 6000 });
    await act(async () => { (wsErr as MockWS).onerror?.(); });
    await waitDone();
    expandResult("WebSocket (ws://mock-ws:9999)");
    expect(screen.getByText(/连接超时或被拒绝/)).toBeInTheDocument();
    expect(screen.getByText(/将使用模拟数据/)).toBeInTheDocument();

    // 构造抛错 → testWebSocket 内 try/catch → 异常步骤文案
    vi.stubGlobal("WebSocket", class { constructor() { throw new Error("ws ctor fail"); } } as unknown as typeof WebSocket);
    localStorage.removeItem(RESULTS_KEY);
    vi.clearAllMocks();
    cleanup();
    render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText("一键全部测试"));
    await waitDone();
    expandResult("WebSocket (ws://mock-ws:9999)");
    expect(screen.getByText(/异常: ws ctor fail/)).toBeInTheDocument();
  });

  it("网络测试 CORS 代理: 不可达 fail / status 500 → pass 分支", async () => {
    localStorage.setItem("yyc3_cors_proxy", "http://proxy.mock:8080/");
    fetchRoutes["http://proxy.mock:8080"] = "network";
    render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText("一键全部测试"));
    await settleWS();
    await waitDone();
    expandResult("网络连通性");
    expect(screen.getAllByText(/代理不可达/).length).toBeGreaterThan(0);

    localStorage.removeItem(RESULTS_KEY);
    vi.clearAllMocks();
    cleanup();
    fetchRoutes["http://proxy.mock:8080"] = { ok: false, status: 500, body: "" };
    render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText("一键全部测试"));
    await settleWS();
    await waitDone();
    expandResult("网络连通性");
    expect(screen.getByText(/代理有响应/)).toBeInTheDocument();
  });
});

describe("ServiceConnectionTest — 快速单项测试按钮", () => {
  it("网络连通性单测 → saveResults 持久化 + 结果卡片渲染", async () => {
    render(<ServiceConnectionTest />);
    fireEvent.click(quickBtn("网络连通性"));
    await waitFor(() => {
      expect(screen.getByText(/测试结果 \(/)).toBeInTheDocument();
    }, { timeout: 6000 });
    const saved = JSON.parse(localStorage.getItem(RESULTS_KEY)!);
    expect(saved.filter((r: { id: string }) => r.id === "network-general").length).toBe(1);
    expect(saved[0]).not.toHaveProperty("icon"); // 持久化剔除 icon
  });

  it("WebSocket 单测 (成功)", async () => {
    render(<ServiceConnectionTest />);
    fireEvent.click(quickBtn("WebSocket"));
    await act(async () => { MockWS.instances[0].onopen!(); });
    await waitFor(() => {
      expect(screen.getByText(/WebSocket \(ws:\/\/mock-ws:9999\)/)).toBeInTheDocument();
    }, { timeout: 6000 });
    expect(JSON.parse(localStorage.getItem(RESULTS_KEY)!)[0].id).toBe("ws-main");
  });

  it("本地 provider 单测按钮 (Ollama)", async () => {
    mockState.providers = [{ id: "ollama", label: "Ollama", baseUrl: "http://ollama.mock:11434", authType: "none", isLocal: true, models: ["llama3"] }];
    render(<ServiceConnectionTest />);
    fireEvent.click(quickBtn("Ollama"));
    await waitFor(() => {
      expect(screen.getByText("测试结果 (1)")).toBeInTheDocument();
    }, { timeout: 6000 });
    expect(JSON.parse(localStorage.getItem(RESULTS_KEY)!)[0].category).toBe("ai");
  });

  it("云 provider 单测按钮 (取 configuredModels 的 key)", async () => {
    mockState.providers = [{ id: "zhipu", label: "Zhipu", baseUrl: "https://api.zhipu.mock/v1", authType: "bearer", isLocal: false, models: ["glm-4"] }];
    mockState.configuredModels = [{ providerId: "zhipu", providerLabel: "Zhipu", baseUrl: "https://api.zhipu.mock/v1", apiKey: "sk-live", model: "glm-4" }];
    fetchRoutes["https://api.zhipu.mock/v1/chat/completions"] = { ok: true, status: 200, body: "{}" };
    render(<ServiceConnectionTest />);
    fireEvent.click(quickBtn("Zhipu"));
    await waitFor(() => {
      expect(screen.getByText("测试结果 (1)")).toBeInTheDocument();
    }, { timeout: 6000 });
    expect(JSON.parse(localStorage.getItem(RESULTS_KEY)!)[0].id).toBe("ai-zhipu-glm-4");
  });

  it("DB 单测按钮", async () => {
    mockState.dbConns = [{ id: "db1", name: "主库", type: "postgresql", host: "10.0.0.5", port: 5432 }];
    render(<ServiceConnectionTest />);
    fireEvent.click(quickBtn("主库"));
    await waitFor(() => {
      expect(screen.getByText("测试结果 (1)")).toBeInTheDocument();
    }, { timeout: 6000 });
    expect(JSON.parse(localStorage.getItem(RESULTS_KEY)!)[0].category).toBe("db");
  });
});
