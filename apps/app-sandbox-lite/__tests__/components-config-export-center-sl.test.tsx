// @vitest-environment jsdom
/**
 * components-config-export-center-sl.test.tsx
 * ============================================
 * ConfigExportCenter 分支/语句覆盖深测 (sl = sandbox-lite deep)
 *
 * 覆盖:
 * - 模块选择 (默认选中 / toggle 开关 / 全不选 → 导出禁用)
 * - 导出 (Blob/anchor 下载 + toast 描述)
 * - 预览 JSON 展开/收起 + 复制
 * - 粘贴导入: 成功 / 部分失败 / 全部失败 / 空 JSON / 非法 JSON / 面板自动关闭
 * - 从文件导入 (FileReader)
 * - 每个模块的重置确认流 (确认/取消)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, act } from "@testing-library/react";
import React from "react";

// ── mocks ──
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const mockModelProvider = vi.hoisted(() => ({
  exportConfig: vi.fn(() => JSON.stringify({ providers: [{ id: "z-ai" }], configuredModels: [] })),
  importConfig: vi.fn(() => true),
}));
vi.mock("../hooks/useModelProvider", () => ({
  useModelProvider: () => mockModelProvider,
}));

const mockSettingsStore = vi.hoisted(() => ({
  exportSettings: vi.fn(() => JSON.stringify({ version: 1, toggles: {}, values: {} })),
  importSettings: vi.fn(() => true),
  resetSettings: vi.fn(),
}));
vi.mock("../hooks/useSettingsStore", () => ({
  useSettingsStore: () => mockSettingsStore,
}));

vi.mock("@yyc3-deepstack/core/db-queries", () => ({
  exportDbData: vi.fn(() => JSON.stringify({ models: [], nodes: [], agents: [] })),
  importDbData: vi.fn(() => true),
  resetDbModels: vi.fn(),
  resetDbAgents: vi.fn(),
  resetDbNodes: vi.fn(),
}));

vi.mock("@yyc3-deepstack/core/env-config", () => ({
  exportEnvConfig: vi.fn(() => JSON.stringify({ SYSTEM_NAME: "MockSys" })),
  importEnvConfig: vi.fn(() => true),
  resetEnvConfig: vi.fn(),
}));

import { ConfigExportCenter } from "../components/ConfigExportCenter";
import { toast } from "sonner";
import {
  importDbData, resetDbModels, resetDbAgents, resetDbNodes,
} from "@yyc3-deepstack/core/db-queries";
import { importEnvConfig, resetEnvConfig } from "@yyc3-deepstack/core/env-config";

// anchor click + URL blob stubs
let anchorClickSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mockModelProvider.importConfig.mockReturnValue(true);
  mockSettingsStore.importSettings.mockReturnValue(true);
  (importDbData as ReturnType<typeof vi.fn>).mockReturnValue(true);
  (importEnvConfig as ReturnType<typeof vi.fn>).mockReturnValue(true);
  vi.stubGlobal("URL", {
    ...URL,
    createObjectURL: vi.fn(() => "blob:mock-url"),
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

function clickCard(label: string) {
  // GlassCard onClick 挂在包含 label 的卡片容器上
  const text = screen.getByText(label);
  fireEvent.click(text.closest("div.relative.rounded-xl") ?? text);
}

describe("ConfigExportCenter — 渲染与模块选择", () => {
  it("渲染标题与 4 个模块卡片", () => {
    render(<ConfigExportCenter />);
    expect(screen.getByText("配置中心")).toBeInTheDocument();
    expect(screen.getByText("服务商 + 模型配置")).toBeInTheDocument();
    expect(screen.getByText("系统设置")).toBeInTheDocument();
    expect(screen.getByText("业务数据")).toBeInTheDocument();
    expect(screen.getByText("环境变量")).toBeInTheDocument();
    expect(screen.getByText("导出选中")).toBeInTheDocument();
    expect(screen.getByText("粘贴导入")).toBeInTheDocument();
    expect(screen.getByText("从文件导入")).toBeInTheDocument();
  });

  it("默认选中 providers/settings/database 三个模块 (导出可用)", () => {
    render(<ConfigExportCenter />);
    const exportBtn = screen.getByText("导出选中").closest("button");
    expect(exportBtn).not.toBeDisabled();
    const previewBtn = screen.getByText("预览导出 JSON").closest("button");
    expect(previewBtn).not.toBeDisabled();
  });

  it("toggle 模块: 点击环境变量加入选择, 再点移除", () => {
    render(<ConfigExportCenter />);
    // 导出 → toast 描述应含 3 个模块 (默认)
    fireEvent.click(screen.getByText("导出选中"));
    expect(toast.success).toHaveBeenCalledWith(
      "配置已导出",
      expect.objectContaining({ description: "包含: providers / settings / database" }),
    );
    // 加入 envConfig
    clickCard("环境变量");
    fireEvent.click(screen.getByText("导出选中"));
    const desc = (toast.success as ReturnType<typeof vi.fn>).mock.calls[1][1].description as string;
    expect(desc).toContain("envConfig");
    // 再点移除 envConfig
    clickCard("环境变量");
    fireEvent.click(screen.getByText("导出选中"));
    const desc2 = (toast.success as ReturnType<typeof vi.fn>).mock.calls[2][1].description as string;
    expect(desc2).not.toContain("envConfig");
  });

  it("全部取消选择后导出/预览按钮禁用", () => {
    render(<ConfigExportCenter />);
    clickCard("服务商 + 模型配置");
    clickCard("系统设置");
    clickCard("业务数据");
    expect(screen.getByText("导出选中").closest("button")).toBeDisabled();
    expect(screen.getByText("预览导出 JSON").closest("button")).toBeDisabled();
  });
});

describe("ConfigExportCenter — 导出与预览", () => {
  it("导出: 创建 Blob 下载并 revoke URL", () => {
    render(<ConfigExportCenter />);
    fireEvent.click(screen.getByText("导出选中"));
    expect(anchorClickSpy).toHaveBeenCalledTimes(1);
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:mock-url");
  });

  it("预览导出 JSON: 展开显示 _meta 与 providers 数据, 复制到剪贴板", async () => {
    const writeText = vi.fn();
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, writable: true });
    render(<ConfigExportCenter />);
    fireEvent.click(screen.getByText("预览导出 JSON"));
    const pre = await screen.findByText((_, el) => el?.tagName === "PRE");
    expect(pre.textContent).toContain("\"_meta\"");
    expect(pre.textContent).toContain("\"providers\"");
    expect(pre.textContent).toContain("\"settings\"");
    // 复制按钮出现
    fireEvent.click(screen.getByText("复制"));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("\"_meta\""));
    expect(toast.success).toHaveBeenCalledWith("已复制到剪贴板", expect.any(Object));
    // 2026-12-12 修复回归: 原 handlePreview 恒 setShowPreview(true) 导致「收起预览」永不收起;
    // 已改为 toggle —— 再次点击后面板收起, PRE 消失
    fireEvent.click(screen.getByText("收起预览"));
    expect(screen.queryByText((_, el) => el?.tagName === "PRE")).not.toBeInTheDocument();
  });
});

describe("ConfigExportCenter — 粘贴导入", () => {
  function openImport() {
    fireEvent.click(screen.getByText("粘贴导入"));
  }

  it("打开/关闭导入面板; 空文本时执行按钮禁用", () => {
    render(<ConfigExportCenter />);
    openImport();
    expect(screen.getByText("导入配置 (JSON)")).toBeInTheDocument();
    const runBtn = screen.getByText("执行导入").closest("button");
    expect(runBtn).toBeDisabled();
    // 关闭
    fireEvent.click(screen.getByText("导入配置 (JSON)").closest("div")!.parentElement!.querySelector("button")!);
  });

  it("成功导入 2 个模块并在 2s 后自动关闭面板", async () => {
    vi.useFakeTimers();
    render(<ConfigExportCenter />);
    openImport();
    const textarea = screen.getByPlaceholderText(/粘贴从「导出」获取的完整 JSON 配置/);
    fireEvent.change(textarea, {
      target: { value: JSON.stringify({ providers: { x: 1 }, settings: { y: 2 } }) },
    });
    fireEvent.click(screen.getByText("执行导入"));
    expect(mockModelProvider.importConfig).toHaveBeenCalledTimes(1);
    expect(mockSettingsStore.importSettings).toHaveBeenCalledTimes(1);
    expect(screen.getByText("成功导入 2 个模块")).toBeInTheDocument();
    expect(toast.success).toHaveBeenCalledWith("成功导入 2 个模块", expect.any(Object));
    // 2 秒后关闭并清空 (textarea 随面板一起卸载)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    expect(screen.queryByText("导入配置 (JSON)")).toBeNull();
    expect(screen.queryByPlaceholderText(/粘贴从「导出」获取的完整 JSON 配置/)).toBeNull();
  });

  it("字符串形态的 database/envConfig 也能导入 (4 个模块)", async () => {
    render(<ConfigExportCenter />);
    openImport();
    const textarea = screen.getByPlaceholderText(/粘贴从「导出」获取的完整 JSON 配置/);
    fireEvent.change(textarea, {
      target: {
        value: JSON.stringify({
          providers: "raw-string",
          settings: "raw-string",
          database: "raw-string",
          envConfig: "raw-string",
        }),
      },
    });
    fireEvent.click(screen.getByText("执行导入"));
    expect(await screen.findByText("成功导入 4 个模块")).toBeInTheDocument();
    expect(importEnvConfig).toHaveBeenCalledWith("raw-string");
    expect(importDbData).toHaveBeenCalledWith("raw-string");
  });

  it("import 函数全部返回 false → 未检测到有效数据模块", async () => {
    mockModelProvider.importConfig.mockReturnValue(false);
    mockSettingsStore.importSettings.mockReturnValue(false);
    (importDbData as ReturnType<typeof vi.fn>).mockReturnValue(false);
    render(<ConfigExportCenter />);
    openImport();
    fireEvent.change(screen.getByPlaceholderText(/粘贴从「导出」获取的完整 JSON 配置/), {
      target: { value: JSON.stringify({ providers: {}, settings: {} }) },
    });
    fireEvent.click(screen.getByText("执行导入"));
    expect(await screen.findByText("未检测到有效数据模块")).toBeInTheDocument();
  });

  it("空 JSON 对象 → 未检测到有效数据模块", async () => {
    render(<ConfigExportCenter />);
    openImport();
    fireEvent.change(screen.getByPlaceholderText(/粘贴从「导出」获取的完整 JSON 配置/), {
      target: { value: "{}" },
    });
    fireEvent.click(screen.getByText("执行导入"));
    expect(await screen.findByText("未检测到有效数据模块")).toBeInTheDocument();
  });

  it("非法 JSON → JSON 解析错误 + toast.error", async () => {
    render(<ConfigExportCenter />);
    openImport();
    fireEvent.change(screen.getByPlaceholderText(/粘贴从「导出」获取的完整 JSON 配置/), {
      target: { value: "{not-json" },
    });
    fireEvent.click(screen.getByText("执行导入"));
    expect(await screen.findByText(/JSON 解析错误:/)).toBeInTheDocument();
    expect(toast.error).toHaveBeenCalledWith("导入失败", expect.objectContaining({ description: expect.any(String) }));
  });

  it("修改 textarea 内容会清除上一次导入结果", async () => {
    render(<ConfigExportCenter />);
    openImport();
    const textarea = screen.getByPlaceholderText(/粘贴从「导出」获取的完整 JSON 配置/);
    fireEvent.change(textarea, { target: { value: "{bad" } });
    fireEvent.click(screen.getByText("执行导入"));
    expect(await screen.findByText(/JSON 解析错误:/)).toBeInTheDocument();
    fireEvent.change(textarea, { target: { value: "{}" } });
    expect(screen.queryByText(/JSON 解析错误:/)).toBeNull();
  });
});

describe("ConfigExportCenter — 从文件导入", () => {
  it("点击按钮创建 .json file input, 选择文件后读入文本并打开导入面板", async () => {
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
    let capturedInput: HTMLInputElement | null = null;
    const origCreate = document.createElement.bind(document);
    const createSpy = vi.spyOn(document, "createElement").mockImplementation((tag: string, opts?: any) => {
      const el = origCreate(tag, opts);
      if (tag === "input" && !capturedInput) capturedInput = el as HTMLInputElement;
      return el;
    });

    render(<ConfigExportCenter />);
    fireEvent.click(screen.getByText("从文件导入"));
    expect(capturedInput).not.toBeNull();
    expect(capturedInput!.type).toBe("file");
    expect(capturedInput!.accept).toBe(".json");
    expect(clickSpy).toHaveBeenCalled();

    const file = new File(["{\"providers\":{}}"], "cfg.json", { type: "application/json" });
    Object.defineProperty(capturedInput!, "files", { value: [file], configurable: true });
    capturedInput!.dispatchEvent(new Event("change", { bubbles: true }));

    await waitFor(() => {
      expect(screen.getByText("导入配置 (JSON)")).toBeInTheDocument();
    });
    const textarea = screen.getByPlaceholderText(/粘贴从「导出」获取的完整 JSON 配置/);
    expect((textarea as HTMLTextAreaElement).value).toBe("{\"providers\":{}}");

    createSpy.mockRestore();
    clickSpy.mockRestore();
  });

  it("文件为空 (无 files) 时不打开面板", () => {
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
    let capturedInput: HTMLInputElement | null = null;
    const origCreate = document.createElement.bind(document);
    const createSpy = vi.spyOn(document, "createElement").mockImplementation((tag: string, opts?: any) => {
      const el = origCreate(tag, opts);
      if (tag === "input" && !capturedInput) capturedInput = el as HTMLInputElement;
      return el;
    });
    render(<ConfigExportCenter />);
    fireEvent.click(screen.getByText("从文件导入"));
    Object.defineProperty(capturedInput!, "files", { value: [], configurable: true });
    capturedInput!.dispatchEvent(new Event("change", { bubbles: true }));
    expect(screen.queryByText("导入配置 (JSON)")).toBeNull();
    createSpy.mockRestore();
    clickSpy.mockRestore();
  });
});

describe("ConfigExportCenter — 重置确认流", () => {
  it("providers 模块重置: 确认后仅 toast (内置服务商不变), 关闭确认态", () => {
    render(<ConfigExportCenter />);
    // 每张卡片都有一个"恢复默认"按钮; 按模块顺序取第一个
    const resetBtns = screen.getAllByText("恢复默认");
    fireEvent.click(resetBtns[0]); // providers 卡片 (stopPropagation)
    expect(screen.getByText("确认重置?")).toBeInTheDocument();
    fireEvent.click(screen.getByText("确认"));
    expect(toast.info).toHaveBeenCalledWith("服务商已重置为初始配置", expect.any(Object));
    expect(mockSettingsStore.resetSettings).not.toHaveBeenCalled();
    expect(resetDbModels).not.toHaveBeenCalled();
    expect(resetEnvConfig).not.toHaveBeenCalled();
    expect(screen.queryByText("确认重置?")).toBeNull();
  });

  it("settings 模块重置: 调用 resetSettings", () => {
    render(<ConfigExportCenter />);
    fireEvent.click(screen.getAllByText("恢复默认")[1]);
    fireEvent.click(screen.getByText("确认"));
    expect(mockSettingsStore.resetSettings).toHaveBeenCalledTimes(1);
    expect(resetDbModels).not.toHaveBeenCalled();
  });

  it("database 模块重置: 调用 resetDbModels/Agents/Nodes", () => {
    render(<ConfigExportCenter />);
    fireEvent.click(screen.getAllByText("恢复默认")[2]);
    fireEvent.click(screen.getByText("确认"));
    expect(resetDbModels).toHaveBeenCalledTimes(1);
    expect(resetDbAgents).toHaveBeenCalledTimes(1);
    expect(resetDbNodes).toHaveBeenCalledTimes(1);
  });

  it("envConfig 模块重置: 调用 resetEnvConfig", () => {
    render(<ConfigExportCenter />);
    fireEvent.click(screen.getAllByText("恢复默认")[3]);
    fireEvent.click(screen.getByText("确认"));
    expect(resetEnvConfig).toHaveBeenCalledTimes(1);
  });

  it("取消重置: 不调用任何 reset, 确认态关闭", () => {
    render(<ConfigExportCenter />);
    fireEvent.click(screen.getAllByText("恢复默认")[2]);
    fireEvent.click(screen.getByText("取消"));
    expect(resetDbModels).not.toHaveBeenCalled();
    expect(screen.queryByText("确认重置?")).toBeNull();
  });
});
