// @vitest-environment jsdom
/**
 * wave3-model-provider-panel-sl.test.tsx
 * =======================================
 * 第三波深测: components/ModelProviderPanel (hook mock 隔离, 组件分支全覆盖)
 *
 * - Header: 导出 (Blob/URL stub) / 导入面板开合 + 执行导入成功/失败文案 / 自定义服务商按钮 → 编辑器
 * - 统计 4 卡 + isMobile 布局分支
 * - 服务商注册表: 收起态 chips (内置/自定义/local 图标) + 展开列表 (编辑/删除按钮, 内置无删除)
 * - Ollama 区: 本地模型 grid (formatSize 三分支 GB/MB/B) / 空态 loading|noModels / ollamaError / 刷新按钮
 * - 已配置模型: active/error/unchecked 三种状态图标 + 测试/删除按钮 + 空态
 * - AddModelModal 与 ProviderEditorModal 以桩替换 (各自有专门测试)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, cleanup } from "@testing-library/react";
import React from "react";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

vi.mock("../hooks/useI18n", () => ({
  useI18n: () => ({ t: (key: string) => {
    const map: Record<string, string> = {
      "modelProvider.title": "模型提供商",
      "modelProvider.subtitle": "AI 模型服务商管理",
      "modelProvider.addModel": "添加模型",
      "modelProvider.statusActive": "可用",
      "modelProvider.statusError": "异常",
      "modelProvider.statusUnchecked": "未检测",
      "modelProvider.totalModels": "模型总数",
      "modelProvider.activeModels": "可用模型",
      "modelProvider.ollamaModels": "Ollama 模型",
      "modelProvider.ollamaLocal": "Ollama 本地",
      "modelProvider.loadingModels": "加载中...",
      "modelProvider.noOllamaModels": "暂无本地模型",
      "modelProvider.configuredModels": "已配置模型",
      "modelProvider.noConfigured": "暂无已配置模型",
      "modelProvider.noConfiguredHint": "先添加一个模型",
      "modelProvider.testConnection": "测试连接",
      "common.delete": "删除",
      "common.refresh": "刷新",
    };
    return map[key] ?? key;
  }, locale: "zh-CN", setLocale: vi.fn() }),
}));

vi.mock("@yyc3-deepstack/core/view-context", () => ({
  ViewContext: React.createContext<{ isMobile: boolean } | null>(null),
}));

vi.mock("../components/AddModelModal", () => ({
  AddModelModal: (props: { isOpen: boolean }) => (
    <div data-testid="add-model-stub">{props.isOpen ? "add-open" : "add-closed"}</div>
  ),
}));

vi.mock("../components/ProviderEditorModal", () => ({
  ProviderEditorModal: (props: { isOpen: boolean; editingProvider: { id: string } | null }) => (
    <div data-testid="provider-editor-stub">
      {props.isOpen ? `editor-open:${props.editingProvider?.id ?? "new"}` : "editor-closed"}
    </div>
  ),
}));

const mockState = vi.hoisted(() => ({
  providerApi: { raw: {} as Record<string, any> },
}));

vi.mock("../hooks/useModelProvider", () => ({
  useModelProvider: () => mockState.providerApi.raw,
}));

import { ModelProviderPanel } from "../components/ModelProviderPanel";
import { ViewContext } from "@yyc3-deepstack/core/view-context";
import type { ModelProviderDef, OllamaModel, ConfiguredModel } from "../types";

const providerDef = (o: Partial<ModelProviderDef> & { id: string; label: string }): ModelProviderDef => ({
  baseUrl: "https://api.p.com/v1", authType: "bearer", requiresApiKey: true,
  isLocal: false, isBuiltin: false, isCustom: false, models: ["m-1"], createdAt: 1, ...o,
}) as ModelProviderDef;

const ollamaM = (name: string, size: number): OllamaModel => ({
  name, model: name, modified_at: "", size, digest: "d",
  details: { parent_model: "", format: "gguf", family: "q", parameter_size: "8B", quantization_level: "Q4" },
});

const configured = (o: Partial<ConfiguredModel> & { id: string; model: string }): ConfiguredModel => ({
  providerId: "openai", providerLabel: "OpenAI", baseUrl: "https://api.p.com/v1",
  apiKey: "", status: "unchecked", createdAt: 1, ...o,
}) as ConfiguredModel;

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  URL.createObjectURL = vi.fn(() => "blob:mock");
  URL.revokeObjectURL = vi.fn();
  mockState.providerApi.raw = {
    providers: [],
    configuredModels: [],
    ollamaModels: [],
    ollamaLoading: false,
    ollamaError: null,
    stats: { total: 0, active: 0, totalProviders: 0, ollamaCount: 0, customProviders: 0 },
    modalOpen: false,
    openModal: vi.fn(),
    closeModal: vi.fn(),
    addModel: vi.fn(),
    removeModel: vi.fn(),
    testConnection: vi.fn(),
    fetchOllamaModels: vi.fn(),
    addProvider: vi.fn(),
    updateProvider: vi.fn(),
    removeProvider: vi.fn(),
    resetProvider: vi.fn(),
    addModelToProvider: vi.fn(),
    removeModelFromProvider: vi.fn(),
    exportConfig: vi.fn(() => "{}"),
    importConfig: vi.fn(() => true),
  };
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderPanel(isMobile = false) {
  return render(
    <ViewContext.Provider value={{ isMobile } as never}>
      <ModelProviderPanel />
    </ViewContext.Provider>,
  );
}

/* ============================================================ */

describe("ModelProviderPanel — Header / 导入导出", () => {
  it("标题 + 导出按钮 (Blob 下载)", () => {
    renderPanel();
    expect(screen.getByText("模型提供商")).toBeInTheDocument();
    fireEvent.click(screen.getByTitle("导出配置"));
    expect(mockState.providerApi.raw.exportConfig).toHaveBeenCalled();
    expect(URL.createObjectURL).toHaveBeenCalled();
  });

  it("导入面板开合 + 执行导入成功 (清空文案, 1.5s 后自动收起)", async () => {
    vi.useFakeTimers();
    renderPanel();
    expect(screen.queryByText(/导入配置/)).toBeNull();
    fireEvent.click(screen.getByTitle("导入配置"));
    expect(screen.getByPlaceholderText(/粘贴从「导出」获取的 JSON 配置/)).toBeInTheDocument();
    const execBtn = screen.getByText("执行导入") as HTMLButtonElement;
    expect(execBtn.disabled).toBe(true); // 空文本禁用
    fireEvent.change(screen.getByPlaceholderText(/粘贴从「导出」获取的 JSON 配置/), { target: { value: "{}" } });
    expect((screen.getByText("执行导入") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByText("执行导入"));
    expect(mockState.providerApi.raw.importConfig).toHaveBeenCalledWith("{}");
    expect(screen.getByText("导入成功")).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
    expect(screen.queryByText(/导入配置/)).toBeNull(); // 自动收起
    vi.useRealTimers();
  });

  it("导入失败文案", () => {
    mockState.providerApi.raw.importConfig = vi.fn(() => false);
    renderPanel();
    fireEvent.click(screen.getByTitle("导入配置"));
    fireEvent.change(screen.getByPlaceholderText(/粘贴从「导出」获取的 JSON 配置/), { target: { value: "{bad" } });
    fireEvent.click(screen.getByText("执行导入"));
    expect(screen.getByText(/导入失败/)).toBeInTheDocument();
  });

  it("导入面板再次点击收起 (toggle)", () => {
    renderPanel();
    fireEvent.click(screen.getByTitle("导入配置"));
    fireEvent.click(screen.getByTitle("导入配置"));
    expect(screen.queryByText(/导入配置/)).toBeNull();
  });

  it("自定义服务商按钮 → ProviderEditorModal 打开 (new)", () => {
    renderPanel();
    expect(screen.getByText("editor-closed")).toBeInTheDocument();
    fireEvent.click(screen.getByText("自定义服务商"));
    expect(screen.getByText("editor-open:new")).toBeInTheDocument();
  });

  it("添加模型按钮 → openModal 调用; modalOpen=true 时 AddModelModal 打开", () => {
    renderPanel();
    expect(screen.getByText("add-closed")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("open-add-model"));
    expect(mockState.providerApi.raw.openModal).toHaveBeenCalled();
    cleanup();
    mockState.providerApi.raw.modalOpen = true;
    renderPanel();
    expect(screen.getByText("add-open")).toBeInTheDocument();
  });
});

describe("ModelProviderPanel — 统计与服务商注册表", () => {
  const providers = [
    providerDef({ id: "openai", label: "OpenAI", isBuiltin: true }),
    providerDef({ id: "zhipu", label: "Zhipu", isBuiltin: true, isLocal: true }),
    providerDef({ id: "myprov", label: "MyProv", isCustom: true }),
  ];

  it("统计卡渲染; isMobile=false → grid-cols-4", () => {
    mockState.providerApi.raw.stats = { total: 5, active: 3, totalProviders: 2, ollamaCount: 4, customProviders: 0 };
    const { container } = renderPanel();
    expect(screen.getByText("5")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText("4")).toBeInTheDocument();
    expect(container.querySelector(".grid-cols-4")).not.toBeNull();
  });

  it("isMobile=true → grid-cols-2", () => {
    const { container } = renderPanel(true);
    expect(container.querySelector(".grid-cols-2")).not.toBeNull();
  });

  it("注册表收起态: chips (local Server 图标 / Globe 图标 / 自定义 * 标记); 点击 chip → 编辑器打开", () => {
    mockState.providerApi.raw.providers = providers;
    renderPanel();
    const chip = screen.getByText("MyProv").closest("button")!;
    expect(chip.textContent).toContain("*");
    expect(chip.querySelector("svg.lucide-globe")).toBeTruthy();
    const localChip = screen.getByText("Zhipu").closest("button")!;
    expect(localChip.querySelector("svg.lucide-server")).toBeTruthy();
    fireEvent.click(chip);
    expect(screen.getByText("editor-open:myprov")).toBeInTheDocument();
  });

  it("展开列表: 编辑按钮 (所有) / 删除按钮 (仅自定义); 内置无删除", () => {
    mockState.providerApi.raw.providers = providers;
    renderPanel();
    fireEvent.click(screen.getByText("展开"));
    // 每行编辑按钮
    const editBtns = screen.getAllByTitle("编辑服务商");
    expect(editBtns.length).toBe(3);
    fireEvent.click(editBtns[2]);
    expect(screen.getByText("editor-open:myprov")).toBeInTheDocument();
    // 删除按钮只有 1 个 (自定义)
    const delBtns = screen.getAllByTitle("删除服务商");
    expect(delBtns.length).toBe(1);
    fireEvent.click(delBtns[0]);
    expect(mockState.providerApi.raw.removeProvider).toHaveBeenCalledWith("myprov");
  });

  it("注册表收起/展开 toggle + customProviders 徽标", () => {
    mockState.providerApi.raw.providers = providers;
    mockState.providerApi.raw.stats = { total: 5, active: 3, totalProviders: 3, ollamaCount: 0, customProviders: 1 };
    renderPanel();
    expect(screen.getByText(/1 自定义/)).toBeInTheDocument();
    fireEvent.click(screen.getByText("展开"));
    expect(screen.getByText("收起")).toBeInTheDocument();
    expect(screen.getAllByText("内置").length).toBe(2);
    expect(screen.getByText("自定义")).toBeInTheDocument();
  });
});

describe("ModelProviderPanel — Ollama 区", () => {
  it("本地模型 grid + formatSize 三分支 (GB/MB/B)", () => {
    mockState.providerApi.raw.ollamaModels = [ollamaM("big", 1_500_000_000), ollamaM("mid", 4_200_000), ollamaM("tiny", 512)];
    renderPanel();
    expect(screen.getByText("big")).toBeInTheDocument();
    expect(screen.getByText(/1\.5GB/)).toBeInTheDocument();
    expect(screen.getByText(/4MB/)).toBeInTheDocument();
    expect(screen.getByText(/512B/)).toBeInTheDocument();
  });

  it("空态: loading → 加载中; 非空 providers ollama baseUrl 显示; 刷新按钮", () => {
    mockState.providerApi.raw.ollamaLoading = true;
    mockState.providerApi.raw.providers = [providerDef({ id: "ollama", label: "Ollama", isLocal: true, baseUrl: "http://1.2.3.4:11434" })];
    const { rerender } = renderPanel();
    expect(screen.getByText(/loading|加载中/i)).toBeInTheDocument();
    expect(screen.getByText("http://1.2.3.4:11434")).toBeInTheDocument();
    // loading=true 时刷新按钮禁用
    expect((screen.getByTestId("refresh-ollama-models") as HTMLButtonElement).disabled).toBe(true);
    // loading=false → 可点击
    mockState.providerApi.raw.ollamaLoading = false;
    rerender(
      <ViewContext.Provider value={{ isMobile: false } as never}>
        <ModelProviderPanel />
      </ViewContext.Provider>,
    );
    fireEvent.click(screen.getByTestId("refresh-ollama-models"));
    expect(mockState.providerApi.raw.fetchOllamaModels).toHaveBeenCalled();
  });

  it("空态 (非 loading): 暂无本地模型文案", () => {
    renderPanel();
    expect(screen.getByText("暂无本地模型")).toBeInTheDocument();
  });

  it("ollamaError 显示", () => {
    mockState.providerApi.raw.ollamaError = "fetch 失败";
    renderPanel();
    expect(screen.getByText("fetch 失败")).toBeInTheDocument();
  });
});

describe("ModelProviderPanel — 已配置模型", () => {
  it("三种状态图标 + 测试连接/删除按钮", () => {
    mockState.providerApi.raw.configuredModels = [
      configured({ id: "c1", model: "glm-4", status: "active" }),
      configured({ id: "c2", model: "gpt-4o", status: "error", providerId: "openai", providerLabel: "OpenAI" }),
      configured({ id: "c3", model: "kimi", status: "unchecked", providerLabel: "Kimi" }),
    ];
    renderPanel();
    expect(screen.getByText("glm-4")).toBeInTheDocument();
    const c1 = screen.getByTestId("configured-model-c1");
    expect(c1.querySelector("svg.lucide-circle-check-big")).toBeTruthy();
    const c2 = screen.getByTestId("configured-model-c2");
    expect(c2.querySelector("svg.lucide-circle-alert")).toBeTruthy();
    const c3 = screen.getByTestId("configured-model-c3");
    expect(c3.querySelector("svg.lucide-circle-help")).toBeTruthy();
    // 测试 / 删除
    fireEvent.click(c1.querySelector('button[title="测试连接"]')!);
    expect(mockState.providerApi.raw.testConnection).toHaveBeenCalledWith("c1");
    fireEvent.click(c3.querySelector('button[title="删除"]')!);
    expect(mockState.providerApi.raw.removeModel).toHaveBeenCalledWith("c3");
  });

  it("空态文案", () => {
    renderPanel();
    expect(screen.getByText("暂无已配置模型")).toBeInTheDocument();
    expect(screen.getByText("先添加一个模型")).toBeInTheDocument();
  });
});
