/**
 * @file: system-settings-cd.test.tsx
 * @description: SystemSettings 分支覆盖导向深测（14 个分区 / Toggle / EditableField / APIEndpointConfig / 导入导出 / AI 连接测试）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @updated: 2026-12-12
 * @status: active
 * @tags: [test],[component],[system-settings],[branch-coverage]
 *
 * ============ mock 集中说明（仅在无法真实运行处使用） ============
 * 1. sonner — toast 为外发副作用，按仓库既有约定 mock 以便断言（组件内 toast 调用不产生分支）。
 * 2. @yyc3-deepstack/core/connection-test-engine — testAIConnection 内部发起真实 fetch/WebSocket，
 *    jsdom 下无法确定性运行，mock 后逐分支注入 pass/warn/fail/throw 结果。
 * 3. @yyc3/admin/network-config — 899 行交互面板（不在本测目标内），stub 记录 open prop 以覆盖
 *    setNetworkConfigOpen 分支。
 * 4. @yyc3/admin/unified-model-manager — 472 行重型交互组件（有独立测试文件），stub 渲染占位。
 * 5. @yyc3-deepstack/store/use-settings-store — 部分 mock：hook 本体走真实实现（localStorage 持久化），
 *    仅在「importSettings 抛异常」用例覆写 importSettings（真实实现从不抛出，
 *    handleImportFile 的 catch 分支用真实实现不可达）。
 * 6. 全局 fetch stub — provider-slice 模块加载/useModelProvider mount 时会请求 Ollama /api/tags，
 *    stub 返回 { models: [] } 以保证 availableModels 确定（不引入网络）。
 * 其余（api-config / settings-store / provider-slice / i18n / GlassCard / YYC3Logo /
 * ThemeCustomizer / DesignSystemPage）全部走真实实现（jsdom + setup.ts 内存 localStorage）。
 * ================================================================
 */

import { describe, it, expect, vi, beforeAll, beforeEach, afterEach, afterAll } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import * as React from "react";
import { SystemSettings } from "../components/SystemSettings";
import { useProviderSlice } from "@yyc3-deepstack/store/provider-slice";
import { zhCN } from "@yyc3-deepstack/core/i18n";
import { resetAPIConfig } from "@yyc3-deepstack/core/api-config";
import { toast } from "sonner";
import type {
  ConnectionTestResult,
  TestStep,
  AIConnectionConfig,
} from "@yyc3-deepstack/core/connection-test-engine";
import type { ConfiguredModel } from "@yyc3-deepstack/core/types";

// ============================================================
// hoisted 状态 + mock 声明
// ============================================================

const m = vi.hoisted(() => ({
  testAIConnection: vi.fn<(config: AIConnectionConfig) => Promise<ConnectionTestResult>>(),
  importSettingsOverride: undefined as undefined | ((json: string) => boolean),
  i18nEmptyKeys: new Set<string>(),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

vi.mock("@yyc3-deepstack/core/connection-test-engine", () => ({
  testAIConnection: m.testAIConnection,
}));

// i18n 默认走真实实现（zh-CN 字典）；此处仅在「t 返回空串 → 组件内 || 回退文案」
 // 分支的用例里按 m.i18nEmptyKeys 临时让指定 key 返回 ""。
vi.mock("@yyc3-deepstack/core/i18n", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@yyc3-deepstack/core/i18n")>();
  return {
    ...actual,
    useI18n: () => {
      const real = actual.useI18n();
      return {
        ...real,
        t: (key: string, vars?: Record<string, string | number>) =>
          m.i18nEmptyKeys.has(key) ? "" : real.t(key, vars),
      };
    },
  };
});

vi.mock("@yyc3-deepstack/store/use-settings-store", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@yyc3-deepstack/store/use-settings-store")>();
  return {
    ...actual,
    useSettingsStore: (...args: Parameters<typeof actual.useSettingsStore>) => {
      const real = actual.useSettingsStore(...args);
      return m.importSettingsOverride
        ? { ...real, importSettings: m.importSettingsOverride }
        : real;
    },
  };
});

vi.mock("@yyc3/admin/network-config", () => ({
  NetworkConfig: (props: { open: boolean; onClose: () => void }) =>
    React.createElement("div", {
      "data-testid": "network-config-stub",
      "data-open": String(props.open),
    }),
}));

vi.mock("@yyc3/admin/unified-model-manager", () => ({
  UnifiedModelManager: () =>
    React.createElement("div", { "data-testid": "unified-model-manager-stub" }),
}));

// ============================================================
// 工具函数
// ============================================================

/** 与组件内 t() 同源的字典取值：缺 key 时回退 key 本身（与 useI18n 默认行为一致） */
function T(path: string): string {
  let cur: unknown = zhCN as Record<string, unknown>;
  for (const k of path.split(".")) {
    if (cur === null || typeof cur !== "object") { return path; }
    cur = (cur as Record<string, unknown>)[k];
  }
  return typeof cur === "string" ? cur : path;
}

function renderSettings() {
  return render(<SystemSettings />);
}

/** 在 mount 前向 localStorage 播种设置（loadState 与 DEFAULTS 合并，允许部分字段） */
function seedSettings(patch: {
  toggles?: Record<string, boolean>;
  values?: Record<string, string>;
}) {
  localStorage.setItem(
    "yyc3_system_settings",
    JSON.stringify({ version: 1, toggles: patch.toggles ?? {}, values: patch.values ?? {} }),
  );
}

function makeConfiguredModel(patch: Partial<ConfiguredModel> & { id: string }): ConfiguredModel {
  return {
    providerId: "openai",
    providerLabel: "OpenAI",
    model: "gpt-x",
    apiKey: "",
    baseUrl: "",
    createdAt: 1,
    lastUsed: null,
    status: "active",
    ...patch,
  };
}

function step(patch: Partial<TestStep> & { label: string }): TestStep {
  return { status: "pass", detail: "", ...patch };
}

function passResult(): ConnectionTestResult {
  return {
    id: "ai-pass",
    category: "ai",
    name: "AI 连通性测试",
    color: "#00ff88",
    steps: [
      step({ label: "DNS 解析", status: "pass", detail: "ok", latencyMs: 12 }),
      step({ label: "TCP 握手", status: "warn", detail: "slow", latencyMs: 30 }),
      step({ label: "模型推理", status: "pass", detail: "ok" }), // latencyMs 缺省（undefined）
    ],
    overallStatus: "pass",
    totalLatencyMs: 88,
    startedAt: 1,
    completedAt: 89,
    suggestion: "一切正常",
  };
}

function enterEdit(fieldLabel: string): HTMLElement {
  const label = screen.getByText(fieldLabel);
  const field = label.closest("div.p-3");
  expect(field).not.toBeNull();
  const editBtn = within(field as HTMLElement).getByRole("button");
  fireEvent.click(editBtn);
  return field as HTMLElement;
}

function clickSidebar(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
}

/** 定位「标签 + Toggle」行（flex items-center justify-between） */
function rowOf(labelText: string): HTMLElement {
  const row = screen.getByText(labelText).closest(".items-center.justify-between");
  expect(row).not.toBeNull();
  return row as HTMLElement;
}

/** 点击指定标签行内的 Toggle 按钮 */
function toggleSwitch(labelText: string) {
  fireEvent.click(within(rowOf(labelText)).getByRole("button"));
}

/** 进入指定字段的编辑态并替换其值 */
function editField(labelText: string, from: string, to: string) {
  const field = enterEdit(labelText);
  fireEvent.change(within(field).getByDisplayValue(from), { target: { value: to } });
}

function savedSettings(): { toggles: Record<string, boolean>; values: Record<string, string> } {
  const raw = localStorage.getItem("yyc3_system_settings");
  expect(raw).not.toBeNull();
  return JSON.parse(raw as string);
}

// ============================================================
// 生命周期
// ============================================================

beforeAll(() => {
  // jsdom 未实现 blob URL，导入/导出路径需要
  Object.defineProperty(URL, "createObjectURL", {
    value: vi.fn(() => "blob:mock-url"),
    configurable: true,
    writable: true,
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    value: vi.fn(),
    configurable: true,
    writable: true,
  });
  // provider-slice 会 fetch Ollama tags；固定返回空列表使 availableModels 确定
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({ models: [] }) })),
  );
});

afterAll(() => {
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  m.importSettingsOverride = undefined;
  m.i18nEmptyKeys.clear();
  resetAPIConfig();
  useProviderSlice.setState({
    configuredModels: [],
    ollamaModels: [],
    ollamaLoading: false,
    ollamaError: null,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ============================================================
// 侧边栏 & 分区切换
// ============================================================

describe("SystemSettings — 侧边栏与分区切换", () => {
  it("渲染 14 个分区按钮，默认停在 general，保存按钮初始禁用", () => {
    renderSettings();
    expect(screen.getByText("系统设置")).toBeInTheDocument();
    const labels = [
      T("settings.general"),
      T("settings.network"),
      T("settings.cluster"),
      T("settings.model"),
      T("settings.storage"),
      T("settings.websocket"),
      T("settings.aiLlm"),
      T("settings.pwaOffline"),
      T("settings.security"),
      T("settings.notification"),
      T("settings.envVars"),
      T("settings.advanced"),
      T("settings.designSystem"),
      T("settings.themeCustomizer"),
    ];
    for (const label of labels) {
      expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
    }
    const saveBtn = screen.getByRole("button", { name: new RegExp(T("settings.saveChanges")) });
    expect(saveBtn).toBeDisabled();
    // 无变更时不显示 ⚠ 指示
    expect(screen.queryByText("⚠")).toBeNull();
  });

  it("逐个分区切换渲染对应内容；designSystem/theme 分支无 GlassCard 包裹（无保存按钮）", () => {
    renderSettings();
    const cases: Array<[string, () => void]> = [
      [T("settings.network"), () => expect(screen.getByText("打开网络配置面板")).toBeInTheDocument()],
      [T("settings.cluster"), () => expect(screen.getByText("自动弹性伸缩")).toBeInTheDocument()],
      [T("settings.model"), () => {
        expect(screen.getByTestId("unified-model-manager-stub")).toBeInTheDocument();
        expect(screen.getByText("推理缓存 (KV-Cache)")).toBeInTheDocument();
      }],
      [T("settings.storage"), () => expect(screen.getByText("按 Cron 计划自动备份")).toBeInTheDocument()],
      [T("settings.websocket"), () => expect(screen.getByText("WebSocket 连接配置")).toBeInTheDocument()],
      [T("settings.aiLlm"), () => expect(screen.getByText("AI / 大模型配置")).toBeInTheDocument()],
      [T("settings.pwaOffline"), () => expect(screen.getByText("PWA / 离线配置")).toBeInTheDocument()],
      [T("settings.security"), () => expect(screen.getByText("多因素认证 (MFA)")).toBeInTheDocument()],
      [T("settings.notification"), () => expect(screen.getByText("GPU 使用率告警阈值")).toBeInTheDocument()],
      [T("settings.envVars"), () => expect(screen.getByText("环境变量 & 数据库")).toBeInTheDocument()],
      [T("settings.advanced"), () => expect(screen.getByText("后端 API 端点配置")).toBeInTheDocument()],
      [T("settings.designSystem"), () => expect(screen.getByTestId("design-system-page")).toBeInTheDocument()],
      [T("settings.themeCustomizer"), () => expect(screen.getByText("主题自定义")).toBeInTheDocument()],
    ];
    for (const [label, assertFn] of cases) {
      clickSidebar(label);
      assertFn();
    }
    // theme / designSystem 分支：内容直接渲染在 div 中，不出现保存/重置按钮
    clickSidebar(T("settings.designSystem"));
    expect(screen.queryByText(T("settings.saveChanges"))).toBeNull();
    clickSidebar(T("settings.themeCustomizer"));
    expect(screen.queryByText(T("settings.resetDefault"))).toBeNull();
    // 切回普通分区：GlassCard 分支恢复，保存按钮重新出现
    clickSidebar(T("settings.general"));
    expect(screen.getByRole("button", { name: new RegExp(T("settings.saveChanges")) })).toBeInTheDocument();
  });

  it("general 分区渲染系统信息静态卡（运行时间/许可证）", () => {
    renderSettings();
    expect(screen.getByText("127 天 14 小时")).toBeInTheDocument();
    expect(screen.getByText("Enterprise Pro")).toBeInTheDocument();
    expect(screen.getByText("系统显示标题")).toBeInTheDocument();
  });

  it("品牌名称/标语为空时展示 || 回退文案（fallback 分支）", () => {
    seedSettings({
      values: { brandName: "", brandSlogan1: "", brandSlogan2: "", brandSlogan3: "" },
    });
    renderSettings();
    expect(screen.getByText("YanYuCloudCube")).toBeInTheDocument();
    expect(screen.getByText("言启象限 | 语枢未来")).toBeInTheDocument();
    expect(screen.getByText("言启千行代码 | 语枢万物智能")).toBeInTheDocument();
    expect(screen.getByText("万象归元于云枢 | 深栈智启新纪元")).toBeInTheDocument();
  });
});

// ============================================================
// EditableField 通用编辑组件
// ============================================================

describe("SystemSettings — EditableField", () => {
  it("进入编辑 → 修改 → 退出编辑，展示新值并标记未保存变更", () => {
    renderSettings();
    const field = enterEdit("系统名称");
    const input = within(field).getByDisplayValue("YYC³ Cloud Intelli-Matrix v3.2");
    fireEvent.change(input, { target: { value: "重命名后的系统" } });
    // hasChanges → ⚠ 指示出现、保存按钮可用
    expect(screen.getByText("⚠")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: new RegExp(T("settings.saveChanges")) })).toBeEnabled();
    // 再点一次退出编辑 → span 展示新值
    fireEvent.click(within(field).getByRole("button"));
    expect(within(field).getByText("重命名后的系统")).toBeInTheDocument();
    // 再次进入编辑 → input 保留新值（editing 双侧分支均覆盖）
    fireEvent.click(within(field).getByRole("button"));
    expect(within(field).getByDisplayValue("重命名后的系统")).toBeInTheDocument();
    expect(savedSettings().values.systemName).toBe("重命名后的系统");
  });

  it("密码字段：非编辑态显示掩码，编辑态可切换明/暗文", () => {
    seedSettings({ values: { dbPassword: "s3cret" } });
    renderSettings();
    clickSidebar(T("settings.envVars"));
    // 非编辑态：password 类型显示 ••••••••（type === "password" 分支）
    expect(screen.getByText("••••••••")).toBeInTheDocument();
    const field = enterEdit("数据库密码");
    const input = within(field).getByDisplayValue("s3cret") as HTMLInputElement;
    expect(input.type).toBe("password");
    // 点击眼睛 → showPwd=true → input.type 变 text，按钮切换为 EyeOff（title 变化）
    const eyeBtn = within(field).getByTitle("显示密码");
    fireEvent.click(eyeBtn);
    expect((within(field).getByDisplayValue("s3cret") as HTMLInputElement).type).toBe("text");
    expect(within(field).getByTitle("隐藏密码")).toBeInTheDocument();
    fireEvent.click(within(field).getByTitle("隐藏密码"));
    expect((within(field).getByDisplayValue("s3cret") as HTMLInputElement).type).toBe("password");
  });

  it("空值字段非编辑态显示 '-'（value || '-' 的空分支）", () => {
    renderSettings();
    clickSidebar(T("settings.notification"));
    expect(screen.getByText("-")).toBeInTheDocument();
  });
});

// ============================================================
// general 分区：下拉 / Toggle / 保存 / 重置 / 导入导出
// ============================================================

describe("SystemSettings — general 分区", () => {
  it("刷新间隔与语言下拉变更写入 store 并标记变更", () => {
    renderSettings();
    fireEvent.change(screen.getByTitle("刷新间隔"), { target: { value: "30" } });
    expect((screen.getByTitle("刷新间隔") as HTMLSelectElement).value).toBe("30");
    fireEvent.change(screen.getByTitle("语言"), { target: { value: "en" } });
    expect((screen.getByTitle("语言") as HTMLSelectElement).value).toBe("en");
    expect(savedSettings().values.refreshInterval).toBe("30");
    expect(savedSettings().values.language).toBe("en");
    expect(screen.getByText("⚠")).toBeInTheDocument();
  });

  it("深色模式 Toggle 切换翻转 localStorage 中的 toggles.darkMode", () => {
    renderSettings();
    toggleSwitch("深色模式"); // darkMode 默认 true → title "关闭"
    expect(savedSettings().toggles.darkMode).toBe(false);
    expect(within(rowOf("深色模式")).getByTitle("开启")).toBeInTheDocument();
    expect(screen.getByText("⚠")).toBeInTheDocument();
  });

  it("保存：显示保存中 → toast 成功 → 变更标记清除", async () => {
    renderSettings();
    toggleSwitch("深色模式");
    fireEvent.click(screen.getByRole("button", { name: new RegExp(T("settings.saveChanges")) }));
    // 立即进入 saving 状态
    expect(screen.getByText(T("settings.saving"))).toBeInTheDocument();
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(
        T("settings.saved"),
        expect.objectContaining({ description: T("settings.savedDesc") }),
      );
    });
    await waitFor(() => {
      expect(screen.getByRole("button", { name: new RegExp(T("settings.saveChanges")) })).toBeDisabled();
    });
    expect(screen.queryByText("⚠")).toBeNull();
  });

  it("重置默认：调用 resetSettings 并 toast 提示", () => {
    seedSettings({ values: { systemName: "被改过的名字" } });
    renderSettings();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(T("settings.resetDefault")) }));
    expect(toast.info).toHaveBeenCalledWith(T("settings.resetDone"), expect.objectContaining({}));
    // 重置后回默认值
    expect(screen.getByText("YYC³ Cloud Intelli-Matrix v3.2")).toBeInTheDocument();
  });

  it("导出配置：创建 blob 下载并 toast 成功", () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    renderSettings();
    fireEvent.click(screen.getByText("导出配置"));
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:mock-url");
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith(T("settings.exported"));
    clickSpy.mockRestore();
  });

  it("导入配置：合法 JSON 成功导入并刷新界面", async () => {
    renderSettings();
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).not.toBeNull();
    const good = JSON.stringify({ version: 1, values: { systemName: "导入的系统名" } });
    fireEvent.change(fileInput, {
      target: { files: [new File([good], "cfg.json", { type: "application/json" })] },
    });
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(T("settings.imported"));
    });
    expect(screen.getByText("导入的系统名")).toBeInTheDocument();
    // 导入成功即视为无未保存变更
    expect(screen.queryByText("⚠")).toBeNull();
    // input 值被清空以便重复选择同一文件
    expect(fileInput.value).toBe("");
  });

  it("导入配置：非法 JSON → importSettings 返回 false → toast 失败", async () => {
    renderSettings();
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [new File(["{oops-not-json"], "bad.json", { type: "application/json" })] },
    });
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(T("settings.importFailed"));
    });
  });

  it("导入配置：importSettings 抛异常时走 catch 分支（无效的配置文件）", async () => {
    // 真实 importSettings 永不抛出，这里覆写以覆盖组件 catch 分支（见文件头 mock 说明 5）
    m.importSettingsOverride = () => {
      throw new Error("kaboom");
    };
    renderSettings();
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [new File(["{}"], "cfg.json", { type: "application/json" })] },
    });
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(T("settings.importInvalid"));
    });
  });

  it("导入配置：未选择文件时静默返回（files 空分支）", () => {
    renderSettings();
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [] } });
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("导入配置：t() 返回空串时回退到硬编码文案（|| fallback 分支）", async () => {
    m.i18nEmptyKeys.add("settings.imported");
    m.i18nEmptyKeys.add("settings.importFailed");
    renderSettings();
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    // 成功 → "配置导入成功"
    fireEvent.change(fileInput, {
      target: { files: [new File([JSON.stringify({ values: {} })], "cfg.json", { type: "application/json" })] },
    });
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith("配置导入成功");
    });
    // 失败 → "配置导入失败"
    fireEvent.change(fileInput, {
      target: { files: [new File(["{bad"], "bad.json", { type: "application/json" })] },
    });
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("配置导入失败");
    });
  });

  it("导入配置：t() 为空且 importSettings 抛异常 → 回退「无效的配置文件」", async () => {
    m.i18nEmptyKeys.add("settings.importInvalid");
    m.importSettingsOverride = () => {
      throw new Error("x");
    };
    renderSettings();
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [new File(["{}"], "cfg2.json", { type: "application/json" })] },
    });
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("无效的配置文件");
    });
  });
});

// ============================================================
// network 分区
// ============================================================

describe("SystemSettings — network 分区", () => {
  it("展示当前连接信息与节点拓扑，打开网络配置面板", () => {
    renderSettings();
    clickSidebar(T("settings.network"));
    expect(screen.getByText("ws://localhost:3113/ws")).toBeInTheDocument();
    expect(screen.getByText("localhost:5433")).toBeInTheDocument();
    expect(screen.getByText("已连接")).toBeInTheDocument();
    expect(screen.getByText("主节点 (Node-01)")).toBeInTheDocument();
    expect(screen.getByText("NAS 数据中心")).toBeInTheDocument();
    // 打开面板 → NetworkConfig open=true
    fireEvent.click(screen.getByText("打开网络配置面板"));
    expect(screen.getByTestId("network-config-stub")).toHaveAttribute("data-open", "true");
  });

  it("离线时网络状态显示未连接（navigator.onLine false 分支）", () => {
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    renderSettings();
    clickSidebar(T("settings.network"));
    expect(screen.getByText("未连接")).toBeInTheDocument();
    // 恢复为在线（默认），避免污染其他用例
    Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
  });
});

// ============================================================
// cluster 分区 & AI 连接测试
// ============================================================

describe("SystemSettings — cluster 分区", () => {
  it("无可用模型时 AI 连接测试按钮禁用（!values.aiModel 分支）", () => {
    renderSettings();
    clickSidebar(T("settings.cluster"));
    const btn = screen.getByRole("button", { name: /测试当前模型连接/ });
    expect(btn).toBeDisabled();
  });

  it("aiModel 有值但列表无匹配模型时点击静默返回（!model 早退分支）", () => {
    seedSettings({ values: { aiModel: "ghost-model" } });
    renderSettings();
    clickSidebar(T("settings.cluster"));
    const btn = screen.getByRole("button", { name: /测试当前模型连接/ });
    expect(btn).toBeEnabled();
    fireEvent.click(btn);
    expect(m.testAIConnection).not.toHaveBeenCalled();
    expect(screen.queryByText(/正在测试连接/)).toBeNull();
  });

  it("集群 Toggle、数值字段与负载均衡策略下拉", () => {
    renderSettings();
    clickSidebar(T("settings.cluster"));
    toggleSwitch("自动弹性伸缩"); // autoScale 默认 true
    expect(savedSettings().toggles.autoScale).toBe(false);
    const lb = screen.getByTitle("负载均衡策略");
    fireEvent.change(lb, { target: { value: "加权轮询 (Weighted RR)" } });
    expect((lb as HTMLSelectElement).value).toBe("加权轮询 (Weighted RR)");
    expect(savedSettings().values.loadBalanceStrategy).toBe("加权轮询 (Weighted RR)");
    editField("最大节点数量", "16", "32");
    expect(savedSettings().values.maxNodes).toBe("32");
  });

  function seedLocalModel() {
    seedSettings({ values: { aiModel: "m-local", aiApiKey: "sk-test", aiBaseUrl: "" } });
    useProviderSlice.setState({
      configuredModels: [
        makeConfiguredModel({ id: "m-local", providerId: "ollama", providerLabel: "Ollama (本地)", model: "llama3-local" }),
        makeConfiguredModel({ id: "m-gpt", providerId: "openai", providerLabel: "OpenAI", model: "gpt-4o" }),
      ],
    });
  }

  it("连接测试通过：渲染结果面板（步骤/延迟/建议），按钮进入 success 态", async () => {
    seedLocalModel();
    m.testAIConnection.mockResolvedValue(passResult());
    renderSettings();
    clickSidebar(T("settings.cluster"));
    const btn = screen.getByRole("button", { name: /测试当前模型连接/ });
    fireEvent.click(btn);
    await waitFor(() => {
      expect(screen.getByText(/连接测试通过 \(/)).toBeInTheDocument();
    });
    expect(m.testAIConnection).toHaveBeenCalledTimes(1);
    const cfg = m.testAIConnection.mock.calls[0][0];
    // isLocal 模型且 aiBaseUrl 为空 → 回退 localhost:11434
    expect(cfg.baseUrl).toContain(":11434");
    expect(cfg.providerId).toBe("Ollama (本地)");
    expect(cfg.isLocal).toBe(true);
    // 结果面板
    expect(screen.getByText("AI 连通性测试")).toBeInTheDocument();
    expect(screen.getByText("88ms · 通过")).toBeInTheDocument();
    expect(screen.getByText("DNS 解析")).toBeInTheDocument();
    // 2026-12-12 修复回归：SystemSettings.tsx:844 原用 `!== null` 判断（undefined 漏判），
    // 无延迟步骤会渲染出只有 "ms" 的空尾巴；已改为 `!= null`——
    // 带延迟步骤正常渲染 "12ms"/"30ms"，无延迟步骤不再残留空 "ms" 尾巴
    expect(screen.getByText("12ms")).toBeInTheDocument()
    expect(screen.getByText("30ms")).toBeInTheDocument()
    expect(screen.queryByText("ms")).not.toBeInTheDocument()
    // suggestion 渲染带 💡 前缀
    expect(screen.getByText("💡 一切正常")).toBeInTheDocument();
  });

  it("连接测试 warn / fail 状态分别渲染异常与失败文案", async () => {
    seedLocalModel();
    m.testAIConnection.mockResolvedValue({
      ...passResult(),
      id: "ai-warn",
      overallStatus: "warn",
      totalLatencyMs: 120,
      suggestion: undefined, // 无建议分支
    });
    renderSettings();
    clickSidebar(T("settings.cluster"));
    fireEvent.click(screen.getByRole("button", { name: /测试当前模型连接/ }));
    await waitFor(() => {
      expect(screen.getByText(/连接异常 \(/)).toBeInTheDocument();
    });
    expect(screen.getByText("120ms · 异常")).toBeInTheDocument();
    expect(screen.queryByText(/💡/)).toBeNull();

    // 再次点击 → fail
    m.testAIConnection.mockResolvedValue({
      ...passResult(),
      id: "ai-fail",
      overallStatus: "fail",
      totalLatencyMs: 200,
      suggestion: "请检查防火墙",
    });
    fireEvent.click(screen.getByText(/连接异常 \(/));
    await waitFor(() => {
      expect(screen.getByText(/连接失败 \(/)).toBeInTheDocument();
    });
    expect(screen.getByText("200ms · 失败")).toBeInTheDocument();
    expect(screen.getByText("💡 请检查防火墙")).toBeInTheDocument();
  });

  it("连接测试抛出含 timeout 的错误 → suggestion 走超时提示分支", async () => {
    seedLocalModel();
    m.testAIConnection.mockRejectedValue(new Error("request timeout after 30000ms"));
    renderSettings();
    clickSidebar(T("settings.cluster"));
    fireEvent.click(screen.getByRole("button", { name: /测试当前模型连接/ }));
    await waitFor(() => {
      expect(screen.getByText(/连接失败 \(/)).toBeInTheDocument();
    });
    expect(screen.getByText("💡 连接超时，请检查网络或服务地址")).toBeInTheDocument();
  });

  it("连接测试抛出非 Error 值 → String(err) 分支", async () => {
    seedLocalModel();
    m.testAIConnection.mockRejectedValue("boom-string");
    renderSettings();
    clickSidebar(T("settings.cluster"));
    fireEvent.click(screen.getByRole("button", { name: /测试当前模型连接/ }));
    await waitFor(() => {
      expect(screen.getByText(/连接失败 \(/)).toBeInTheDocument();
    });
    expect(screen.getByText("💡 boom-string")).toBeInTheDocument();
  });

  it("云端模型（isLocal=false）且 aiBaseUrl 为空 → config.baseUrl 为空串；aiApiKey 为空 → 空串", async () => {
    seedSettings({ values: { aiModel: "m-gpt", aiBaseUrl: "", aiApiKey: "" } });
    useProviderSlice.setState({
      configuredModels: [
        makeConfiguredModel({ id: "m-gpt", providerId: "openai", providerLabel: "OpenAI", model: "gpt-4o" }),
      ],
    });
    m.testAIConnection.mockResolvedValue(passResult());
    renderSettings();
    clickSidebar(T("settings.cluster"));
    fireEvent.click(screen.getByRole("button", { name: /测试当前模型连接/ }));
    await waitFor(() => {
      expect(screen.getByText(/连接测试通过 \(/)).toBeInTheDocument();
    });
    const cfg = m.testAIConnection.mock.calls[0][0];
    expect(cfg.baseUrl).toBe(""); // isLocal=false 且 aiBaseUrl 空 → "" 分支
    expect(cfg.apiKey).toBe(""); // aiApiKey || "" 的空分支
    expect(cfg.modelId).toBe("m-gpt");
  });

  it("aiBaseUrl 非空时直接采用（|| 的真值分支）", async () => {
    seedSettings({ values: { aiModel: "m-gpt", aiBaseUrl: "https://api.example.com/v1", aiApiKey: "sk-2" } });
    useProviderSlice.setState({
      configuredModels: [
        makeConfiguredModel({ id: "m-gpt", providerId: "openai", providerLabel: "OpenAI", model: "gpt-4o" }),
      ],
    });
    m.testAIConnection.mockResolvedValue(passResult());
    renderSettings();
    clickSidebar(T("settings.cluster"));
    fireEvent.click(screen.getByRole("button", { name: /测试当前模型连接/ }));
    await waitFor(() => {
      expect(screen.getByText(/连接测试通过 \(/)).toBeInTheDocument();
    });
    const cfg = m.testAIConnection.mock.calls[0][0];
    expect(cfg.baseUrl).toBe("https://api.example.com/v1");
    expect(cfg.apiKey).toBe("sk-2");
  });

  it("testing 中间态：按钮禁用并显示正在测试连接，完成后恢复", async () => {
    seedLocalModel();
    let resolveFn!: (r: ConnectionTestResult) => void;
    m.testAIConnection.mockReturnValue(
      new Promise<ConnectionTestResult>((res) => { resolveFn = res; }),
    );
    renderSettings();
    clickSidebar(T("settings.cluster"));
    const btn = screen.getByRole("button", { name: /测试当前模型连接/ });
    fireEvent.click(btn);
    expect(screen.getByText(/正在测试连接/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /正在测试连接/ })).toBeDisabled();
    resolveFn(passResult());
    await waitFor(() => {
      expect(screen.getByText(/连接测试通过 \(/)).toBeInTheDocument();
    });
  });
});

// ============================================================
// ai 分区（模型下拉）
// ============================================================

describe("SystemSettings — ai 分区", () => {
  it("有可用模型：本地模型带 🟢 前缀；切换默认模型写入 store", () => {
    useProviderSlice.setState({
      configuredModels: [
        makeConfiguredModel({ id: "m-local", providerId: "ollama", providerLabel: "Ollama (本地)", model: "llama3-local" }),
        makeConfiguredModel({ id: "m-gpt", providerId: "openai", providerLabel: "OpenAI", model: "gpt-4o" }),
      ],
    });
    renderSettings();
    clickSidebar(T("settings.aiLlm"));
    const select = screen.getByTitle("AI模型") as HTMLSelectElement;
    const options = Array.from(select.options).map((o) => o.textContent);
    expect(options).toContain("🟢 llama3-local (Ollama (本地))");
    expect(options).toContain("gpt-4o (OpenAI)");
    fireEvent.change(select, { target: { value: "m-gpt" } });
    expect(savedSettings().values.aiModel).toBe("m-gpt");
    expect(screen.getByText("⚠")).toBeInTheDocument();
  });

  it("无可用模型时下拉仅显示『暂无可用模型』", () => {
    renderSettings();
    clickSidebar(T("settings.aiLlm"));
    const select = screen.getByTitle("AI模型") as HTMLSelectElement;
    expect(select.options).toHaveLength(1);
    expect(select.options[0].textContent).toBe("暂无可用模型");
  });

  it("AI 数值字段与流式/记忆 Toggle", () => {
    renderSettings();
    clickSidebar(T("settings.aiLlm"));
    toggleSwitch("流式输出 (Stream)"); // aiStreamMode 默认 true
    expect(savedSettings().toggles.aiStreamMode).toBe(false);
    toggleSwitch("上下文记忆"); // aiContextMemory 默认 true
    expect(savedSettings().toggles.aiContextMemory).toBe(false);
    editField("温度", "0.7", "1.2");
    expect(savedSettings().values.aiTemperature).toBe("1.2");
    editField("最大 Token", "2048", "8192");
    expect(savedSettings().values.aiMaxTokens).toBe("8192");
  });
});

// ============================================================
// model / storage / websocket / pwa / security / notification / env 分区
// ============================================================

describe("SystemSettings — 其余分区控件", () => {
  it("model 分区：KV-Cache Toggle 翻转 cacheEnabled", () => {
    renderSettings();
    clickSidebar(T("settings.model"));
    expect(screen.getByTestId("unified-model-manager-stub")).toBeInTheDocument();
    toggleSwitch("推理缓存 (KV-Cache)"); // cacheEnabled 默认 true
    expect(savedSettings().toggles.cacheEnabled).toBe(false);
  });

  it("storage 分区：自动备份/数据压缩 Toggle 与备份调度字段", () => {
    renderSettings();
    clickSidebar(T("settings.storage"));
    toggleSwitch("自动备份"); // autoBackup 默认 true
    expect(savedSettings().toggles.autoBackup).toBe(false);
    editField("备份调度 (Cron)", "0 2 * * *", "0 3 * * *");
    expect(savedSettings().values.backupSchedule).toBe("0 3 * * *");
    toggleSwitch("数据压缩"); // dataCompression 默认 true
    expect(savedSettings().toggles.dataCompression).toBe(false);
  });

  it("websocket 分区：重连/心跳 Toggle 与数值字段", () => {
    renderSettings();
    clickSidebar(T("settings.websocket"));
    toggleSwitch("自动重连"); // wsAutoReconnect 默认 true
    expect(savedSettings().toggles.wsAutoReconnect).toBe(false);
    editField("重连间隔 (ms)", "5000", "8000");
    expect(savedSettings().values.wsReconnectInterval).toBe("8000");
    toggleSwitch("心跳检测"); // wsHeartbeat 默认 true
    expect(savedSettings().toggles.wsHeartbeat).toBe(false);
    editField("心跳间隔 (ms)", "30000", "15000");
    expect(savedSettings().values.wsHeartbeatInterval).toBe("15000");
    editField("UI 更新节流 (ms)", "100", "250");
    expect(savedSettings().values.wsThrottleMs).toBe("250");
  });

  it("pwa 分区：PWA Toggle 与缓存大小/TTL 下拉", () => {
    renderSettings();
    clickSidebar(T("settings.pwaOffline"));
    toggleSwitch("启用 PWA"); // cacheEnabled 默认 true
    expect(savedSettings().toggles.cacheEnabled).toBe(false);
    fireEvent.change(screen.getByTitle("缓存大小"), { target: { value: "2048" } });
    expect(savedSettings().values.cacheSize).toBe("2048");
    fireEvent.change(screen.getByTitle("缓存TTL"), { target: { value: "7200" } });
    expect(savedSettings().values.cacheTTL).toBe("7200");
  });

  it("security 分区：安全 Toggle、会话超时下拉、IP 白名单文本域", () => {
    renderSettings();
    clickSidebar(T("settings.security"));
    // mfa/auditLog/rateLimiting/corsEnabled 默认全 true
    toggleSwitch("多因素认证 (MFA)");
    expect(savedSettings().toggles.mfa).toBe(false);
    toggleSwitch("审计日志");
    expect(savedSettings().toggles.auditLog).toBe(false);
    toggleSwitch("API 速率限制");
    expect(savedSettings().toggles.rateLimiting).toBe(false);
    toggleSwitch("CORS 跨域");
    expect(savedSettings().toggles.corsEnabled).toBe(false);
    const timeout = screen.getByTitle("会话超时") as HTMLSelectElement;
    fireEvent.change(timeout, { target: { value: "480" } });
    expect(savedSettings().values.sessionTimeout).toBe("480");
    fireEvent.change(timeout, { target: { value: "0" } });
    expect(timeout.value).toBe("0");
    const textarea = screen.getByTitle("IP白名单") as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: "10.0.0.0/8\n192.168.0.0/16" } });
    expect(savedSettings().values.ipWhitelist).toBe("10.0.0.0/8\n192.168.0.0/16");
  });

  it("notification 分区：通知 Toggle、阈值滑块、邮箱字段", () => {
    renderSettings();
    clickSidebar(T("settings.notification"));
    toggleSwitch("Slack 通知"); // alertSlack 默认 false → 翻为 true
    expect(savedSettings().toggles.alertSlack).toBe(true);
    toggleSwitch("邮件通知"); // alertEmail 默认 true → 翻为 false
    expect(savedSettings().toggles.alertEmail).toBe(false);
    const gpu = screen.getByTitle("GPU使用率告警阈值") as HTMLInputElement;
    fireEvent.change(gpu, { target: { value: "85" } });
    expect(screen.getByText("85%")).toBeInTheDocument();
    const temp = screen.getByTitle("温度告警阈值") as HTMLInputElement;
    fireEvent.change(temp, { target: { value: "88" } });
    expect(screen.getByText("88°C")).toBeInTheDocument();
    editField("通知邮箱", "admin@cloudpivot.ai", "ops@yyc3.io");
    expect(savedSettings().values.alertEmailAddr).toBe("ops@yyc3.io");
  });

  it("env 分区：数据库主机等字段编辑", () => {
    renderSettings();
    clickSidebar(T("settings.envVars"));
    editField("数据库主机", "localhost", "db.internal");
    expect(savedSettings().values.dbHost).toBe("db.internal");
    editField("数据库名称", "cpim_matrix", "matrix_v2");
    expect(savedSettings().values.dbName).toBe("matrix_v2");
  });
});

// ============================================================
// advanced 分区（APIEndpointConfig 子组件 + 调试区 + 危险区）
// ============================================================

describe("SystemSettings — advanced 分区 / APIEndpointConfig", () => {
  it("概要默认显示 Mock 模式；切换启用后端 API → 概要变已启用并持久化", () => {
    renderSettings();
    clickSidebar(T("settings.advanced"));
    expect(screen.getByText("Mock 模式")).toBeInTheDocument();
    // boolean 型 meta：enableBackend 默认 false → 行内 Toggle title "开启"
    fireEvent.click(within(rowOf("启用后端 API")).getByRole("button"));
    const apiRaw = localStorage.getItem("yyc3_api_endpoints");
    expect(apiRaw).not.toBeNull();
    expect(JSON.parse(apiRaw as string).enableBackend).toBe(true);
    expect(toast.success).toHaveBeenCalledWith("已更新: enableBackend", expect.anything());
    expect(screen.getByText("已启用")).toBeInTheDocument();
    expect(screen.queryByText("Mock 模式")).toBeNull();
  });

  it("timeout 数字输入：合法值更新概要秒数；清空（parseInt→NaN→0）被校验拒绝仍弹 toast", () => {
    renderSettings();
    clickSidebar(T("settings.advanced"));
    const input = screen.getByTitle("数值输入") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "20000" } });
    expect(toast.success).toHaveBeenCalledWith("已更新: timeout", expect.anything());
    expect(screen.getByText("20s")).toBeInTheDocument();
    // 清空输入 → parseInt("") 为 NaN → || 0 分支；0 < 1000 校验失败，配置保持原值
    fireEvent.change(input, { target: { value: "" } });
    expect(toast.success).toHaveBeenCalledWith("已更新: timeout", expect.anything());
    expect(screen.getByText("20s")).toBeInTheDocument();
  });

  it("maxRetries：预设按钮 0~5、滑块、提示文案两态", () => {
    renderSettings();
    clickSidebar(T("settings.advanced"));
    // 默认 maxRetries=2 → 提示指数退避文案
    expect(screen.getByText(/失败后最多重试 2 次/)).toBeInTheDocument();
    // 点击预设 3
    fireEvent.click(screen.getByRole("button", { name: "3" }));
    expect(toast.success).toHaveBeenCalledWith("已更新: maxRetries", expect.anything());
    expect(screen.getByText(/失败后最多重试 3 次 \(指数退避: 500ms → 1000ms → 2000ms\)/)).toBeInTheDocument();
    // 点击预设 0 → 不重试分支
    fireEvent.click(screen.getByRole("button", { name: "0" }));
    expect(screen.getByText("不重试，请求失败立即返回")).toBeInTheDocument();
    // 滑块拖到 5 → 8000ms 出现在退避序列里
    fireEvent.change(screen.getByTitle("滑块"), { target: { value: "5" } });
    expect(screen.getByText(/8000ms/)).toBeInTheDocument();
  });

  it("URL 型端点输入变更（fsBase/dbBase）并持久化", () => {
    renderSettings();
    clickSidebar(T("settings.advanced"));
    const fsBase = screen.getByDisplayValue("/api/fs") as HTMLInputElement;
    fireEvent.change(fsBase, { target: { value: "/api/fs2" } });
    expect(toast.success).toHaveBeenCalledWith("已更新: fsBase", expect.anything());
    expect((screen.getByDisplayValue("/api/fs2") as HTMLInputElement).value).toBe("/api/fs2");
    const dbBase = screen.getByDisplayValue("/api/db") as HTMLInputElement;
    fireEvent.change(dbBase, { target: { value: "/api/db9" } });
    expect(toast.success).toHaveBeenCalledWith("已更新: dbBase", expect.anything());
    expect(JSON.parse(localStorage.getItem("yyc3_api_endpoints") as string).dbBase).toBe("/api/db9");
  });

  it("重置默认按钮：恢复 API 默认配置并 toast 提示", () => {
    renderSettings();
    clickSidebar(T("settings.advanced"));
    // 页面有两个"重置默认"（APIEndpointConfig 内 + 底部保存栏），取第一个（组件内）
    fireEvent.click(screen.getAllByText("重置默认")[0]);
    expect(toast.info).toHaveBeenCalledWith("API 配置已重置为默认值");
    expect(screen.getByText("Mock 模式")).toBeInTheDocument();
  });

  it("调试区 Toggle 与日志级别下拉", () => {
    renderSettings();
    clickSidebar(T("settings.advanced"));
    toggleSwitch("调试模式"); // debugMode 默认 false → 翻为 true
    expect(savedSettings().toggles.debugMode).toBe(true);
    toggleSwitch("性能日志"); // performanceLog 默认 true → 翻为 false
    expect(savedSettings().toggles.performanceLog).toBe(false);
    toggleSwitch("自动更新"); // autoUpdate 默认 false → 翻为 true
    expect(savedSettings().toggles.autoUpdate).toBe(true);
    const logLevel = screen.getByTitle("日志级别") as HTMLSelectElement;
    fireEvent.change(logLevel, { target: { value: "debug" } });
    expect(savedSettings().values.logLevel).toBe("debug");
    editField("日志保留天数", "30", "90");
    expect(savedSettings().values.logRetention).toBe("90");
  });

  // 2026-12-12 修复回归：危险区两按钮原未绑定 onClick（点击无任何效果），
  // 已接线 window.confirm 确认 + resetSettings / clearAllStorage + toast 反馈
  it("危险区按钮：确认后重置设置并 toast；取消则不动作", () => {
    renderSettings();
    clickSidebar(T("settings.advanced"));

    editField("日志保留天数", "30", "90");
    expect(savedSettings().values.logRetention).toBe("90");

    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    fireEvent.click(screen.getByText(/重置所有设置为默认值/));
    expect(confirmSpy).toHaveBeenCalled();
    expect(savedSettings().values.logRetention).toBe("90"); // 取消 → 不重置
    expect(toast.info).not.toHaveBeenCalled();

    confirmSpy.mockReturnValue(true);
    fireEvent.click(screen.getByText(/重置所有设置为默认值/));
    expect(savedSettings().values.logRetention).not.toBe("90"); // 确认 → 重置回默认
    expect(toast.info).toHaveBeenCalled();
    confirmSpy.mockRestore();
  });

  it("危险区按钮：确认后清除缓存数据并 toast", () => {
    const clearSpy = vi.fn();
    vi.doMock("@yyc3-deepstack/core/yyc3-storage", () => ({
      clearAllStorage: (...args: unknown[]) => clearSpy(...(args as [])),
    }));
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    renderSettings();
    clickSidebar(T("settings.advanced"));
    fireEvent.click(screen.getByText(/清除所有缓存数据/));
    expect(confirmSpy).toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalled();
    confirmSpy.mockRestore();
    vi.doUnmock("@yyc3-deepstack/core/yyc3-storage");
    vi.restoreAllMocks();
  });
});
