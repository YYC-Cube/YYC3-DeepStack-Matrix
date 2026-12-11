// @vitest-environment jsdom
/**
 * components-service-connection-test-sl.test.tsx
 * ===============================================
 * ServiceConnectionTest 分支/语句覆盖深测
 *
 * 覆盖:
 * - 渲染: header / 环境检测面板 (本地部署/macOS 分支) / 统计卡 / 空态 / 快速单项测试 / 诊断参考
 * - 结果持久化: localStorage 载入 (合法/非法 JSON) / 保存 / 清空
 * - CORS 代理: 面板开合 / 输入保存 / 清除 (localStorage 持久化)
 * - testFetch 错误分类: cors / network / timeout
 * - AI Provider: 本地 Ollama (direct 模式 / 模型缺失 warn) / 云 API
 *   (HEAD 探测 / CORS 预检通过与失败 / API Key 认证 401 / skip / 代理通道)
 * - WebSocket: 连接成功 / 失败 (含建议)
 * - 网络: navigator.onLine 两分支 / 内网网关 / 外网
 * - DB: redis/mongodb skip, sqlite warn, postgresql TCP 探测 + REST 端口
 * - 一键全部测试 (含停止测试 abort 分支) / 单项按钮
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, act } from "@testing-library/react";
import React from "react";

// ── mocks ──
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

// ── helpers ──
type RespOverride = { ok?: boolean; status?: number; body?: string } | "cors" | "network" | "timeout";
let fetchRoutes: Record<string, RespOverride> = {};
let fetchDefault: RespOverride = { ok: true, status: 200, body: "" };

function makeRes(o: Exclude<RespOverride, string>): Record<string, unknown> {
  const status = o.status ?? 200;
  return {
    ok: o.ok ?? (status >= 200 && status < 300),
    status,
    statusText: status === 200 ? "OK" : "",
    text: async () => o.body ?? "",
  };
}

function installFetch() {
  const fn = vi.fn(async (url: unknown, _opts?: unknown) => {
    const u = String(url);
    const hit = fetchRoutes[u] ?? fetchDefault;
    if (hit === "cors") throw new Error("Failed to fetch");
    if (hit === "network") throw new Error("TypeError: net::ERR_CONNECTION_REFUSED");
    if (hit === "timeout") throw new Error("AbortError: signal timed out");
    return makeRes(hit);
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
  constructor(url: string) { this.url = url; MockWS.instances.push(this); }
  close() { /* noop */ }
}

function seedResults(items: Array<Record<string, unknown>>) {
  localStorage.setItem(RESULTS_KEY, JSON.stringify(items));
}

const baseResult = (over: Record<string, unknown>): Record<string, unknown> => ({
  id: "network-general",
  category: "network",
  name: "网络连通性",
  icon: "div",
  color: "#00d4ff",
  steps: [{ label: "浏览器网络状态", status: "pass", detail: "ok", latencyMs: 5, timestamp: 1 }],
  overallStatus: "pass",
  startedAt: 1000,
  completedAt: 1042,
  ...over,
});


function resultHeader(name: string): HTMLElement {
  const el = screen.getAllByText(name).find((x) => x.closest(".cursor-pointer"));
  expect(el, `result card ${name}`).toBeDefined();
  return el!.closest(".cursor-pointer") as HTMLElement;
}
function quickBtn(name: string): HTMLElement {
  return screen.getAllByText(name)[0].closest("button") as HTMLElement;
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

function openProxyPanel() {
  fireEvent.click(screen.getByText("CORS 代理"));
  return screen.getByPlaceholderText("http://localhost:8080");
}

describe("ServiceConnectionTest — 渲染与静态分支", () => {
  it("渲染 header / 统计 (0) / 空态 / 快速测试区 / 诊断参考", () => {
    render(<ServiceConnectionTest />);
    expect(screen.getByText("全链路服务连接测试")).toBeInTheDocument();
    expect(screen.getByText(/MockSys · AI \/ DB \/ WS \/ Network/)).toBeInTheDocument();
    expect(screen.getByText("点击「一键全部测试」开始诊断")).toBeInTheDocument();
    expect(screen.getByText(/将测试: 0 个 AI 服务商 · 0 个数据库/)).toBeInTheDocument();
    expect(screen.getByText("快速单项测试")).toBeInTheDocument();
    expect(screen.getByText("诊断参考")).toBeInTheDocument();
    expect(screen.getByText("CORS 跨域问题")).toBeInTheDocument();
    // 环境检测: localhost → 本地部署徽标
    expect(screen.getByText("本地部署")).toBeInTheDocument();
    expect(screen.queryByText("沙箱环境")).toBeNull();
    // 统计卡 4 个
    expect(screen.getByText("测试项")).toBeInTheDocument();
    expect(screen.getByText("通过")).toBeInTheDocument();
    expect(screen.getByText("警告")).toBeInTheDocument();
    expect(screen.getByText("失败")).toBeInTheDocument();
  });

  it("UA 含 Mac → 显示 macOS launchctl 配置卡片; 复制按钮走剪贴板", async () => {
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
    Object.defineProperty(navigator, "userAgent", { value: "Mozilla/5.0 (Macintosh) jsdom", configurable: true });
    render(<ServiceConnectionTest />);
    expect(screen.getByText("macOS 永久设置 (launchctl)")).toBeInTheDocument();
    // 精确 origin 复制
    const copyBtns = screen.getAllByText("复制");
    fireEvent.click(copyBtns[0]);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining("OLLAMA_ORIGINS")));
  });

  it("localStorage 载入历史结果 → 统计与列表渲染; 点击展开 steps/suggestion", () => {
    seedResults([
      baseResult({ id: "r1", name: "结果一", overallStatus: "pass" }),
      baseResult({ id: "r2", category: "db", name: "主数据库 (postgresql)", overallStatus: "fail", suggestion: "部署 REST 代理" }),
      baseResult({ id: "r3", name: "结果三", overallStatus: "warn" }),
    ]);
    render(<ServiceConnectionTest />);
    expect(screen.getByText("测试结果 (3)")).toBeInTheDocument();
    expect(screen.getByText("结果一")).toBeInTheDocument();
    expect(screen.getByText("主数据库 (postgresql)")).toBeInTheDocument();
    // 展开第二条 (fail): 显示 step + suggestion
    fireEvent.click(screen.getByText("主数据库 (postgresql)"));
    expect(screen.getByText("浏览器网络状态")).toBeInTheDocument();
    expect(screen.getByText("部署 REST 代理")).toBeInTheDocument();
    expect(screen.getByText("5ms")).toBeInTheDocument(); // latencyMs
    // 收起
    fireEvent.click(screen.getByText("主数据库 (postgresql)"));
    expect(screen.queryByText("部署 REST 代理")).toBeNull();
  });

  it("localStorage 存非法 JSON → loadResults catch 返回空 (空态)", () => {
    localStorage.setItem(RESULTS_KEY, "{broken-json");
    render(<ServiceConnectionTest />);
    expect(screen.getByText("点击「一键全部测试」开始诊断")).toBeInTheDocument();
  });

  it("2026-12-12 修复回归: 持久化剔除 icon, 带历史结果重挂载不再崩溃", () => {
    // 原缺陷: icon (lucide forwardRef 组件) 被原样 JSON.stringify → 反序列化为 {} (truthy)
    // → <CategoryIcon/> 收到非法元素类型 → 带历史结果刷新页面即崩; 已改持久化剔除 icon + 按 category 映射
    mockState.dbConns = [{ id: "db-r", name: "缓存", type: "redis", host: "h", port: 1 }];
    const r1 = render(<ServiceConnectionTest />);
    fireEvent.click(quickBtn("缓存"));
    return waitFor(() => expect(screen.getByText("测试结果 (1)")).toBeInTheDocument()).then(() => {
      r1.unmount();
      const saved = JSON.parse(localStorage.getItem(RESULTS_KEY)!);
      expect(saved[0]).not.toHaveProperty("icon"); // 持久化已剔除组件引用
      const r2 = render(<ServiceConnectionTest />);
      expect(screen.getByText("测试结果 (1)")).toBeInTheDocument(); // 重挂载不崩且恢复历史
      r2.unmount();
    });
  });

  it("清空按钮: 结果清空 + localStorage 移除 + toast", () => {
    seedResults([baseResult({ id: "r1" })]);
    render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText("清空"));
    expect(screen.queryByText("测试结果 (1)")).toBeNull();
    expect(localStorage.getItem(RESULTS_KEY)).toBeNull();
    expect(toast.info).toHaveBeenCalledWith("测试结果已清空", expect.any(Object));
  });
});

describe("ServiceConnectionTest — CORS 代理配置", () => {
  it("面板开合; 输入保存到 localStorage; 清除按钮移除", () => {
    render(<ServiceConnectionTest />);
    const input = openProxyPanel();
    expect(screen.getByText("CORS 代理配置")).toBeInTheDocument();
    expect(screen.getByText(/npx cors-anywhere/)).toBeInTheDocument();
    fireEvent.change(input, { target: { value: "http://proxy:8080" } });
    expect(localStorage.getItem("yyc3_cors_proxy")).toBe("http://proxy:8080");
    // 清除
    fireEvent.click(input.parentElement!.querySelector("button")!);
    expect(localStorage.getItem("yyc3_cors_proxy")).toBeNull();
    expect((screen.getByPlaceholderText("http://localhost:8080") as HTMLInputElement).value).toBe("");
  });

  it("初始 proxyUrl 从 localStorage 恢复", () => {
    localStorage.setItem("yyc3_cors_proxy", "http://seeded:1234");
    render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText("CORS 代理"));
    expect((screen.getByPlaceholderText("http://localhost:8080") as HTMLInputElement).value).toBe("http://seeded:1234");
  });
});

describe("ServiceConnectionTest — 网络连通性测试", () => {
  it("在线 + 内网/外网可达 → pass; 代理可达步骤", async () => {
    localStorage.setItem("yyc3_cors_proxy", "http://proxy:8080");
    render(<ServiceConnectionTest />);
    fireEvent.click(quickBtn("网络连通性"));
    await waitFor(() => expect(screen.getByText("测试结果 (1)")).toBeInTheDocument());
    const saved = JSON.parse(localStorage.getItem(RESULTS_KEY)!);
    expect(saved[0].id).toBe("network-general");
    expect(saved[0].overallStatus).toBe("pass");
    // 展开结果卡
    fireEvent.click(resultHeader("网络连通性"));
    await waitFor(() => expect(screen.getByText("navigator.onLine = true")).toBeInTheDocument());
    expect(screen.getByText(/192\.168\.3\.1 可达/)).toBeInTheDocument();
    expect(screen.getByText("百度 (国内)")).toBeInTheDocument();
    expect(screen.getByText(/代理服务可达/)).toBeInTheDocument();
  });

  it("navigator.onLine=false → fail 步骤 + overall fail", async () => {
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    render(<ServiceConnectionTest />);
    fireEvent.click(quickBtn("网络连通性"));
    await waitFor(() => expect(screen.getByText("测试结果 (1)")).toBeInTheDocument());
    const saved = JSON.parse(localStorage.getItem(RESULTS_KEY)!);
    expect(saved[0].overallStatus).toBe("fail");
    fireEvent.click(resultHeader("网络连通性"));
    expect(await screen.findByText("navigator.onLine = false (离线)")).toBeInTheDocument();
  });

  it("内网网关 network 错误 → skip; 外网超时 → warn (overall warn)", async () => {
    fetchRoutes = {
      "http://192.168.3.1": "network",
      "http://192.168.1.1": "network",
      "https://www.baidu.com": "network",
      "https://www.google.com": "network",
    };
    render(<ServiceConnectionTest />);
    fireEvent.click(quickBtn("网络连通性"));
    await waitFor(() => expect(screen.getByText("测试结果 (1)")).toBeInTheDocument());
    const saved = JSON.parse(localStorage.getItem(RESULTS_KEY)!);
    expect(saved[0].overallStatus).toBe("warn");
    fireEvent.click(resultHeader("网络连通性"));
    expect(await screen.findByText("192.168.3.1 不可达 (非本网段)")).toBeInTheDocument();
    expect(screen.getAllByText(/不可达或超时/).length).toBe(2);
  });
});

describe("ServiceConnectionTest — WebSocket 测试", () => {
  it("连接成功 → pass 步骤", async () => {
    render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText("WebSocket"));
    await waitFor(() => expect(MockWS.instances.length).toBe(1));
    await act(async () => {
      MockWS.instances[0].onopen?.();
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.getByText("测试结果 (1)")).toBeInTheDocument());
    const saved = JSON.parse(localStorage.getItem(RESULTS_KEY)!);
    expect(saved[0].overallStatus).toBe("pass");
    expect(saved[0].name).toBe("WebSocket (ws://mock-ws:9999)");
  });

  it("连接失败 → fail + suggestion", async () => {
    render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText("WebSocket"));
    await waitFor(() => expect(MockWS.instances.length).toBe(1));
    await act(async () => {
      MockWS.instances[0].onerror?.();
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.getByText("测试结果 (1)")).toBeInTheDocument());
    const saved = JSON.parse(localStorage.getItem(RESULTS_KEY)!);
    expect(saved[0].overallStatus).toBe("fail");
    fireEvent.click(screen.getByText("WebSocket (ws://mock-ws:9999)"));
    expect(await screen.findByText(/WebSocket 端点 ws:\/\/mock-ws:9999 不可达/)).toBeInTheDocument();
  });
});

describe("ServiceConnectionTest — AI Provider (本地 Ollama)", () => {
  it("direct 模式: tags 命中模型 → 全部 pass (DNS/端点模式/模型列表/推理测试)", async () => {
    mockState.providers = [{
      id: "ollama", label: "Ollama 本地", baseUrl: "http://ollama.mock:11434",
      authType: "none", isLocal: true, models: ["llama3:8b"],
    }];
    fetchRoutes = {
      "http://ollama.mock:11434/api/tags": { ok: true, body: JSON.stringify({ models: [{ name: "llama3:8b" }, { name: "qwen" }] }) },
      "http://ollama.mock:11434/api/chat": { ok: true, body: "{}" },
    };
    render(<ServiceConnectionTest />);
    fireEvent.click(quickBtn("Ollama 本地"));
    await waitFor(() => expect(screen.getByText("测试结果 (1)")).toBeInTheDocument());
    const saved = JSON.parse(localStorage.getItem(RESULTS_KEY)!);
    expect(saved[0].overallStatus).toBe("pass");
    fireEvent.click(screen.getByText("Ollama 本地 / llama3:8b"));
    expect(await screen.findByText("直连模式: http://ollama.mock:11434/api/tags")).toBeInTheDocument();
    expect(screen.getByText(/模型 llama3:8b 已安装 \(共 2 个模型\)/)).toBeInTheDocument();
    expect(screen.getByText(/模型响应正常/)).toBeInTheDocument();
  });

  it("端点不可达 (network) → fail + 建议 ollama serve; 模型缺失 → warn + pull 建议", async () => {
    mockState.providers = [{
      id: "ollama", label: "Ollama 本地", baseUrl: "http://down:11434",
      authType: "none", isLocal: true, models: ["missing-model"],
    }];
    fetchRoutes = { "http://down:11434/api/tags": "network" };
    render(<ServiceConnectionTest />);
    fireEvent.click(quickBtn("Ollama 本地"));
    await waitFor(() => expect(screen.getByText("测试结果 (1)")).toBeInTheDocument());
    const saved = JSON.parse(localStorage.getItem(RESULTS_KEY)!);
    expect(saved[0].overallStatus).toBe("fail");
    expect(saved[0].suggestion).toContain("ollama serve");
    // 端点恢复但模型缺失 → warn
    fetchRoutes = {
      "http://down:11434/api/tags": { ok: true, body: JSON.stringify({ models: [{ name: "other" }] }) },
      "http://down:11434/api/chat": { ok: true, body: "{}" },
    };
    fireEvent.click(quickBtn("Ollama 本地"));
    await waitFor(() => expect(JSON.parse(localStorage.getItem(RESULTS_KEY)!)[0].overallStatus).toBe("warn"));
    expect(JSON.parse(localStorage.getItem(RESULTS_KEY)!)[0].suggestion).toContain("ollama pull missing-model");
  });
});

describe("ServiceConnectionTest — AI Provider (云 API)", () => {
  function seedCloud(extra: Record<string, unknown> = {}) {
    mockState.providers = [{
      id: "openai", label: "OpenAI", baseUrl: "https://api.openai.com/v1",
      authType: "api-key", isLocal: false, models: ["gpt-4o"], ...extra,
    }];
    mockState.configuredModels = [{
      id: "cm1", providerId: "openai", providerLabel: "OpenAI",
      baseUrl: "https://api.openai.com/v1", model: "gpt-4o", apiKey: "", ...extra,
    }];
  }

  it("无 Key: HEAD 可达 + CORS 预检通过 + 认证 skip → overall pass", async () => {
    seedCloud();
    render(<ServiceConnectionTest />);
    fireEvent.click(quickBtn("OpenAI"));
    await waitFor(() => expect(screen.getByText("测试结果 (1)")).toBeInTheDocument());
    const saved = JSON.parse(localStorage.getItem(RESULTS_KEY)!);
    expect(saved[0].overallStatus).toBe("pass");
    fireEvent.click(screen.getByText("OpenAI / gpt-4o"));
    expect(await screen.findByText(/服务器可达 .*no-cors 探测/)).toBeInTheDocument();
    expect(screen.getByText(/CORS 预检通过/)).toBeInTheDocument();
    expect(screen.getByText("未配置 API Key, 跳过认证测试")).toBeInTheDocument();
  });

  it("CORS 预检被拒 (无代理) → fail + 解决方案建议", async () => {
    seedCloud({ apiKey: "sk-test-12345678" });
    fetchRoutes = {
      "https://api.openai.com/v1/chat/completions": "cors",
      "https://api.openai.com/v1": { ok: true },
    };
    render(<ServiceConnectionTest />);
    fireEvent.click(quickBtn("OpenAI"));
    await waitFor(() => expect(screen.getByText("测试结果 (1)")).toBeInTheDocument());
    const saved = JSON.parse(localStorage.getItem(RESULTS_KEY)!);
    expect(saved[0].overallStatus).toBe("fail");
    expect(saved[0].suggestion).toContain("浏览器安全策略阻止前端直接调用 OpenAI API");
    fireEvent.click(screen.getByText("OpenAI / gpt-4o"));
    expect(await screen.findByText("CORS 预检被拒绝 — 浏览器禁止直接调用此 API")).toBeInTheDocument();
    // 401 认证失败分支
    fetchRoutes = { "https://api.openai.com/v1/chat/completions": { status: 401, body: "Unauthorized" } };
    fireEvent.click(quickBtn("OpenAI"));
    await waitFor(() => expect(JSON.parse(localStorage.getItem(RESULTS_KEY)!)[0].steps.some((s: { label: string; detail: string }) => s.label === "API Key 认证" && s.detail === "API Key 无效或已过期")).toBe(true));
  });

  it("配置代理: CORS fail 但代理通道成功 → 代理步骤 pass", async () => {
    seedCloud({ apiKey: "sk-test-12345678", proxyUrl: "http://proxy:8080" });
    fetchRoutes = {
      "https://api.openai.com/v1/chat/completions": "cors",
      "http://proxy:8080/https://api.openai.com/v1/chat/completions": { ok: true, body: "{}" },
    };
    render(<ServiceConnectionTest />);
    fireEvent.click(quickBtn("OpenAI"));
    await waitFor(() => expect(screen.getByText("测试结果 (1)")).toBeInTheDocument());
    const saved = JSON.parse(localStorage.getItem(RESULTS_KEY)!);
    const proxyStep = saved[0].steps.find((s: { label: string }) => s.label === "CORS 代理通道");
    expect(proxyStep.status).toBe("pass");
  });

  it("代理不可达 (network) → 代理步骤 fail + 代理建议", async () => {
    seedCloud({ apiKey: "sk-test-12345678", proxyUrl: "http://deadproxy:9" });
    fetchRoutes = {
      "https://api.openai.com/v1/chat/completions": "cors",
      "http://deadproxy:9/https://api.openai.com/v1/chat/completions": "network",
    };
    render(<ServiceConnectionTest />);
    fireEvent.click(quickBtn("OpenAI"));
    await waitFor(() => expect(screen.getByText("测试结果 (1)")).toBeInTheDocument());
    const saved = JSON.parse(localStorage.getItem(RESULTS_KEY)!);
    const proxyStep = saved[0].steps.find((s: { label: string }) => s.label === "CORS 代理通道");
    expect(proxyStep.status).toBe("fail");
    expect(saved[0].suggestion).toContain("CORS 代理 http://deadproxy:9 不可用");
  });

  it("认证 429 → warn (限流)", async () => {
    seedCloud({ apiKey: "sk-test-12345678" });
    fetchRoutes = {
      "https://api.openai.com/v1/chat/completions": { status: 429, body: "rate" },
    };
    render(<ServiceConnectionTest />);
    fireEvent.click(quickBtn("OpenAI"));
    await waitFor(() => expect(screen.getByText("测试结果 (1)")).toBeInTheDocument());
    const saved = JSON.parse(localStorage.getItem(RESULTS_KEY)!);
    const auth = saved[0].steps.find((s: { label: string }) => s.label === "API Key 认证");
    expect(auth.status).toBe("warn");
    expect(auth.detail).toContain("429");
    // CORS 预检同样 429 → 预检异常 warn
    const cors = saved[0].steps.find((s: { label: string }) => s.label === "CORS 跨域检测");
    expect(cors.status).toBe("warn");
  });

  it("localStorage proxyUrl 兜底 (cm.proxyUrl 缺省) → 代理 URL 被调用", async () => {
    seedCloud({ apiKey: "sk-test-12345678" });
    localStorage.setItem("yyc3_cors_proxy", "http://global-proxy:1");
    render(<ServiceConnectionTest />);
    const fetchFn = installFetch();
    fireEvent.click(quickBtn("OpenAI"));
    await waitFor(() => expect(screen.getByText("测试结果 (1)")).toBeInTheDocument());
    const urls = fetchFn.mock.calls.map((c) => String(c[0]));
    expect(urls).toContain("http://global-proxy:1/https://api.openai.com/v1/chat/completions");
  });
});

describe("ServiceConnectionTest — 数据库连接测试", () => {
  function seedDb(conn: Record<string, unknown>) {
    mockState.dbConns = [conn];
  }

  it("redis/mongodb → HTTP 探测 skip; sqlite → warn (每种类型单独挂载)", async () => {
    // redis
    seedDb({ id: "db-r", name: "缓存", type: "redis", host: "h", port: 1 });
    const r1 = render(<ServiceConnectionTest />);
    fireEvent.click(quickBtn("缓存"));
    await waitFor(() => expect(screen.getByText("测试结果 (1)")).toBeInTheDocument());
    let saved = JSON.parse(localStorage.getItem(RESULTS_KEY)!);
    expect(saved[0].steps.find((s: { label: string }) => s.label === "HTTP 接口探测").status).toBe("skip");
    expect(saved[0].steps[0].label).toBe("浏览器限制检测");
    r1.unmount();
    localStorage.removeItem(RESULTS_KEY);

    // mongodb
    seedDb({ id: "db-m", name: "文档库", type: "mongodb", host: "h", port: 2 });
    const r2 = render(<ServiceConnectionTest />);
    fireEvent.click(quickBtn("文档库"));
    await waitFor(() => expect(screen.getByText("测试结果 (1)")).toBeInTheDocument());
    saved = JSON.parse(localStorage.getItem(RESULTS_KEY)!);
    const mongo = saved.find((r: { id: string }) => r.id === "db-db-m");
    expect(mongo.steps.find((s: { label: string }) => s.label === "HTTP 接口探测").status).toBe("skip");
    r2.unmount();
    localStorage.removeItem(RESULTS_KEY);

    // sqlite
    seedDb({ id: "db-s", name: "嵌入式", type: "sqlite", host: "h", port: 0 });
    const r3 = render(<ServiceConnectionTest />);
    fireEvent.click(quickBtn("嵌入式"));
    await waitFor(() => expect(screen.getByText("测试结果 (1)")).toBeInTheDocument());
    saved = JSON.parse(localStorage.getItem(RESULTS_KEY)!);
    const sqlite = saved.find((r: { id: string }) => r.id === "db-db-s");
    expect(sqlite.steps.find((s: { label: string }) => s.label === "SQLite 检测").status).toBe("warn");
    r3.unmount();
  });

  it("postgresql: TCP 端口探测成功 + REST 端口探测 (3000/8080) 分支", async () => {
    seedDb({ id: "db-pg", name: "主库", type: "postgresql", host: "10.0.0.5", port: 5432 });
    fetchRoutes = {
      "http://10.0.0.5:5432": { ok: true },
      "http://10.0.0.5:3000": "network",
      "http://10.0.0.5:8080": { ok: true },
    };
    render(<ServiceConnectionTest />);
    fireEvent.click(quickBtn("主库"));
    await waitFor(() => expect(screen.getByText("测试结果 (1)")).toBeInTheDocument());
    fireEvent.click(screen.getByText("主库 (postgresql)"));
    expect(await screen.findByText(/10\.0\.0\.5:5432 端口有响应/)).toBeInTheDocument();
    expect(screen.getByText(/10\.0\.0\.5:8080 有响应 — 可能运行着 REST 代理/)).toBeInTheDocument();
    expect(screen.getByText("10.0.0.5:3000 无响应")).toBeInTheDocument();
    expect(screen.getByText(/数据库直连方案:/)).toBeInTheDocument();
  });

  it("mysql: TCP 探测被拒 → fail (overall fail)", async () => {
    seedDb({ id: "db-my", name: "订单库", type: "mysql", host: "10.0.0.6", port: 3306 });
    fetchRoutes = { "http://10.0.0.6:3306": "network", "http://10.0.0.6:8080": "network" };
    render(<ServiceConnectionTest />);
    fireEvent.click(quickBtn("订单库"));
    await waitFor(() => expect(screen.getByText("测试结果 (1)")).toBeInTheDocument());
    const saved = JSON.parse(localStorage.getItem(RESULTS_KEY)!);
    expect(saved[0].overallStatus).toBe("fail");
    expect(saved[0].steps[1].detail).toContain("数据库可能未启动");
  });
});

describe("ServiceConnectionTest — 一键全部测试 / 停止", () => {
  it("空配置: 仅网络 + WS 两项; 完成 toast + 持久化; running 按钮切换", async () => {
    render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText("一键全部测试"));
    // running 态显示停止按钮
    expect(screen.getByText("停止测试")).toBeInTheDocument();
    await waitFor(() => expect(MockWS.instances.length).toBe(1));
    await act(async () => {
      MockWS.instances[0].onopen?.();
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.getByText("一键全部测试")).toBeInTheDocument());
    expect(screen.getByText("测试结果 (2)")).toBeInTheDocument();
    const saved = JSON.parse(localStorage.getItem(RESULTS_KEY)!);
    expect(saved.map((r: { id: string }) => r.id)).toEqual(["network-general", "ws-main"]);
    expect(toast.info).toHaveBeenCalledWith("开始全链路连接测试...", expect.any(Object));
    expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/^测试完成: \d+ 通过 \/ \d+ 警告 \/ \d+ 失败$/), expect.any(Object));
  });

  it("含配置模型与数据库: 全类别结果 (ai + db)", async () => {
    mockState.providers = [{
      id: "p1", label: "P1", baseUrl: "https://p1.api/v1", authType: "api-key",
      isLocal: false, models: ["m1"],
    }];
    mockState.configuredModels = [{
      id: "cm", providerId: "p1", providerLabel: "P1", baseUrl: "https://p1.api/v1",
      model: "m1", apiKey: "sk-x-12345678",
    }];
    mockState.dbConns = [{ id: "db1", name: "DB1", type: "redis", host: "h", port: 1 }];
    render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText("一键全部测试"));
    await waitFor(() => expect(MockWS.instances.length).toBe(1));
    await act(async () => {
      MockWS.instances[0].onopen?.();
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.getByText("测试结果 (4)")).toBeInTheDocument());
    const saved = JSON.parse(localStorage.getItem(RESULTS_KEY)!);
    expect(saved.map((r: { id: string }) => r.id)).toEqual(["network-general", "ws-main", "ai-p1-m1", "db-db1"]);
  });

  it("configuredModels 为空时探测所有 providers (fallback 循环)", async () => {
    mockState.providers = [{
      id: "fb", label: "FB", baseUrl: "https://fb.api", authType: "none",
      isLocal: false, models: ["fallback-model"],
    }];
    render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText("一键全部测试"));
    await waitFor(() => expect(MockWS.instances.length).toBe(1));
    await act(async () => {
      MockWS.instances[0].onopen?.();
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.getByText("测试结果 (3)")).toBeInTheDocument());
    const saved = JSON.parse(localStorage.getItem(RESULTS_KEY)!);
    expect(saved.some((r: { id: string }) => r.id === "ai-fb-fallback-model")).toBe(true);
  });

  it("停止测试: WS 挂起时点停止 → 后续 AI/DB 循环 break", async () => {
    mockState.providers = [{
      id: "p1", label: "P1", baseUrl: "https://p1.api", authType: "none", isLocal: false, models: ["m1"],
    }];
    mockState.dbConns = [{ id: "db1", name: "DB1", type: "redis", host: "h", port: 1 }];
    render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText("一键全部测试"));
    // 等待 WS 实例创建 (network 已完成, WS 挂起)
    await waitFor(() => expect(MockWS.instances.length).toBe(1), { timeout: 3000 });
    fireEvent.click(screen.getByText("停止测试"));
    await act(async () => {
      MockWS.instances[0].onopen?.();
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.getByText("一键全部测试")).toBeInTheDocument());
    // abort → AI/DB 循环 break, 结果仅 network+ws
    expect(screen.getByText("测试结果 (2)")).toBeInTheDocument();
    const saved = JSON.parse(localStorage.getItem(RESULTS_KEY)!);
    expect(saved.map((r: { id: string }) => r.id)).toEqual(["network-general", "ws-main"]);
  });
});
