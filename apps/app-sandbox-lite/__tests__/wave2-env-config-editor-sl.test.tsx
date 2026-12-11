// @vitest-environment jsdom
/**
 * wave2-env-config-editor-sl.test.tsx
 * ====================================
 * EnvConfigEditor 第二波覆盖深测
 *
 * 覆盖:
 * - 头部统计 (N 项配置 / N 项不可逆)
 * - 分组卡片展开/收起 (默认全展开)
 * - FieldRow boolean 分支: 切换开关
 * - FieldRow string 分支: 复制 / 进入编辑 / Enter 保存 / Escape/X 取消 / Check 保存
 * - FieldRow number 分支: 整数 / 小数 / 非法值 toast.error
 * - 重置 (window.confirm true/false)
 * - 导出 (Blob 下载)
 * - 导入 (FileReader 成功/失败/无文件)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import React from "react";

/* ── env-config mock (可变状态) ── */
const envState = vi.hoisted(() => {
  const defaults: Record<string, string | number | boolean> = {
    SYSTEM_NAME: "YYC³ Matrix", SYSTEM_VERSION: "3.2.0", SYSTEM_BUILD: "2026-04-09",
    CLUSTER_ID: "cpim-001", NODE_ENV: "development",
    API_BASE_URL: "/api/v1", WS_ENDPOINT: "ws://localhost:3113/ws", OLLAMA_BASE_URL: "http://localhost:11434",
    STORAGE_PREFIX: "yyc3_", IDB_NAME: "yyc3-db", IDB_VERSION: 2,
    DEFAULT_AI_BASE_URL: "https://api.z.ai", DEFAULT_AI_MODEL: "glm-4-flash",
    DEFAULT_AI_TEMPERATURE: 0.7, DEFAULT_AI_MAX_TOKENS: 4096, DEFAULT_AI_TIMEOUT: 60000,
    SESSION_TIMEOUT_MIN: 30, MAX_LOGIN_ATTEMPTS: 5, CORS_ORIGINS: "http://localhost:3113",
    ENABLE_MOCK_MODE: true, ENABLE_DEBUG: false, ENABLE_PWA: true, ENABLE_ELECTRON_IPC: false,
  };
  let current: Record<string, string | number | boolean> = { ...defaults };
  return {
    defaults,
    get current() {
      return current;
    },
    set(patch: Record<string, string | number | boolean>) {
      current = { ...current, ...patch };
      return { ...current };
    },
    reset() {
      current = { ...defaults };
      return { ...current };
    },
  };
});

vi.mock("@yyc3-deepstack/core/env-config", () => ({
  getEnvConfig: () => ({ ...envState.current }),
  setEnvConfig: (patch: Record<string, string | number | boolean>) => envState.set(patch),
  resetEnvConfig: () => envState.reset(),
  exportEnvConfig: () => JSON.stringify(envState.current),
  importEnvConfig: vi.fn(() => true),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

import { EnvConfigEditor } from "../components/EnvConfigEditor";
import { toast } from "sonner";
import { importEnvConfig } from "@yyc3-deepstack/core/env-config";

let anchorClickSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  envState.reset();
  localStorage.clear();
  vi.stubGlobal("URL", {
    ...URL,
    createObjectURL: vi.fn(() => "blob:mock"),
    revokeObjectURL: vi.fn(),
  });
  anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  anchorClickSpy.mockRestore();
  cleanup();
  vi.restoreAllMocks();
});

/* 定位 FieldRow 行 */
function rowOf(label: string): HTMLElement {
  return screen.getAllByText(label)[0].closest("div.flex.items-center.justify-between")!;
}

function clickEdit(label: string) {
  const row = rowOf(label);
  // 非编辑态按钮: [copy, edit]
  const btns = Array.from(row.querySelectorAll("button"));
  fireEvent.click(btns[btns.length - 1]);
}

describe("EnvConfigEditor — 头部与分组", () => {
  it("头部统计: 23 项配置 · 7 项不可逆", () => {
    render(<EnvConfigEditor />);
    expect(screen.getByText(/23 项配置 · 7 项不可逆/)).toBeInTheDocument();
    expect(screen.getByText("环境变量管理")).toBeInTheDocument();
    expect(screen.getByText(/终端命令: env list/)).toBeInTheDocument();
  });

  it("6 个分组默认全展开, 显示 N 项 徽章与 ▼", () => {
    render(<EnvConfigEditor />);
    for (const g of ["系统标识", "网络端点", "存储配置", "AI 默认配置", "安全配置", "功能开关"]) {
      expect(screen.getByText(g)).toBeInTheDocument();
    }
    expect(screen.getAllByText("5 项").length).toBe(2); // 系统标识 + AI 默认配置
    expect(screen.getAllByText("3 项").length).toBe(3); // 网络/存储/安全
    expect(screen.getAllByText("▼").length).toBe(6);
    // 字段可见
    expect(screen.getByText("系统名称")).toBeInTheDocument();
    expect(screen.getByText("Mock 模式")).toBeInTheDocument();
  });

  it("点击分组头 → 收起 (▶) 再展开", () => {
    render(<EnvConfigEditor />);
    fireEvent.click(screen.getByText("系统标识"));
    expect(screen.queryByText("系统名称")).toBeNull();
    expect(screen.getAllByText("▶").length).toBe(1);
    fireEvent.click(screen.getByText("系统标识"));
    expect(screen.getByText("系统名称")).toBeInTheDocument();
  });
});

describe("EnvConfigEditor — boolean 字段", () => {
  it("已启用状态显示; 点击 → setEnvConfig(false) + toast + 按钮变已关闭", () => {
    render(<EnvConfigEditor />);
    let row = rowOf("Mock 模式");
    expect(row.textContent).toContain("已启用");
    fireEvent.click(row.querySelector("button")!);
    expect(toast.success).toHaveBeenCalledWith("ENABLE_MOCK_MODE 已更新");
    expect(envState.current.ENABLE_MOCK_MODE).toBe(false);
    // 状态翻转重渲染
    row = rowOf("Mock 模式");
    expect(row.textContent).toContain("已关闭");
    // 再切回
    fireEvent.click(rowOf("Mock 模式").querySelector("button")!);
    expect(envState.current.ENABLE_MOCK_MODE).toBe(true);
  });

  it("默认关闭的开关显示 已关闭, 点击启用", () => {
    render(<EnvConfigEditor />);
    expect(rowOf("调试模式").textContent).toContain("已关闭");
    fireEvent.click(rowOf("调试模式").querySelector("button")!);
    expect(envState.current.ENABLE_DEBUG).toBe(true);
  });
});

describe("EnvConfigEditor — string 字段", () => {
  it("复制 → clipboard + toast", async () => {
    const writeText = vi.fn();
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, writable: true });
    render(<EnvConfigEditor />);
    const row = rowOf("系统名称");
    fireEvent.click(row.querySelector("button")!);
    expect(writeText).toHaveBeenCalledWith("YYC³ Matrix");
    expect(toast.success).toHaveBeenCalledWith("已复制: SYSTEM_NAME");
  });

  it("进入编辑 → Enter 保存 → setEnvConfig + toast + 退出编辑", () => {
    render(<EnvConfigEditor />);
    clickEdit("集群 ID");
    const input = screen.getByDisplayValue("cpim-001");
    expect(input).toBeInTheDocument();
    fireEvent.change(input, { target: { value: "cpim-999" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(envState.current.CLUSTER_ID).toBe("cpim-999");
    expect(toast.success).toHaveBeenCalledWith("CLUSTER_ID 已更新");
    expect(screen.getByText("cpim-999")).toBeInTheDocument();
  });

  it("Escape 与 X 按钮取消编辑 (值不变)", () => {
    render(<EnvConfigEditor />);
    clickEdit("集群 ID");
    let input = screen.getByDisplayValue("cpim-001");
    fireEvent.change(input, { target: { value: "draft" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(envState.current.CLUSTER_ID).toBe("cpim-001");
    // X 按钮
    clickEdit("集群 ID");
    input = screen.getByDisplayValue("cpim-001");
    fireEvent.change(input, { target: { value: "draft2" } });
    const xBtn = screen.getByDisplayValue("draft2").parentElement!.querySelectorAll("button")[1];
    fireEvent.click(xBtn);
    expect(envState.current.CLUSTER_ID).toBe("cpim-001");
    expect(screen.queryByDisplayValue("draft2")).toBeNull();
  });

  it("Check 按钮保存", () => {
    render(<EnvConfigEditor />);
    clickEdit("运行环境");
    const input = screen.getByDisplayValue("development");
    fireEvent.change(input, { target: { value: "production" } });
    const checkBtn = input.parentElement!.querySelectorAll("button")[0];
    fireEvent.click(checkBtn);
    expect(envState.current.NODE_ENV).toBe("production");
  });
});

describe("EnvConfigEditor — number 字段", () => {
  it("整数编辑", () => {
    render(<EnvConfigEditor />);
    clickEdit("IDB 版本号");
    const input = screen.getByDisplayValue("2");
    fireEvent.change(input, { target: { value: "3" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(envState.current.IDB_VERSION).toBe(3);
    expect(toast.success).toHaveBeenCalledWith("IDB_VERSION 已更新");
  });

  it("小数编辑 → parseFloat", () => {
    render(<EnvConfigEditor />);
    clickEdit("Temperature");
    const input = screen.getByDisplayValue("0.7");
    fireEvent.change(input, { target: { value: "1.5" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(envState.current.DEFAULT_AI_TEMPERATURE).toBe(1.5);
  });

  it("非法数值 → toast.error 且保持编辑态", () => {
    render(<EnvConfigEditor />);
    clickEdit("Temperature");
    const input = screen.getByDisplayValue("0.7");
    fireEvent.change(input, { target: { value: "abc" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(toast.error).toHaveBeenCalledWith("无效数值");
    expect(envState.current.DEFAULT_AI_TEMPERATURE).toBe(0.7);
    // 仍在编辑态
    expect(screen.getByDisplayValue("abc")).toBeInTheDocument();
  });
});

describe("EnvConfigEditor — 重置", () => {
  it("confirm=false → 不重置", () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    envState.set({ SYSTEM_NAME: "Changed" });
    render(<EnvConfigEditor />);
    fireEvent.click(screen.getByText("重置").closest("button")!);
    expect(confirmSpy).toHaveBeenCalled();
    expect(envState.current.SYSTEM_NAME).toBe("Changed");
  });

  it("confirm=true → resetEnvConfig + toast.info + UI 恢复", () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    envState.set({ SYSTEM_NAME: "Changed" });
    render(<EnvConfigEditor />);
    fireEvent.click(screen.getByText("重置").closest("button")!);
    expect(envState.current.SYSTEM_NAME).toBe("YYC³ Matrix");
    expect(toast.info).toHaveBeenCalledWith("环境变量已重置为默认值");
    expect(screen.getByText("YYC³ Matrix")).toBeInTheDocument();
  });
});

describe("EnvConfigEditor — 导出", () => {
  it("Blob 下载 + revoke + toast", () => {
    render(<EnvConfigEditor />);
    fireEvent.click(screen.getByText("导出").closest("button")!);
    expect(anchorClickSpy).toHaveBeenCalledTimes(1);
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:mock");
    expect(toast.success).toHaveBeenCalledWith("环境变量已导出");
  });
});

describe("EnvConfigEditor — 导入", () => {
  function pickFile(fileName: string | null) {
    fireEvent.click(screen.getByText("导入").closest("button")!);
    const input = document.querySelector<HTMLInputElement>('input[type="file"][accept=".json"]')!;
    expect(input).not.toBeNull();
    if (fileName === null) {
      Object.defineProperty(input, "files", { value: [], configurable: true });
    } else {
      const file = new File(["{}"], fileName, { type: "application/json" });
      Object.defineProperty(input, "files", { value: [file], configurable: true });
    }
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return input;
  }

  it("导入成功 → importEnvConfig + toast + 配置刷新", async () => {
    (importEnvConfig as ReturnType<typeof vi.fn>).mockReturnValue(true);
    render(<EnvConfigEditor />);
    pickFile("cfg.json");
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith("环境变量已导入");
    });
    expect(importEnvConfig).toHaveBeenCalledWith("{}");
    // input value 复位
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    expect(input.value).toBe("");
  });

  it("导入失败 (非法 JSON) → toast.error", async () => {
    (importEnvConfig as ReturnType<typeof vi.fn>).mockReturnValue(false);
    render(<EnvConfigEditor />);
    pickFile("bad.json");
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("导入失败: JSON 格式错误");
    });
  });

  it("无文件 → 不触发导入", () => {
    render(<EnvConfigEditor />);
    pickFile(null);
    expect(importEnvConfig).not.toHaveBeenCalled();
  });
});

describe("EnvConfigEditor — 不可逆标记", () => {
  it("不可逆字段渲染警示图标 (svg)", () => {
    const { container } = render(<EnvConfigEditor />);
    // 系统名称是不可逆字段 → 行内有 AlertTriangle svg
    const row = rowOf("系统名称");
    expect(row.querySelector("svg")).not.toBeNull();
    // 顶部横幅 + 7 个不可逆字段行都有警示图标 (>=7)
    const rows = container.querySelectorAll("svg.text-\\[\\#ff6633\\]");
    expect(rows.length).toBeGreaterThanOrEqual(7);
  });
});
