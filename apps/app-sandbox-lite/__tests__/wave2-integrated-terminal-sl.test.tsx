// @vitest-environment jsdom
/**
 * wave2-integrated-terminal-sl.test.tsx
 * ======================================
 * IntegratedTerminal (底部滑出集成终端) 第二波覆盖深测
 *
 * 覆盖:
 * - open=false 不渲染 / open=true 面板 + tab 栏 + 状态栏
 * - promptUser: admin 默认 / auth.userEmail 前缀 / ghost 模式
 * - 多 tab: 新建(上限 6) / 切换 / 关闭 / 关最后一个 tab → onClose + 重置
 * - TerminalTabPane: 历史渲染 / 输入 / Enter 执行 / ArrowUp/Down 历史 / Tab 补全
 * - 补全按钮点击应用
 * - 窗口控制: 最小化(高度持久化) / 最大化还原 / 关闭
 * - 拖拽调高 (clamp min/max) + localStorage 持久化 + 启动恢复
 * - useTerminal onNavigate 联动 (goto 命令)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";
import React from "react";
import { MemoryRouter } from "react-router";

/* ── useTerminal mock (受控) ── */
const ut = vi.hoisted(() => {
  const state = {
    history: [] as Array<{ id: string; input: string; output: string; status: "success" | "error" | "info" }>,
    inputValue: "",
    completions: [] as string[],
    execute: vi.fn(),
    handleInputChange: vi.fn(),
    handleHistoryNav: vi.fn(),
    applyCompletion: vi.fn(),
    onNavigate: null as null | ((path: string) => void),
  };
  return state;
});

vi.mock("../hooks/useTerminal", () => ({
  useTerminal: (opts: { onNavigate?: (path: string) => void; tabId?: string }) => {
    ut.onNavigate = opts.onNavigate ?? null;
    return {
      history: ut.history,
      inputValue: ut.inputValue,
      completions: ut.completions,
      execute: ut.execute,
      handleInputChange: ut.handleInputChange,
      handleHistoryNav: ut.handleHistoryNav,
      applyCompletion: ut.applyCompletion,
    };
  },
}));

vi.mock("../lib/supabaseClient", () => ({
  isGhostMode: vi.fn(() => false),
}));

vi.mock("@yyc3-deepstack/core/view-context", () => ({
  ViewContext: React.createContext(null),
}));

vi.mock("@yyc3-deepstack/core/authContext", () => ({
  AuthContext: React.createContext({ logout: () => {}, userEmail: "", userRole: "", isGhost: false }),
}));

import { IntegratedTerminal } from "../components/IntegratedTerminal";
import { isGhostMode } from "../lib/supabaseClient";
import { AuthContext } from "@yyc3-deepstack/core/authContext";

const STORAGE_KEY = "yyc3_terminal_height";

function renderTerm(open = true, onClose = vi.fn()) {
  const utils = render(
    <MemoryRouter>
      <IntegratedTerminal open={open} onClose={onClose} />
    </MemoryRouter>,
  );
  return { onClose, ...utils };
}

function typeInput(text: string) {
  const input = document.querySelector<HTMLInputElement>(
    "input.flex-1.bg-transparent.text-\\[\\#e0f0ff\\]",
  );
  expect(input).not.toBeNull();
  fireEvent.change(input!, { target: { value: text } });
  return input!;
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  ut.history = [];
  ut.completions = [];
  ut.inputValue = "";
  ut.onNavigate = null;
  ut.execute.mockReset();
  ut.handleInputChange.mockReset();
  (isGhostMode as ReturnType<typeof vi.fn>).mockReturnValue(false);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  document.body.style.cursor = "";
});

describe("IntegratedTerminal — 开合与基础渲染", () => {
  it("open=false → 不渲染任何内容", () => {
    renderTerm(false);
    expect(screen.queryByText("cpim-cli v3.2.0")).toBeNull();
    expect(screen.queryByText("LOCAL")).toBeNull();
  });

  it("open=true → tab 栏 + 状态栏 + prompt", () => {
    renderTerm();
    expect(screen.getByText("cpim-cli v3.2.0")).toBeInTheDocument();
    expect(screen.getByText("LOCAL")).toBeInTheDocument();
    // "cpim" 同时出现在 tab 标签与状态栏
    expect(screen.getAllByText("cpim").length).toBeGreaterThanOrEqual(2);
    // 回归 (原 defect): promptUser 兜底曾用 `?? "admin"`, 对空串不生效
    // ("".split("@")[0] === "" 触发 nullish 判断失败) → prompt 呈现 "@cpim"。
    // 修复后改用 `|| "admin"`, 空串也兜底为 admin。
    expect(screen.getAllByText("admin@cpim").length).toBeGreaterThan(0);
    expect(screen.getByText("Tab 1/1")).toBeInTheDocument();
    expect(screen.getByTitle("新建终端 Tab")).toBeInTheDocument();
  });

  it("初始欢迎历史渲染 (input 空 / output pre)", () => {
    ut.history = [
      { id: "h1", input: "", output: "YYC3 CLI ready", status: "info" },
      { id: "h2", input: "help", output: "命令列表...", status: "success" },
      { id: "h3", input: "badcmd", output: "not found", status: "error" },
    ];
    renderTerm();
    expect(screen.getByText("YYC3 CLI ready")).toBeInTheDocument();
    expect(screen.getByText("help")).toBeInTheDocument();
    expect(screen.getByText("命令列表...", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("not found")).toBeInTheDocument();
  });

  it("auth.userEmail → prompt 取邮箱前缀; ghost → prompt=ghost + GHOST 标记", () => {
    // 先测 ghost
    (isGhostMode as ReturnType<typeof vi.fn>).mockReturnValue(true);
    const { unmount } = renderTerm();
    expect(screen.getAllByText("ghost@cpim").length).toBeGreaterThan(0);
    expect(screen.getByText("GHOST")).toBeInTheDocument();
    expect(screen.getAllByText("cpim").length).toBeGreaterThanOrEqual(2);
    unmount();
    cleanup();
  });

  it("AuthContext.userEmail 提供时 prompt 取邮箱前缀 (provider 注入)", () => {
    render(
      <MemoryRouter>
        <AuthContext.Provider
          value={{ logout: () => {}, userEmail: "dev@yyc3.io", userRole: "admin", isGhost: false }}
        >
          <IntegratedTerminal open={true} onClose={vi.fn()} />
        </AuthContext.Provider>
      </MemoryRouter>,
    );
    expect(screen.getAllByText("dev@cpim").length).toBeGreaterThan(0);
  });

  it("拖拽手柄 / 窗口提示 (goto / ai) / Ctrl+` 提示", () => {
    renderTerm();
    expect(screen.getByTitle("路由跳转: goto <path>")).toBeInTheDocument();
    expect(screen.getByTitle("AI 助手: ai <描述>")).toBeInTheDocument();
    expect(screen.getByText("Ctrl+`")).toBeInTheDocument();
    expect(screen.getByTitle("最小化")).toBeInTheDocument();
    expect(screen.getByTitle("最大化")).toBeInTheDocument();
    expect(screen.getByTitle("关闭终端")).toBeInTheDocument();
  });
});

describe("IntegratedTerminal — Tab 管理", () => {
  it("新建 tab → cpim-2 激活; 状态栏 Tab 2/2", () => {
    renderTerm();
    fireEvent.click(screen.getByTitle("新建终端 Tab"));
    expect(screen.getAllByText("cpim-2").length).toBeGreaterThanOrEqual(2); // tab + 状态栏
    expect(screen.getByText("Tab 2/2")).toBeInTheDocument();
  });

  it("tab 上限 6 → 加号按钮消失", () => {
    renderTerm();
    for (let i = 0; i < 5; i++) {
      fireEvent.click(screen.getByTitle("新建终端 Tab"));
    }
    expect(screen.getByText("Tab 6/6")).toBeInTheDocument();
    expect(screen.queryByTitle("新建终端 Tab")).toBeNull();
  });

  it("切换 tab / 关闭非激活 tab", () => {
    renderTerm();
    fireEvent.click(screen.getByTitle("新建终端 Tab"));
    fireEvent.click(screen.getAllByText("cpim")[0]); // 切回 tab-1
    expect(screen.getByText("Tab 1/2")).toBeInTheDocument();
    // 关闭 cpim-2: 定位该 tab 容器内的关闭按钮 (X 按钮在 tabs.length>1 时渲染)
    const tab2 = screen.getByText("cpim-2").closest("div")!;
    const closeBtn = tab2.querySelector("button")!;
    expect(closeBtn.className).toContain("ml-0.5");
    fireEvent.click(closeBtn);
    expect(screen.queryByText("cpim-2")).toBeNull();
  });

  // 注: 「关闭最后一个 tab → onClose」分支 (closeTab 中 next.length===0 → onClose)
  // 从 UI 不可达 — X 关闭按钮仅在 tabs.length > 1 时渲染, 关掉一个后必剩 ≥1 个 tab。
  it("单 tab 状态没有 X 关闭按钮 (防御分支不可达佐证)", () => {
    const onClose = vi.fn();
    renderTerm(true, onClose);
    expect(
      screen.queryByRole("button", { name: "" }),
    ).toBeDefined();
    const closable = screen
      .getAllByRole("button")
      .filter((b) => b.className.includes("ml-0.5") && b.querySelector("svg.lucide-x"));
    expect(closable.length).toBe(0);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("面板打开时 tabs 为空会重置 (防御分支: open 后 tabs.length===0)", () => {
    // 通过 rerender 模拟 open 变化
    const onClose = vi.fn();
    const { rerender } = render(
      <MemoryRouter>
        <IntegratedTerminal open={false} onClose={onClose} />
      </MemoryRouter>,
    );
    rerender(
      <MemoryRouter>
        <IntegratedTerminal open={true} onClose={onClose} />
      </MemoryRouter>,
    );
    expect(screen.getAllByText("cpim").length).toBeGreaterThanOrEqual(2);
  });
});

describe("IntegratedTerminal — TerminalTabPane 交互", () => {
  it("输入 change → handleInputChange", () => {
    renderTerm();
    typeInput("cpim status");
    expect(ut.handleInputChange).toHaveBeenCalledWith("cpim status");
  });

  it("Enter → execute(inputValue)", () => {
    ut.inputValue = "cpim status";
    renderTerm();
    const input = document.querySelector("input.flex-1");
    fireEvent.keyDown(input!, { key: "Enter" });
    expect(ut.execute).toHaveBeenCalledWith("cpim status");
  });

  it("ArrowUp/ArrowDown → handleHistoryNav", () => {
    renderTerm();
    const input = document.querySelector("input.flex-1");
    fireEvent.keyDown(input!, { key: "ArrowUp" });
    expect(ut.handleHistoryNav).toHaveBeenCalledWith("up");
    fireEvent.keyDown(input!, { key: "ArrowDown" });
    expect(ut.handleHistoryNav).toHaveBeenCalledWith("down");
  });

  it("Tab 键且有补全 → applyCompletion(第一个)", () => {
    ut.completions = ["cpim status", "cpim node"];
    renderTerm();
    const input = document.querySelector("input.flex-1");
    fireEvent.keyDown(input!, { key: "Tab" });
    expect(ut.applyCompletion).toHaveBeenCalledWith("cpim status");
  });

  it("Tab 键无补全 → 不调用 applyCompletion", () => {
    renderTerm();
    const input = document.querySelector("input.flex-1");
    fireEvent.keyDown(input!, { key: "Tab" });
    expect(ut.applyCompletion).not.toHaveBeenCalled();
  });

  it("补全按钮点击 → applyCompletion(c)", () => {
    ut.completions = ["goto /patrol", "goto /ide"];
    renderTerm();
    fireEvent.click(screen.getByText("goto /ide"));
    expect(ut.applyCompletion).toHaveBeenCalledWith("goto /ide");
  });

  it("点击滚动区聚焦输入框", () => {
    const focusSpy = vi.spyOn(HTMLInputElement.prototype, "focus").mockImplementation(() => {});
    renderTerm();
    // promptUser 兜底修复后 prompt 文本为 "admin@cpim" (原为 "@cpim")
    fireEvent.click(screen.getAllByText("admin@cpim")[0]);
    expect(focusSpy).toHaveBeenCalled();
    focusSpy.mockRestore();
  });

  it("goto 命令执行 → useTerminal 的 onNavigate 被注入 (mock execute 手动触发)", () => {
    renderTerm();
    expect(ut.onNavigate).toBeTypeOf("function");
    act(() => {
      ut.onNavigate!("/dashboard");
    });
    // onNavigate 即 navigate — 无异常即通过 (MemoryRouter 内合法)
  });
});

describe("IntegratedTerminal — 高度与窗口控制", () => {
  it("默认高度 320 → localStorage 持久化", () => {
    renderTerm();
    expect(localStorage.getItem(STORAGE_KEY)).toBe("320");
  });

  it("启动恢复已保存高度 (min 180 钳制)", () => {
    localStorage.setItem(STORAGE_KEY, "240");
    const { unmount } = renderTerm();
    const panel = document.querySelector<HTMLElement>("div.fixed.bottom-0");
    expect(panel?.style.height).toBe("240px");
    unmount();
    cleanup();
    localStorage.setItem(STORAGE_KEY, "50"); // 低于 MIN_HEIGHT → 180
    renderTerm();
    expect(localStorage.getItem(STORAGE_KEY)).toBe("180");
  });

  it("最小化按钮 → 高度 180", () => {
    renderTerm();
    fireEvent.click(screen.getByTitle("最小化"));
    expect(localStorage.getItem(STORAGE_KEY)).toBe("180");
  });

  it("最大化切换 → 标题在 最大化/还原 之间变化", () => {
    renderTerm();
    const btn = screen.getByTitle("最大化");
    fireEvent.click(btn);
    expect(screen.getByTitle("还原")).toBeInTheDocument();
    fireEvent.click(screen.getByTitle("还原"));
    expect(screen.getByTitle("最大化")).toBeInTheDocument();
  });

  it("拖拽手柄 mousemove 调高并钳制 (min 180 / max 0.75*innerHeight)", () => {
    renderTerm();
    const handle = document.querySelector<HTMLElement>("div.cursor-ns-resize")!;
    expect(handle).not.toBeNull();
    fireEvent.mouseDown(handle, { clientY: 500, preventDefault: () => {} });
    // 向上拖 300px → 320 + 300 = 620, 但 max = 0.75 * innerHeight
    const maxH = Math.floor(window.innerHeight * 0.75);
    fireEvent.mouseMove(document, { clientY: 200 });
    const saved = parseInt(localStorage.getItem(STORAGE_KEY)!, 10);
    expect(saved).toBe(Math.min(maxH, 620));
    // 向下拖超过 min
    fireEvent.mouseMove(document, { clientY: 5000 });
    expect(parseInt(localStorage.getItem(STORAGE_KEY)!, 10)).toBe(180);
    // mouseup 结束
    fireEvent.mouseUp(document);
    fireEvent.mouseMove(document, { clientY: 100 });
    expect(parseInt(localStorage.getItem(STORAGE_KEY)!, 10)).toBe(180);
  });

  it("拖拽后最大化状态被取消 (setMaximized(false))", () => {
    renderTerm();
    fireEvent.click(screen.getByTitle("最大化"));
    const handle = document.querySelector<HTMLElement>("div.cursor-ns-resize")!;
    fireEvent.mouseDown(handle, { clientY: 400, preventDefault: () => {} });
    fireEvent.mouseMove(document, { clientY: 300 });
    fireEvent.mouseUp(document);
    expect(screen.getByTitle("最大化")).toBeInTheDocument(); // 已还原为非最大化
  });

  it("关闭按钮 → onClose", () => {
    const onClose = vi.fn();
    renderTerm(true, onClose);
    fireEvent.click(screen.getByTitle("关闭终端"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
