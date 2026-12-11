// @vitest-environment jsdom
/**
 * wave2-system-settings-sl.test.tsx
 * ==================================
 * SystemSettings 第二波覆盖深测
 *
 * 覆盖:
 * - 12 个设置分区渲染与切换
 * - general: EditableField 编辑/保存流 (fake timers) / 重置 / 导出下载
 * - network: NetworkConfig 面板打开 + 连接信息
 * - cluster / storage / websocket / pwa / security / notification / env: 开关与字段
 * - model: 模型 CRUD 全流程 (添加/编辑确认/删除确认/重置/空列表)
 * - ai: 可用模型选项 (本地🟢/空列表) + password 字段眼睛切换
 * - advanced: APIEndpointConfig (boolean/number/maxRetries 滑块/url/重置/概要/跨标签监听)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";
import React from "react";

/* ── mocks ── */
vi.mock("../hooks/useI18n", () => ({
  useI18n: () => ({ t: (key: string) => key, locale: "zh-CN", setLocale: vi.fn() }),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const apiState = vi.hoisted(() => {
  const defaults = {
    enableBackend: false,
    timeout: 15000,
    maxRetries: 2,
    dbBase: "/api/db",
    wsEndpoint: "ws://localhost:3113/ws",
  };
  const listeners: Array<(c: typeof defaults) => void> = [];
  let current = { ...defaults };
  return {
    defaults,
    listeners,
    get current() {
      return current;
    },
    set(patch: Partial<typeof defaults>) {
      current = { ...current, ...patch };
      return { ...current };
    },
    reset() {
      current = { ...defaults };
      return { ...current };
    },
  };
});

vi.mock("@yyc3-deepstack/core/api-config", () => ({
  getAPIConfig: () => ({ ...apiState.current }),
  setAPIConfig: (patch: Record<string, unknown>) => apiState.set(patch),
  resetAPIConfig: () => apiState.reset(),
  onAPIConfigChange: (fn: (c: typeof apiState.current) => void) => {
    apiState.listeners.push(fn);
    return () => {
      const i = apiState.listeners.indexOf(fn);
      if (i >= 0) apiState.listeners.splice(i, 1);
    };
  },
  ENDPOINT_META: [
    { key: "enableBackend", label: "Enable Backend", labelCn: "启用后端 API", description: "关闭时使用 Mock 数据", type: "boolean", placeholder: "", group: "通用" },
    { key: "timeout", label: "Timeout", labelCn: "请求超时 (ms)", description: "API 请求超时时间", type: "number", placeholder: "15000", group: "通用" },
    { key: "maxRetries", label: "Max Retries", labelCn: "最大重试次数", description: "失败后重试次数", type: "number", placeholder: "2", group: "通用" },
    { key: "wsEndpoint", label: "WebSocket", labelCn: "WebSocket 地址", description: "实时数据推送", type: "url", placeholder: "ws://...", group: "实时通信" },
  ],
}));

const settingsMock = vi.hoisted(() => ({
  settings: {
    darkMode: true, autoScale: false, healthCheck: true, autoBackup: true,
    dataCompression: false, wsAutoReconnect: true, wsHeartbeat: true,
    aiStreamMode: true, aiContextMemory: false, cacheEnabled: false,
    mfa: false, auditLog: true, rateLimiting: false, corsEnabled: true,
    alertEmail: true, alertSlack: false, debugMode: false, performanceLog: false,
    autoUpdate: true,
  },
  values: {
    systemName: "YYC³ Matrix", clusterId: "cpim-001", refreshInterval: "5",
    language: "zh-CN", timezone: "Asia/Shanghai", maxNodes: "8",
    loadBalanceStrategy: "轮询 (Round Robin)", healthCheckInterval: "30",
    scaleUpThreshold: "80", scaleDownThreshold: "20",
    wsEndpoint: "ws://localhost:3113/ws", wsReconnectInterval: "3000",
    wsMaxReconnect: "10", wsHeartbeatInterval: "15000", wsThrottleMs: "200",
    aiApiKey: "sk-test", aiBaseUrl: "https://api.example.com/v1", aiModel: "glm-4-flash",
    aiTemperature: "0.7", aiTopP: "0.9", aiMaxTokens: "4096", aiTimeout: "60000",
    cacheSize: "1024", cacheTTL: "3600", sessionTimeout: "60", ipWhitelist: "10.0.0.0/8",
    alertGpuThreshold: "85", alertTempThreshold: "75", alertEmailAddr: "ops@yyc3.io",
    webhookUrl: "https://hooks.slack.com/x", dbHost: "localhost", dbPort: "5433",
    dbName: "cpim", dbUser: "admin", dbPassword: "secret", dbPoolSize: "20",
    backupSchedule: "0 2 * * *", logLevel: "info", logRetention: "30", maxConcurrency: "100",
  },
  toggleSetting: vi.fn(),
  updateValue: vi.fn(),
  resetSettings: vi.fn(),
  exportSettings: vi.fn(() => JSON.stringify({ version: 1 })),
}));

vi.mock("../hooks/useSettingsStore", () => ({
  useSettingsStore: () => settingsMock,
}));

const mpState = vi.hoisted(() => ({
  models: [
    { id: "glm-4-flash", name: "GLM-4 Flash", isLocal: true, provider: "Z.ai" },
    { id: "deepseek-v3", name: "DeepSeek-V3", isLocal: false, provider: "DeepSeek" },
  ],
}));

vi.mock("../hooks/useModelProvider", () => ({
  useModelProvider: () => ({ availableModels: mpState.models }),
}));

const modelsState = vi.hoisted(() => {
  const defaults = [
    { id: "m1", name: "LLaMA-70B", version: "v1.0", size: "140GB", status: "deployed" as const, gpu: "GPU-A100-01" },
    { id: "m2", name: "Qwen-72B", version: "v2.1", size: "145GB", status: "standby" as const, gpu: "-" },
  ];
  const store = {
    defaults,
    list: defaults.map((m) => ({ ...m })) as Array<{ id: string; name: string; version: string; size: string; status: string; gpu: string }>,
    resetList() {
      store.list = defaults.map((m) => ({ ...m }));
    },
  };
  return store;
});

vi.mock("../stores/dashboard-stores", () => ({
  deployedModelStore: {
    getAll: () => modelsState.list.map((m) => ({ ...m })),
    getById: (id: string) => modelsState.list.find((m) => m.id === id) ?? null,
    add: (m: { name: string; version: string; size: string; status: string; gpu: string }) => {
      modelsState.list.push({ id: `m${modelsState.list.length + 1}-${Date.now()}`, ...m } as never);
    },
    update: (id: string, patch: Record<string, unknown>) => {
      modelsState.list = modelsState.list.map((m) => (m.id === id ? { ...m, ...patch } : m));
    },
    remove: (id: string) => {
      modelsState.list = modelsState.list.filter((m) => m.id !== id);
    },
    reset: () => {
      modelsState.resetList();
    },
  },
}));

vi.mock("../components/NetworkConfig", () => ({
  NetworkConfig: ({ open }: { open: boolean }) =>
    open ? <div data-testid="network-config-modal">NETWORK_MODAL</div> : null,
}));

vi.mock("../components/YYC3Logo", () => ({
  YYC3Logo: () => <div data-testid="yyc3-logo" />,
}));

import { SystemSettings } from "../components/SystemSettings";
import { toast } from "sonner";
import { deployedModelStore } from "../stores/dashboard-stores";

/* ── helpers ── */

function switchSection(id: string) {
  fireEvent.click(screen.getAllByText(id)[0]);
}

/** 在包含 label 文本的行里点编辑按钮 */
function editField(label: string) {
  const labelEl = screen.getAllByText(label)[0];
  const box = labelEl.closest("div.p-3")!;
  const editBtn = box.querySelector("button")!;
  fireEvent.click(editBtn);
  return box;
}

/** 在包含 label 的行里切换 Toggle (行内唯一 button) */
function toggleRow(label: string) {
  const labelEl = screen.getAllByText(label)[0];
  const row = labelEl.closest("div.flex.items-center.justify-between")!;
  expect(row).not.toBeNull();
  const btn = Array.from(row.querySelectorAll("button")).find(
    (b) => b.className.includes("w-11"),
  )!;
  expect(btn).toBeDefined();
  fireEvent.click(btn);
}

let anchorClickSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  modelsState.resetList();
  mpState.models = [
    { id: "glm-4-flash", name: "GLM-4 Flash", isLocal: true, provider: "Z.ai" },
    { id: "deepseek-v3", name: "DeepSeek-V3", isLocal: false, provider: "DeepSeek" },
  ];
  apiState.reset();
  localStorage.clear();
  settingsMock.updateValue.mockClear();
  settingsMock.toggleSetting.mockClear();
  settingsMock.resetSettings.mockClear();
  vi.stubGlobal("URL", {
    ...URL,
    createObjectURL: vi.fn(() => "blob:mock"),
    revokeObjectURL: vi.fn(),
  });
  anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  anchorClickSpy.mockRestore();
  cleanup();
});

describe("SystemSettings — 分区导航", () => {
  it("渲染 12 个分区按钮 + 系统健康度", () => {
    render(<SystemSettings />);
    expect(screen.getAllByText("系统设置").length).toBeGreaterThan(0);
    for (const key of [
      "settings.general", "settings.network", "settings.cluster", "settings.model",
      "settings.storage", "settings.websocket", "settings.aiLlm", "settings.pwaOffline",
      "settings.security", "settings.notification", "settings.envVars", "settings.advanced",
    ]) {
      expect(screen.getAllByText(key).length).toBeGreaterThan(0);
    }
    expect(screen.getByText("系统健康度")).toBeInTheDocument();
    expect(screen.getByText("所有服务正常")).toBeInTheDocument();
    expect(screen.getByText("API Gateway")).toBeInTheDocument();
    expect(screen.getByText("缓存服务")).toBeInTheDocument();
  });

  it("依次切换各分区渲染对应标题", () => {
    render(<SystemSettings />);
    switchSection("settings.network");
    expect(screen.getByText("网络连接配置")).toBeInTheDocument();
    switchSection("settings.cluster");
    expect(screen.getByText("集群配置")).toBeInTheDocument();
    switchSection("settings.model");
    expect(screen.getByText("模型管理")).toBeInTheDocument();
    switchSection("settings.storage");
    expect(screen.getByText("存储配置")).toBeInTheDocument();
    switchSection("settings.websocket");
    expect(screen.getByText("WebSocket 连接配置")).toBeInTheDocument();
    switchSection("settings.aiLlm");
    expect(screen.getByText("AI / 大模型配置")).toBeInTheDocument();
    switchSection("settings.pwaOffline");
    expect(screen.getByText("PWA / 离线配置")).toBeInTheDocument();
    switchSection("settings.security");
    expect(screen.getByText("安全设置")).toBeInTheDocument();
    switchSection("settings.notification");
    expect(screen.getByText("通知配置")).toBeInTheDocument();
    switchSection("settings.envVars");
    expect(screen.getByText("环境变量 & 数据库")).toBeInTheDocument();
    switchSection("settings.advanced");
    expect(screen.getByText("高级设置")).toBeInTheDocument();
    expect(screen.getByText("危险操作")).toBeInTheDocument();
    expect(screen.getByText("重置所有设置为默认值")).toBeInTheDocument();
    expect(screen.getByText("清除所有缓存数据")).toBeInTheDocument();
  });
});

describe("SystemSettings — general 分区", () => {
  it("系统信息字段渲染 (logo/许可证/运行时间)", () => {
    render(<SystemSettings />);
    expect(screen.getByTestId("yyc3-logo")).toBeInTheDocument();
    expect(screen.getByText("系统信息")).toBeInTheDocument();
    expect(screen.getByText("Enterprise Pro")).toBeInTheDocument();
    expect(screen.getByText("127 天 14 小时")).toBeInTheDocument();
    expect(screen.getAllByText("YYC³ Matrix").length).toBeGreaterThan(0);
  });

  it("EditableField: 编辑 → 修改 → hasChanges → 保存 (500ms) → toast", async () => {
    vi.useFakeTimers();
    render(<SystemSettings />);
    // 初始保存按钮禁用
    const saveBtn = screen.getByText("settings.saveChanges").closest("button")!;
    expect(saveBtn).toBeDisabled();
    editField("系统名称");
    const input = screen.getByDisplayValue("YYC³ Matrix");
    fireEvent.change(input, { target: { value: "New Name" } });
    expect(settingsMock.updateValue).toHaveBeenCalledWith("systemName", "New Name");
    // 保存按钮解禁
    fireEvent.click(saveBtn);
    // 保存中状态
    expect(screen.getByText("settings.saving")).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    expect(toast.success).toHaveBeenCalledWith("settings.saved", expect.any(Object));
  });

  it("重置按钮 → resetSettings + toast.info", () => {
    render(<SystemSettings />);
    fireEvent.click(screen.getByText("settings.resetDefault").closest("button")!);
    expect(settingsMock.resetSettings).toHaveBeenCalledTimes(1);
    expect(toast.info).toHaveBeenCalledWith("settings.resetDone", expect.any(Object));
  });

  it("导出配置 → Blob 下载 + toast.success", () => {
    render(<SystemSettings />);
    fireEvent.click(screen.getByText("导出配置").closest("button")!);
    expect(anchorClickSpy).toHaveBeenCalledTimes(1);
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:mock");
    expect(toast.success).toHaveBeenCalledWith("settings.exported");
    expect(settingsMock.exportSettings).toHaveBeenCalledTimes(1);
  });

  it("深色模式开关与语言/刷新间隔选择", () => {
    render(<SystemSettings />);
    toggleRow("深色模式");
    expect(settingsMock.toggleSetting).toHaveBeenCalledWith("darkMode");
    fireEvent.change(screen.getByDisplayValue("5 秒"), { target: { value: "30" } });
    expect(settingsMock.updateValue).toHaveBeenCalledWith("refreshInterval", "30");
    fireEvent.change(screen.getByDisplayValue("简体中文"), { target: { value: "en" } });
    expect(settingsMock.updateValue).toHaveBeenCalledWith("language", "en");
  });

  it("cluster 分区: 开关 + 数字字段 + 负载均衡下拉", () => {
    render(<SystemSettings />);
    switchSection("settings.cluster");
    toggleRow("自动弹性伸缩");
    expect(settingsMock.toggleSetting).toHaveBeenCalledWith("autoScale");
    toggleRow("健康检查");
    expect(settingsMock.toggleSetting).toHaveBeenCalledWith("healthCheck");
    // EditableField 非编辑态为 span, 需先点编辑
    editField("最大节点数量");
    fireEvent.change(screen.getByDisplayValue("8"), { target: { value: "16" } });
    expect(settingsMock.updateValue).toHaveBeenCalledWith("maxNodes", "16");
    fireEvent.change(
      screen.getByDisplayValue("轮询 (Round Robin)"),
      { target: { value: "最少连接 (Least Connections)" } },
    );
    expect(settingsMock.updateValue).toHaveBeenCalledWith("loadBalanceStrategy", "最少连接 (Least Connections)");
    editField("扩容阈值 (%)");
    fireEvent.change(screen.getByDisplayValue("80"), { target: { value: "90" } });
    expect(settingsMock.updateValue).toHaveBeenCalledWith("scaleUpThreshold", "90");
  });
});

describe("SystemSettings — network 分区", () => {
  it("打开网络配置面板 → NetworkConfig modal 渲染", () => {
    render(<SystemSettings />);
    switchSection("settings.network");
    fireEvent.click(screen.getByText("打开网络配置面板").closest("button")!);
    expect(screen.getByTestId("network-config-modal")).toBeInTheDocument();
  });

  it("当前连接信息渲染 (ws/db/在线状态)", () => {
    render(<SystemSettings />);
    switchSection("settings.network");
    expect(screen.getByText("WebSocket 端点")).toBeInTheDocument();
    expect(screen.getByText("localhost:5433")).toBeInTheDocument();
    expect(screen.getByText(navigator.onLine ? "已连接" : "未连接")).toBeInTheDocument();
    expect(screen.getByText("M4 Max 主节点")).toBeInTheDocument();
    expect(screen.getByText("NAS 数据中心")).toBeInTheDocument();
  });
});

describe("SystemSettings — model 分区 (CRUD)", () => {
  it("列表渲染: 名称/版本/大小/GPU/状态徽章", () => {
    render(<SystemSettings />);
    switchSection("settings.model");
    expect(screen.getByText("LLaMA-70B")).toBeInTheDocument();
    expect(screen.getByText("v1.0 · 140GB · GPU-A100-01")).toBeInTheDocument();
    expect(screen.getByText("已部署")).toBeInTheDocument();
    expect(screen.getByText("待命")).toBeInTheDocument();
    expect(screen.getByText("推理缓存 (KV-Cache)")).toBeInTheDocument();
  });

  it("添加模型: 空名称 → toast.error; 填写 → add + toast.success + 表单关闭", () => {
    render(<SystemSettings />);
    switchSection("settings.model");
    fireEvent.click(screen.getByText("添加模型").closest("button")!);
    expect(screen.getByText("添加新模型")).toBeInTheDocument();
    // 空名称保存
    fireEvent.click(screen.getByText("创建").closest("button")!);
    expect(toast.error).toHaveBeenCalledWith("模型名称不能为空");
    // 填写
    fireEvent.change(screen.getByPlaceholderText("例: LLaMA-70B"), { target: { value: "GLM-5" } });
    fireEvent.change(screen.getByPlaceholderText("140GB"), { target: { value: "180GB" } });
    fireEvent.change(screen.getByPlaceholderText("GPU-A100-01"), { target: { value: "GPU-H100-01" } });
    fireEvent.change(screen.getByDisplayValue("待命"), { target: { value: "deploying" } });
    fireEvent.click(screen.getByText("创建").closest("button")!);
    expect(toast.success).toHaveBeenCalledWith("模型 GLM-5 已添加", expect.any(Object));
    expect(modelsState.list.some((m) => m.name === "GLM-5" && m.status === "deploying")).toBe(true);
    expect(screen.queryByText("添加新模型")).toBeNull();
  });

  it("编辑模型: 编辑确认 → 表单回填 → 保存 → update", () => {
    render(<SystemSettings />);
    switchSection("settings.model");
    // 第一个模型的编辑按钮
    fireEvent.click(screen.getAllByTitle("编辑")[0]);
    expect(screen.getByText("确认编辑?")).toBeInTheDocument();
    fireEvent.click(screen.getByTitle("取消"));
    expect(screen.queryByText("确认编辑?")).toBeNull();
    fireEvent.click(screen.getAllByTitle("编辑")[0]);
    fireEvent.click(screen.getByTitle("确认编辑"));
    expect(screen.getByText("编辑: LLaMA-70B")).toBeInTheDocument();
    expect(screen.getByDisplayValue("LLaMA-70B")).toBeInTheDocument();
    fireEvent.change(screen.getByDisplayValue("LLaMA-70B"), { target: { value: "LLaMA-70B-V2" } });
    fireEvent.click(screen.getByText("保存").closest("button")!);
    expect(toast.success).toHaveBeenCalledWith("模型 LLaMA-70B-V2 已更新", expect.any(Object));
    expect(modelsState.list.find((m) => m.id === "m1")?.name).toBe("LLaMA-70B-V2");
  });

  it("删除模型: 确认/取消", () => {
    render(<SystemSettings />);
    switchSection("settings.model");
    fireEvent.click(screen.getAllByTitle("删除")[0]);
    // 先取消
    fireEvent.click(screen.getAllByTitle("取消")[0]);
    expect(deployedModelStore.getAll()).toHaveLength(2);
    // 再删除并确认
    fireEvent.click(screen.getAllByTitle("删除")[0]);
    fireEvent.click(screen.getByTitle("确认删除"));
    expect(toast.success).toHaveBeenCalledWith("模型 LLaMA-70B 已删除", expect.any(Object));
    expect(deployedModelStore.getAll()).toHaveLength(1);
  });

  it("重置模型列表 + 空列表占位", () => {
    render(<SystemSettings />);
    switchSection("settings.model");
    fireEvent.click(screen.getByText("重置").closest("button")!);
    expect(toast.info).toHaveBeenCalledWith("模型列表已重置为默认值");
  });

  it("模型列表为空 → 占位文案", () => {
    modelsState.list.length = 0;
    render(<SystemSettings />);
    switchSection("settings.model");
    expect(screen.getByText(/暂无模型/)).toBeInTheDocument();
  });

  it("状态徽章颜色分支 (deploying / error)", () => {
    modelsState.list[0].status = "error";
    modelsState.list[1].status = "deploying";
    render(<SystemSettings />);
    switchSection("settings.model");
    expect(screen.getByText("异常")).toBeInTheDocument();
    expect(screen.getByText("部署中")).toBeInTheDocument();
  });

  it("KV-Cache 开关", () => {
    render(<SystemSettings />);
    switchSection("settings.model");
    toggleRow("推理缓存 (KV-Cache)");
    expect(settingsMock.toggleSetting).toHaveBeenCalledWith("cacheEnabled");
  });
});

describe("SystemSettings — storage / websocket / pwa 分区", () => {
  it("storage: 用量条 + 开关 + Cron 字段", () => {
    render(<SystemSettings />);
    switchSection("settings.storage");
    expect(screen.getByText("总存储")).toBeInTheDocument();
    expect(screen.getByText("12.8 TB / 48 TB")).toBeInTheDocument();
    toggleRow("自动备份");
    expect(settingsMock.toggleSetting).toHaveBeenCalledWith("autoBackup");
    toggleRow("数据压缩");
    expect(settingsMock.toggleSetting).toHaveBeenCalledWith("dataCompression");
    editField("备份调度 (Cron)");
    fireEvent.change(screen.getByDisplayValue("0 2 * * *"), { target: { value: "0 3 * * *" } });
    expect(settingsMock.updateValue).toHaveBeenCalledWith("backupSchedule", "0 3 * * *");
  });

  it("websocket: 字段与开关", () => {
    render(<SystemSettings />);
    switchSection("settings.websocket");
    toggleRow("自动重连");
    expect(settingsMock.toggleSetting).toHaveBeenCalledWith("wsAutoReconnect");
    toggleRow("心跳检测");
    expect(settingsMock.toggleSetting).toHaveBeenCalledWith("wsHeartbeat");
    editField("WebSocket 端点");
    fireEvent.change(screen.getByDisplayValue("ws://localhost:3113/ws"), {
      target: { value: "wss://new.endpoint" },
    });
    expect(settingsMock.updateValue).toHaveBeenCalledWith("wsEndpoint", "wss://new.endpoint");
  });

  it("pwa: 缓存大小 / TTL 下拉", () => {
    render(<SystemSettings />);
    switchSection("settings.pwaOffline");
    toggleRow("启用 PWA");
    expect(settingsMock.toggleSetting).toHaveBeenCalledWith("cacheEnabled");
    fireEvent.change(screen.getByDisplayValue("1 GB"), { target: { value: "2048" } });
    expect(settingsMock.updateValue).toHaveBeenCalledWith("cacheSize", "2048");
    fireEvent.change(screen.getByDisplayValue("1 小时"), { target: { value: "7200" } });
    expect(settingsMock.updateValue).toHaveBeenCalledWith("cacheTTL", "7200");
  });
});

describe("SystemSettings — ai 分区", () => {
  it("可用模型下拉 (本地模型带 🟢 前缀)", () => {
    render(<SystemSettings />);
    switchSection("settings.aiLlm");
    const select = screen.getByDisplayValue("🟢 GLM-4 Flash") as HTMLSelectElement;
    const options = Array.from(select.options).map((o) => o.textContent);
    expect(options).toContain("🟢 GLM-4 Flash");
    expect(options).toContain("DeepSeek-V3");
    fireEvent.change(select, { target: { value: "deepseek-v3" } });
    expect(settingsMock.updateValue).toHaveBeenCalledWith("aiModel", "deepseek-v3");
  });

  it("可用模型为空 → 占位选项", () => {
    mpState.models = [];
    render(<SystemSettings />);
    switchSection("settings.aiLlm");
    expect(screen.getByText("暂无可用模型")).toBeInTheDocument();
    mpState.models = [
      { id: "glm-4-flash", name: "GLM-4 Flash", isLocal: true, provider: "Z.ai" },
      { id: "deepseek-v3", name: "DeepSeek-V3", isLocal: false, provider: "DeepSeek" },
    ];
  });

  it("password 字段: 圆点显示 + 眼睛切换明文", () => {
    render(<SystemSettings />);
    switchSection("settings.aiLlm");
    // 未编辑态显示圆点
    expect(screen.getByText("••••••••")).toBeInTheDocument();
    editField("OpenAI API Key");
    const pwdInput = screen.getByDisplayValue("sk-test");
    expect(pwdInput).toHaveAttribute("type", "password");
    // 眼睛按钮 (输入框旁 p-1 按钮)
    const eyeBtn = pwdInput.parentElement!.querySelector("button")!;
    fireEvent.click(eyeBtn);
    expect(screen.getByDisplayValue("sk-test")).toHaveAttribute("type", "text");
    fireEvent.click(eyeBtn);
    expect(screen.getByDisplayValue("sk-test")).toHaveAttribute("type", "password");
  });

  it("AI 开关 (流式/上下文)", () => {
    render(<SystemSettings />);
    switchSection("settings.aiLlm");
    toggleRow("流式输出 (Stream)");
    expect(settingsMock.toggleSetting).toHaveBeenCalledWith("aiStreamMode");
    toggleRow("上下文记忆");
    expect(settingsMock.toggleSetting).toHaveBeenCalledWith("aiContextMemory");
    editField("温度 (Temperature)");
    fireEvent.change(screen.getByDisplayValue("0.7"), { target: { value: "1.2" } });
    expect(settingsMock.updateValue).toHaveBeenCalledWith("aiTemperature", "1.2");
  });
});

describe("SystemSettings — security / notification / env 分区", () => {
  it("security: 四个开关 + 会话超时 + IP 白名单", () => {
    render(<SystemSettings />);
    switchSection("settings.security");
    toggleRow("多因素认证 (MFA)");
    expect(settingsMock.toggleSetting).toHaveBeenCalledWith("mfa");
    toggleRow("审计日志");
    expect(settingsMock.toggleSetting).toHaveBeenCalledWith("auditLog");
    toggleRow("API 速率限制");
    expect(settingsMock.toggleSetting).toHaveBeenCalledWith("rateLimiting");
    toggleRow("CORS 跨域");
    expect(settingsMock.toggleSetting).toHaveBeenCalledWith("corsEnabled");
    fireEvent.change(screen.getByDisplayValue("1 小时"), { target: { value: "240" } });
    expect(settingsMock.updateValue).toHaveBeenCalledWith("sessionTimeout", "240");
    const ta = screen.getByDisplayValue("10.0.0.0/8");
    fireEvent.change(ta, { target: { value: "10.0.0.0/8\n192.168.0.0/16" } });
    expect(settingsMock.updateValue).toHaveBeenCalledWith("ipWhitelist", "10.0.0.0/8\n192.168.0.0/16");
  });

  it("notification: 开关 + 双滑块 + 邮箱/webhook", () => {
    render(<SystemSettings />);
    switchSection("settings.notification");
    toggleRow("邮件通知");
    expect(settingsMock.toggleSetting).toHaveBeenCalledWith("alertEmail");
    toggleRow("Slack 通知");
    expect(settingsMock.toggleSetting).toHaveBeenCalledWith("alertSlack");
    const gpuSlider = screen.getByDisplayValue("85");
    fireEvent.change(gpuSlider, { target: { value: "95" } });
    expect(settingsMock.updateValue).toHaveBeenCalledWith("alertGpuThreshold", "95");
    expect(screen.getByText("85%")).toBeInTheDocument();
    const tempSlider = screen.getByDisplayValue("75");
    fireEvent.change(tempSlider, { target: { value: "88" } });
    expect(settingsMock.updateValue).toHaveBeenCalledWith("alertTempThreshold", "88");
    expect(screen.getByText("75°C")).toBeInTheDocument();
    editField("通知邮箱");
    fireEvent.change(screen.getByDisplayValue("ops@yyc3.io"), { target: { value: "new@yyc3.io" } });
    expect(settingsMock.updateValue).toHaveBeenCalledWith("alertEmailAddr", "new@yyc3.io");
  });

  it("env: 数据库字段编辑", () => {
    render(<SystemSettings />);
    switchSection("settings.envVars");
    expect(screen.getByText("注意")).toBeInTheDocument();
    editField("数据库主机");
    fireEvent.change(screen.getByDisplayValue("localhost"), { target: { value: "db.internal" } });
    expect(settingsMock.updateValue).toHaveBeenCalledWith("dbHost", "db.internal");
    editField("数据库端口");
    fireEvent.change(screen.getByDisplayValue("5433"), { target: { value: "5434" } });
    expect(settingsMock.updateValue).toHaveBeenCalledWith("dbPort", "5434");
  });
});

describe("SystemSettings — advanced 分区 (APIEndpointConfig)", () => {
  function gotoAdvanced() {
    render(<SystemSettings />);
    switchSection("settings.advanced");
    expect(screen.getByText("后端 API 端点配置")).toBeInTheDocument();
  }

  it("boolean 端点: Toggle → setAPIConfig + toast", () => {
    gotoAdvanced();
    toggleRow("启用后端 API");
    expect(toast.success).toHaveBeenCalledWith("已更新: enableBackend", expect.any(Object));
    expect(apiState.current.enableBackend).toBe(true);
    // 概要从 Mock 模式 → 已启用
    expect(screen.getByText("已启用")).toBeInTheDocument();
  });

  it("概要渲染: Mock 模式 / 超时 / 重试 / dbBase", () => {
    gotoAdvanced();
    expect(screen.getByText("当前配置概要")).toBeInTheDocument();
    expect(screen.getByText("Mock 模式")).toBeInTheDocument();
    expect(screen.getByText("15s")).toBeInTheDocument();
    expect(screen.getByText("2x")).toBeInTheDocument();
    expect(screen.getByText("/api/db")).toBeInTheDocument();
  });

  it("timeout 数字输入 → 更新", () => {
    gotoAdvanced();
    const input = screen.getByDisplayValue("15000");
    fireEvent.change(input, { target: { value: "30000" } });
    expect(toast.success).toHaveBeenCalledWith("已更新: timeout", expect.any(Object));
    expect(apiState.current.timeout).toBe(30000);
    expect(screen.getByText("30s")).toBeInTheDocument();
  });

  it("maxRetries: 数字按钮 + 退避提示 (0 与 >0 分支)", () => {
    gotoAdvanced();
    // 概要里也有 "2x"; 滑块值显示 "2"
    expect(screen.getByText("失败后最多重试 2 次 (指数退避: 500ms → 1000ms)")).toBeInTheDocument();
    // 点击按钮 0
    fireEvent.click(screen.getByText("0").closest("button")!);
    expect(toast.success).toHaveBeenCalledWith("已更新: maxRetries", expect.any(Object));
    expect(screen.getByText("不重试，请求失败立即返回")).toBeInTheDocument();
    // 点击按钮 5
    fireEvent.click(screen.getByText("5").closest("button")!);
    expect(screen.getByText(/指数退避: 500ms → 1000ms → 2000ms → 4000ms → 8000ms/)).toBeInTheDocument();
    // 滑块
    const slider = document.querySelector('input[type="range"]')!;
    fireEvent.change(slider, { target: { value: "1" } });
    expect(apiState.current.maxRetries).toBe(1);
  });

  it("url 端点: 输入更新", () => {
    gotoAdvanced();
    const input = screen.getByDisplayValue("ws://localhost:3113/ws");
    fireEvent.change(input, { target: { value: "wss://real-time" } });
    expect(toast.success).toHaveBeenCalledWith("已更新: wsEndpoint", expect.any(Object));
    expect(apiState.current.wsEndpoint).toBe("wss://real-time");
  });

  it("重置默认 → resetAPIConfig + toast.info", () => {
    apiState.set({ timeout: 99999 });
    gotoAdvanced();
    fireEvent.click(screen.getByText("重置默认").closest("button")!);
    expect(toast.info).toHaveBeenCalledWith("API 配置已重置为默认值");
    expect(apiState.current.timeout).toBe(15000);
  });

  it("跨标签页变更监听: 触发 listener → UI 更新", () => {
    gotoAdvanced();
    expect(screen.getByText("Mock 模式")).toBeInTheDocument();
    act(() => {
      apiState.listeners.forEach((fn) => fn({ ...apiState.current, enableBackend: true }));
    });
    expect(screen.getByText("已启用")).toBeInTheDocument();
  });

  it("advanced 其它开关与字段 (调试/性能日志/自动更新/日志级别/保留天数)", () => {
    gotoAdvanced();
    toggleRow("调试模式");
    expect(settingsMock.toggleSetting).toHaveBeenCalledWith("debugMode");
    toggleRow("性能日志");
    expect(settingsMock.toggleSetting).toHaveBeenCalledWith("performanceLog");
    toggleRow("自动更新");
    expect(settingsMock.toggleSetting).toHaveBeenCalledWith("autoUpdate");
    fireEvent.change(screen.getByDisplayValue("Info"), { target: { value: "debug" } });
    expect(settingsMock.updateValue).toHaveBeenCalledWith("logLevel", "debug");
    editField("日志保留天数");
    fireEvent.change(screen.getByDisplayValue("30"), { target: { value: "90" } });
    expect(settingsMock.updateValue).toHaveBeenCalledWith("logRetention", "90");
  });
});
