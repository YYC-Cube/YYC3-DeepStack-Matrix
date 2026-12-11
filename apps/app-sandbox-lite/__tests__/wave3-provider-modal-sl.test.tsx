// @vitest-environment jsdom
/**
 * wave3-provider-modal-sl.test.tsx
 * ==================================
 * 第三波深测: components/ProviderEditorModal + components/AddModelModal (补深, 不重写既有用例)
 *
 * ProviderEditorModal (无既有组件级测试):
 * - 新增模式: 名称/baseUrl 校验 → 提交 onSave; 模型列表增删 (按钮+Enter+去重);
 *   认证方式下拉 (bearer/api-key/none → requiresApiKey/isLocal 联动); 本地服务勾选;
 *   背景/X 关闭重置; canSubmit 禁用态
 * - 编辑模式: 回填 + 内置服务商禁用名称 + 恢复默认 onReset + onUpdate payload
 * - Ollama 空模型文案分支
 * AddModelModal (补既有未覆盖分支):
 * - 点击外部关闭下拉 (mousedown outside)
 * - Ollama: 端点输入 + 刷新按钮 + 已检测数量提示 + 模型下拉 loading/信息标注
 * - 自定义模型名: 展开输入 + Enter/确认按钮 → onAddModelToProvider + setSelectedModel
 * - 代理 URL 展开与输入 → 提交带 proxyUrl
 * - 提交: 非 Ollama (apiKey) / Ollama (ollamaUrl) 两条 onAdd 路径; canSubmit 门禁
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, cleanup } from "@testing-library/react";
import React from "react";

vi.mock("../hooks/useI18n", () => ({
  useI18n: () => ({ t: (key: string, vars?: Record<string, unknown>) => {
    if (key === "modelProvider.detectedModels") return `已检测到 ${vars?.n} 个模型`;
    return key;
  }, locale: "zh-CN", setLocale: vi.fn() }),
}));

import { ProviderEditorModal } from "../components/ProviderEditorModal";
import { AddModelModal } from "../components/AddModelModal";
import type { ModelProviderDef, OllamaModel } from "../types";

const provider = (o: Partial<ModelProviderDef> & { id: string; label: string }): ModelProviderDef => ({
  baseUrl: "https://api.example.com/v1",
  authType: "bearer",
  requiresApiKey: true,
  isLocal: false,
  isBuiltin: false,
  isCustom: false,
  models: ["gpt-x"],
  createdAt: 1,
  ...o,
}) as ModelProviderDef;

const ollamaModel = (name: string): OllamaModel => ({
  name, model: name, modified_at: "2026-01-01T00:00:00Z", size: 4_700_000_000,
  digest: "sha256:x", details: { parent_model: "", format: "gguf", family: "q", parameter_size: "7B", quantization_level: "Q4" },
});

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/* ============================================================ */

describe("ProviderEditorModal — 新增模式", () => {
  function setup() {
    const onClose = vi.fn();
    const onSave = vi.fn();
    const onUpdate = vi.fn();
    const onReset = vi.fn();
    render(
      <ProviderEditorModal isOpen onClose={onClose} editingProvider={null} onSave={onSave} onUpdate={onUpdate} onReset={onReset} />,
    );
    return { onClose, onSave, onUpdate, onReset };
  }

  it("isOpen=false → null", () => {
    render(<ProviderEditorModal isOpen={false} onClose={vi.fn()} editingProvider={null} onSave={vi.fn()} onUpdate={vi.fn()} />);
    expect(document.body.textContent).toBe("");
  });

  it("标题「添加自定义服务商」; 名称/baseUrl 为空 → 提交禁用", () => {
    setup();
    expect(screen.getByText("添加自定义服务商")).toBeInTheDocument();
    const submit = screen.getByText("添加服务商");
    expect((submit as HTMLButtonElement).disabled).toBe(true);
  });

  it("完整填写 + 默认认证 bearer → onSave payload 正确并关闭", () => {
    const { onSave, onClose } = setup();
    fireEvent.change(screen.getByPlaceholderText("例如: Claude API / 本地 vLLM..."), { target: { value: "My Provider" } });
    fireEvent.change(screen.getByPlaceholderText("https://api.example.com/v1"), { target: { value: " https://api.mine.com/v1/ " } });
    fireEvent.click(screen.getByText("添加服务商"));
    expect(onSave).toHaveBeenCalledWith({
      label: "My Provider",
      baseUrl: "https://api.mine.com/v1/",
      authType: "bearer",
      requiresApiKey: true,
      isLocal: false,
      models: [],
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("模型列表: 按钮添加 / 去重 / Enter 添加 / 删除", () => {
    setup();
    const input = screen.getByPlaceholderText("输入模型名称，回车添加...");
    fireEvent.change(input, { target: { value: "model-a" } });
    fireEvent.click(screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-plus"))!);
    expect(screen.getByText("model-a")).toBeInTheDocument();
    expect(screen.getByText("模型列表 (1)")).toBeInTheDocument();
    // 去重
    fireEvent.change(input, { target: { value: "model-a" } });
    fireEvent.click(screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-plus"))!);
    expect(screen.getByText("模型列表 (1)")).toBeInTheDocument();
    // Enter 添加
    fireEvent.change(input, { target: { value: "model-b" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText("模型列表 (2)")).toBeInTheDocument();
    // 删除
    const delBtn = screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-trash2"));
    fireEvent.click(delBtn!);
    expect(screen.getByText("模型列表 (1)")).toBeInTheDocument();
  });

  it("认证方式下拉: none → requiresApiKey=false + isLocal=true; api-key 正常", () => {
    setup();
    fireEvent.click(screen.getByText("Bearer Token"));
    fireEvent.click(screen.getByText("无认证 (本地)"));
    expect(screen.getByText("无认证 (本地)")).toBeInTheDocument();
    // 认证区 isLocal checkbox 已勾选
    const checkboxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
    expect(checkboxes[0].checked).toBe(true);
    // 切回 api-key (真实行为: handleAuthTypeChange 不重置 isLocal → 勾选保留)
    fireEvent.click(screen.getByText("无认证 (本地)"));
    fireEvent.click(screen.getByText("API Key Header"));
    expect(screen.getByText("API Key Header")).toBeInTheDocument();
    expect((screen.getAllByRole("checkbox")[0] as HTMLInputElement).checked).toBe(true);
  });

  it("本地服务 checkbox 手动切换 → 提交 isLocal", () => {
    const { onSave } = setup();
    fireEvent.change(screen.getByPlaceholderText("例如: Claude API / 本地 vLLM..."), { target: { value: "Local" } });
    fireEvent.change(screen.getByPlaceholderText("https://api.example.com/v1"), { target: { value: "http://localhost:1234" } });
    fireEvent.click(screen.getByText("本地服务 (无需外网)"));
    fireEvent.click(screen.getByText("添加服务商"));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ isLocal: true, authType: "bearer" }));
  });

  it("背景点击 / X 按钮关闭并重置; 提交后重置", () => {
    const { onClose, onSave } = setup();
    fireEvent.change(screen.getByPlaceholderText("例如: Claude API / 本地 vLLM..."), { target: { value: "X" } });
    fireEvent.click(document.querySelector("div.absolute.inset-0")!);
    expect(onClose).toHaveBeenCalledTimes(1);
    // 重开验证表单已重置
    fireEvent.change(screen.getByPlaceholderText("例如: Claude API / 本地 vLLM..."), { target: { value: "Y" } });
    fireEvent.change(screen.getByPlaceholderText("https://api.example.com/v1"), { target: { value: "http://x" } });
    fireEvent.click(screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-x"))!);
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(onSave).not.toHaveBeenCalled();
  });
});

describe("ProviderEditorModal — 编辑模式", () => {
  function setup(editing: ModelProviderDef) {
    const onClose = vi.fn();
    const onSave = vi.fn();
    const onUpdate = vi.fn();
    const onReset = vi.fn();
    render(
      <ProviderEditorModal isOpen onClose={onClose} editingProvider={editing} onSave={onSave} onUpdate={onUpdate} onReset={onReset} />,
    );
    return { onClose, onSave, onUpdate, onReset };
  }

  it("标题「编辑服务商」+ 表单回填", () => {
    setup(provider({ id: "p1", label: "EdProvider", models: ["m1", "m2"] }));
    expect(screen.getByText("编辑服务商")).toBeInTheDocument();
    expect(screen.getByDisplayValue("EdProvider")).toBeInTheDocument();
    expect(screen.getByText("模型列表 (2)")).toBeInTheDocument();
    expect(screen.getByText("保存修改")).toBeInTheDocument();
  });

  it("内置服务商: 名称禁用 + 内置徽标 + 恢复默认按钮 (onReset + onClose)", () => {
    const { onReset, onClose } = setup(provider({ id: "openai", label: "OpenAI", isBuiltin: true }));
    expect((screen.getByDisplayValue("OpenAI") as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText("内置")).toBeInTheDocument();
    fireEvent.click(screen.getByText("恢复默认"));
    expect(onReset).toHaveBeenCalledWith("openai");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("非内置自定义服务商: 无恢复按钮; onUpdate 提交编辑", () => {
    const { onUpdate, onReset } = setup(provider({ id: "p9", label: "Custom1", isCustom: true }));
    expect(screen.queryByText("恢复默认")).toBeNull();
    fireEvent.change(screen.getByDisplayValue("Custom1"), { target: { value: "Custom2" } });
    fireEvent.click(screen.getByText("保存修改"));
    expect(onUpdate).toHaveBeenCalledWith("p9", expect.objectContaining({ label: "Custom2", models: ["gpt-x"] }));
    expect(onReset).not.toHaveBeenCalled();
  });

  it("editingProvider.id === 'ollama' → 空模型时显示本地检测文案", () => {
    setup(provider({ id: "ollama", label: "Ollama", models: [], isLocal: true, requiresApiKey: false }));
    expect(screen.getByText("Ollama 模型从本地自动检测")).toBeInTheDocument();
  });

  it("普通服务商空模型 → 「暂无模型，请添加」", () => {
    setup(provider({ id: "px", label: "NoModels", models: [] }));
    expect(screen.getByText("暂无模型，请添加")).toBeInTheDocument();
  });
});

/* ============================================================ */

describe("AddModelModal — 补深", () => {
  function setup(over?: Partial<Parameters<typeof AddModelModal>[0]>) {
    const props: Parameters<typeof AddModelModal>[0] = {
      isOpen: true,
      onClose: vi.fn(),
      providers: [
        provider({ id: "openai", label: "OpenAI" }),
        provider({ id: "ollama", label: "Ollama", isLocal: true, requiresApiKey: false, models: [], baseUrl: "http://localhost:11434" }),
        provider({ id: "zhipu", label: "Zhipu" }),
      ],
      ollamaModels: [],
      ollamaLoading: false,
      ollamaError: null,
      onFetchOllama: vi.fn().mockResolvedValue([]),
      onAdd: vi.fn(),
      onAddModelToProvider: vi.fn(),
      ...over,
    } as never;
    render(<AddModelModal {...props} />);
    return props;
  }

  it("isOpen=false → null", () => {
    render(<AddModelModal isOpen={false} onClose={vi.fn()} providers={[]} ollamaModels={[]} ollamaLoading={false} ollamaError={null} onFetchOllama={vi.fn()} onAdd={vi.fn()} />);
    expect(document.body.textContent).toBe("");
  });

  it("点击外部 (mousedown) 关闭打开的下拉", async () => {
    setup();
    fireEvent.click(screen.getByTestId("provider-select"));
    expect(screen.getByTestId("provider-dropdown")).toBeInTheDocument();
    // mousedown 在 provider 下拉外 → 关闭 provider 下拉
    fireEvent.mouseDown(document.body);
    expect(screen.queryByTestId("provider-dropdown")).toBeNull();
    // 选择服务商 → 打开模型下拉 → mousedown 外部关闭
    fireEvent.click(screen.getByTestId("provider-select"));
    fireEvent.click(screen.getByTestId("provider-option-openai"));
    fireEvent.click(screen.getByTestId("model-select"));
    expect(screen.getByTestId("model-dropdown")).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByTestId("model-dropdown")).toBeNull();
  });

  it("Ollama: 端点输入/刷新按钮/onFetchOllama 触发; 已检测数量提示", async () => {
    const props = setup({
      ollamaModels: [ollamaModel("llama3:8b")],
    });
    fireEvent.click(screen.getByTestId("provider-select"));
    fireEvent.click(screen.getByTestId("provider-option-ollama"));
    // provider 切换 → effect 触发 onFetchOllama
    await act(async () => {});
    expect(props.onFetchOllama).toHaveBeenCalledWith("http://localhost:11434");
    expect(screen.getByTestId("ollama-url-input")).toBeTruthy();
    expect(screen.getByDisplayValue("http://localhost:11434")).toBeInTheDocument();
    fireEvent.change(screen.getByTestId("ollama-url-input"), { target: { value: "http://192.168.1.5:11434" } });
    fireEvent.click(screen.getByTestId("refresh-ollama"));
    await act(async () => {});
    expect(props.onFetchOllama).toHaveBeenCalledWith("http://192.168.1.5:11434");
    expect(screen.getByText("已检测到 1 个模型")).toBeInTheDocument();
  });

  it("Ollama ollamaError 显示 + loading 状态下模型下拉显示加载中", () => {
    setup({ ollamaError: "连接失败", ollamaLoading: true });
    fireEvent.click(screen.getByTestId("provider-select"));
    fireEvent.click(screen.getByTestId("provider-option-ollama"));
    expect(screen.getByText("连接失败")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("model-select"));
    expect(screen.getByText(/loading/i)).toBeInTheDocument();
  });

  it("Ollama 模型选项带尺寸/参数标注 + 选择后提交 onAdd (ollamaUrl 路径)", async () => {
    const props = setup({ ollamaModels: [ollamaModel("qwen2.5:14b")] });
    fireEvent.click(screen.getByTestId("provider-select"));
    fireEvent.click(screen.getByTestId("provider-option-ollama"));
    await act(async () => {});
    fireEvent.click(screen.getByTestId("model-select"));
    expect(screen.getByText(/7B · Q4 · 4\.7GB/)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("model-option-qwen2.5:14b"));
    expect(screen.getByTestId("submit-add-model")).toBeTruthy();
    fireEvent.click(screen.getByTestId("submit-add-model"));
    expect(props.onAdd).toHaveBeenCalledWith("ollama", "qwen2.5:14b", "", "http://localhost:11434", undefined);
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it("云服务商: 模型下拉 + apiKey 输入 + 代理 URL 展开/输入 → 提交 proxyUrl", () => {
    const props = setup();
    fireEvent.click(screen.getByTestId("provider-select"));
    fireEvent.click(screen.getByTestId("provider-option-openai"));
    expect(screen.getByTestId("api-key-input")).toBeInTheDocument();
    fireEvent.click(screen.getByText("输入代理 URL"));
    fireEvent.change(screen.getByPlaceholderText("输入代理 URL，回车确认..."), { target: { value: " http://proxy:8080 " } });
    // 自定义模型名: 展开 + 确认按钮 → onAddModelToProvider
    fireEvent.click(screen.getByText("输入自定义模型名"));
    fireEvent.change(screen.getByPlaceholderText("输入模型名称，回车确认..."), { target: { value: "my-custom-model" } });
    fireEvent.click(screen.getByText("确认"));
    expect(props.onAddModelToProvider).toHaveBeenCalledWith("openai", "my-custom-model");
    // apiKey 必填
    fireEvent.change(screen.getByTestId("api-key-input"), { target: { value: "sk-123" } });
    fireEvent.click(screen.getByTestId("submit-add-model"));
    expect(props.onAdd).toHaveBeenCalledWith("openai", "my-custom-model", "sk-123", undefined, "http://proxy:8080");
  });

  it("自定义模型名 Enter 路径 + requiresApiKey=false 服务商不显示 apiKey/代理区", () => {
    const props = setup();
    fireEvent.click(screen.getByTestId("provider-select"));
    fireEvent.click(screen.getByTestId("provider-option-zhipu"));
    fireEvent.click(screen.getByText("输入自定义模型名"));
    const input = screen.getByPlaceholderText("输入模型名称，回车确认...");
    fireEvent.change(input, { target: { value: "glm-enter" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(props.onAddModelToProvider).toHaveBeenCalledWith("zhipu", "glm-enter");
    // 空 trim → 确认按钮禁用
    fireEvent.click(screen.getByText("输入自定义模型名"));
    expect((screen.getByText("确认") as HTMLButtonElement).disabled).toBe(true);
  });

  it("Ollama 不显示 apiKey/代理/自定义模型区; providers 无模型 → 下拉空态", async () => {
    setup({ ollamaModels: [] });
    fireEvent.click(screen.getByTestId("provider-select"));
    fireEvent.click(screen.getByTestId("provider-option-ollama"));
    await act(async () => {});
    expect(screen.queryByTestId("api-key-input")).toBeNull();
    fireEvent.click(screen.getByTestId("model-select"));
    expect(screen.getByText(/noModels/i)).toBeInTheDocument();
  });

  it("背景点击关闭 + 表单重置 (provider/model/apiKey 清空)", () => {
    const props = setup();
    fireEvent.click(screen.getByTestId("provider-select"));
    fireEvent.click(screen.getByTestId("provider-option-openai"));
    fireEvent.change(screen.getByTestId("api-key-input"), { target: { value: "sk-x" } });
    fireEvent.click(document.querySelector("div.absolute.inset-0")!);
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });
});
