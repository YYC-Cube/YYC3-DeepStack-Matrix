// @vitest-environment jsdom
/**
 * wave2-ide-terminal-sl.test.tsx
 * ===============================
 * IDETerminal 第二波覆盖深测
 *
 * 覆盖:
 * - 默认欢迎行渲染 + 折叠态
 * - COMMAND_REGISTRY 全量命令 (help / yyc3 系列 / git 系列 / pnpm 系列 / utils)
 * - 特殊分支: echo / cat / git commit -m / yyc3 node / 未知命令 / clear
 * - Tab 补全 (唯一匹配 / 多匹配循环 / 无匹配)
 * - ArrowUp/ArrowDown 历史导航
 * - 多 tab: 新建 / 切换 / 关闭 (含最后 tab 保护)
 * - 点击面板聚焦输入框 / onToggleCollapse
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import React from "react";

vi.mock("../hooks/useI18n", () => ({
  useI18n: () => ({ t: (key: string) => key, locale: "zh-CN", setLocale: vi.fn() }),
}));

import { IDETerminal } from "../components/ide/IDETerminal";

function renderTerm(props: Partial<{ isCollapsed: boolean; onToggleCollapse: () => void }> = {}) {
  const onToggleCollapse = props.onToggleCollapse ?? vi.fn();
  const utils = render(
    <IDETerminal isCollapsed={props.isCollapsed ?? false} onToggleCollapse={onToggleCollapse} />,
  );
  const input = () => screen.getByPlaceholderText("ide.commandPlaceholder") as HTMLInputElement;
  const run = (cmd: string) => {
    fireEvent.change(input(), { target: { value: cmd } });
    fireEvent.keyDown(input(), { key: "Enter" });
  };
  return { onToggleCollapse, input, run, ...utils };
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe("IDETerminal — 渲染与折叠", () => {
  it("渲染欢迎行 (t 键) + 预置 yyc3 status 输出", () => {
    renderTerm();
    expect(screen.getByText("ide.terminalWelcome")).toBeInTheDocument();
    expect(screen.getByText("ide.terminalHelpHint")).toBeInTheDocument();
    expect(screen.getByText(/Cluster: YYC³ Matrix\s+\|\s+Nodes: 7\/8 Active\s+\|\s+GPU Avg: 73%/)).toBeInTheDocument();
    expect(screen.getByText("$ yyc3 status")).toBeInTheDocument();
    expect(screen.getByText("~")).toBeInTheDocument(); // cwd
  });

  it("isCollapsed=true → 内容区与输入行不渲染, ChevronUp 按钮", () => {
    const { input } = renderTerm({ isCollapsed: true });
    expect(screen.queryByPlaceholderText("ide.commandPlaceholder")).toBeNull();
    expect(screen.queryByText("ide.terminalWelcome")).toBeNull();
    expect(screen.getByTitle("ide.terminalToggle")).toBeInTheDocument();
  });

  it("点击折叠按钮 → onToggleCollapse 调用", () => {
    const { onToggleCollapse } = renderTerm();
    fireEvent.click(screen.getByTitle("ide.terminalToggle"));
    expect(onToggleCollapse).toHaveBeenCalledTimes(1);
  });

  it("点击终端内容区聚焦输入框", () => {
    const focusSpy = vi.spyOn(HTMLInputElement.prototype, "focus").mockImplementation(() => {});
    renderTerm();
    fireEvent.click(screen.getByText("ide.terminalWelcome"));
    expect(focusSpy).toHaveBeenCalled();
    focusSpy.mockRestore();
  });
});

describe("IDETerminal — 命令注册表", () => {
  it("help 输出完整命令表", () => {
    const { run } = renderTerm();
    run("help");
    expect(screen.getByText("━━━━ YYC³ Terminal Commands ━━━━")).toBeInTheDocument();
    expect(screen.getByText(/git commit -m \"msg\"\s+Commit staged/)).toBeInTheDocument();
    expect(screen.getByText(/neofetch\s+System info/)).toBeInTheDocument();
  });

  it("yyc3 status / yyc3 alerts / yyc3 patrol run", () => {
    renderTerm();
    const input = screen.getByPlaceholderText("ide.commandPlaceholder");
    fireEvent.change(input, { target: { value: "yyc3 status" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getAllByText(/Models: 6 deployed\s+\|\s+Tasks: 689 running\s+\|\s+Uptime: 99\.97%/).length).toBe(2); // 默认欢迎行 + 本次输出

    fireEvent.change(input, { target: { value: "yyc3 alerts" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText("Active Alerts (4):")).toBeInTheDocument();
    expect(screen.getByText(/\[CRITICAL\] AL-0032: GPU-A100-03 inference latency abnormal/)).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "yyc3 patrol run" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText("✓ Patrol complete.")).toBeInTheDocument();
    expect(screen.getByText("Starting patrol check...")).toBeInTheDocument();
  });

  it("git status / log / branch / diff / add . / push / pull", () => {
    renderTerm();
    const input = screen.getByPlaceholderText("ide.commandPlaceholder");
    fireEvent.change(input, { target: { value: "git status" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText("On branch develop")).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "git log" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText(/commit a3f8c2d \(HEAD -> develop\)/)).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "git branch" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText("* develop")).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "git diff" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText(/@@ -58,6 \+58,7 @@/)).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "git add ." } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText("✓ All changes staged.")).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "git push" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText(/b7e1a4f\.\.a3f8c2d\s+develop -> develop/)).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "git pull" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText("Already up to date.")).toBeInTheDocument();
  });

  it("pnpm install/dev/build/test/lint", () => {
    renderTerm();
    const input = screen.getByPlaceholderText("ide.commandPlaceholder");
    fireEvent.change(input, { target: { value: "pnpm install" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText("Done in 1.2s")).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "pnpm dev" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText(/➜\s+Local:\s+http:\/\/localhost:3113\//)).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "pnpm build" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText("✓ built in 3.42s")).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "pnpm test" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText(/Tests\s+18 passed \(18\)/)).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "pnpm lint" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText("✖ 1 problem (0 errors, 1 warning)")).toBeInTheDocument();
  });

  it("ls / pwd / date / whoami / neofetch", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-15T10:20:30"));
    renderTerm();
    const input = screen.getByPlaceholderText("ide.commandPlaceholder");
    fireEvent.change(input, { target: { value: "ls" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText(/src\/\s+package\.json\s+tsconfig\.json/)).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "pwd" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText("/home/yyc3/cloudpivot-intelli-matrix")).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "date" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(
      screen.getByText(new Date("2026-06-15T10:20:30").toLocaleString("zh-CN", { hour12: false })),
    ).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "whoami" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText("yyc3-dev")).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "neofetch" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText(/OS:\s+macOS 15\.3 Sequoia/)).toBeInTheDocument();
    expect(screen.getByText(/GPU:\s+Apple M4 Max 40-core/)).toBeInTheDocument();
  });

  it("echo → 原样输出参数", () => {
    renderTerm();
    const input = screen.getByPlaceholderText("ide.commandPlaceholder");
    fireEvent.change(input, { target: { value: "echo hello world 123" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText("hello world 123")).toBeInTheDocument();
  });

  it("cat → 模拟文件内容两行输出", () => {
    renderTerm();
    const input = screen.getByPlaceholderText("ide.commandPlaceholder");
    fireEvent.change(input, { target: { value: "cat src/app.ts" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText("// Content of src/app.ts")).toBeInTheDocument();
    expect(screen.getByText("// ... (file content would appear here)")).toBeInTheDocument();
  });

  it("git commit -m 双引号 / 单引号 / 无引号默认 update", () => {
    renderTerm();
    const input = screen.getByPlaceholderText("ide.commandPlaceholder");
    fireEvent.change(input, { target: { value: 'git commit -m "fix the bug"' } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText("[develop a3f8c2d] fix the bug")).toBeInTheDocument();
    expect(screen.getByText(/3 files changed, 45 insertions\(\+\), 12 deletions\(-\)/)).toBeInTheDocument();
    expect(screen.getByText("✓ Committed successfully.")).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "git commit -m 'single quoted'" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText("[develop a3f8c2d] single quoted")).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "git commit -m without quotes" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText("[develop a3f8c2d] update")).toBeInTheDocument();
  });

  it("yyc3 node <id> → 节点详情", () => {
    renderTerm();
    const input = screen.getByPlaceholderText("ide.commandPlaceholder");
    fireEvent.change(input, { target: { value: "yyc3 node GPU-A100-01" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText(/GPU-A100-01\s+Status: ACTIVE\s+GPU: 87%\s+Mem: 72%\s+Temp: 68°C/)).toBeInTheDocument();
    expect(screen.getByText(/Model: LLaMA-70B\s+Tasks: 128\s+Uptime: 99\.98%/)).toBeInTheDocument();
  });

  it("未知命令 → Command not found + 提示", () => {
    renderTerm();
    const input = screen.getByPlaceholderText("ide.commandPlaceholder");
    fireEvent.change(input, { target: { value: "rm -rf /" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText("Command not found: rm -rf /")).toBeInTheDocument();
    expect(screen.getByText("Type 'help' for available commands.")).toBeInTheDocument();
  });

  it("空输入回车 → 不追加任何行", () => {
    renderTerm();
    const input = screen.getByPlaceholderText("ide.commandPlaceholder");
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.keyDown(input, { key: "Enter" });
    // 默认 "$ yyc3 status" 行 + 输入行 "$" 提示符, 空回车不追加
    expect(screen.getAllByText(/^\$/).length).toBe(2);
    expect(screen.getByText("$ yyc3 status")).toBeInTheDocument();
  });

  it("clear → 清空当前 tab 行但保留历史", () => {
    renderTerm();
    const input = screen.getByPlaceholderText("ide.commandPlaceholder");
    fireEvent.change(input, { target: { value: "whoami" } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.change(input, { target: { value: "clear" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.queryByText("$ whoami")).toBeNull();
    expect(screen.queryByText("ide.terminalWelcome")).toBeNull();
    // 历史里可以上翻到 clear / whoami
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect((input as HTMLInputElement).value).toBe("clear");
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect((input as HTMLInputElement).value).toBe("whoami");
  });
});

describe("IDETerminal — Tab 补全与历史导航", () => {
  it("唯一匹配 → 直接补全", () => {
    renderTerm();
    const input = screen.getByPlaceholderText("ide.commandPlaceholder");
    fireEvent.change(input, { target: { value: "who" } });
    fireEvent.keyDown(input, { key: "Tab" });
    expect((input as HTMLInputElement).value).toBe("whoami");
  });

  // 回归 (原 defect): Tab 补全曾直接用当前输入过滤, 第一次补全后 input 变成
  // "git status", 候选坍缩为 1 → 循环切换只走一次。修复后记录补全前原始前缀,
  // 连续 Tab 在全部候选间循环 (status → log → branch → ...)。
  it("多匹配 → 循环切换 (基于补全前前缀, 连续 Tab 依次轮换)", () => {
    renderTerm();
    const input = screen.getByPlaceholderText("ide.commandPlaceholder");
    fireEvent.change(input, { target: { value: "git " } });
    fireEvent.keyDown(input, { key: "Tab" });
    const first = (input as HTMLInputElement).value;
    expect(first).toBe("git status"); // 以 "git " 开头列表中的第一个
    fireEvent.keyDown(input, { key: "Tab" });
    expect((input as HTMLInputElement).value).toBe("git log");
    fireEvent.keyDown(input, { key: "Tab" });
    expect((input as HTMLInputElement).value).toBe("git branch");
  });

  it("无匹配 → 输入不变", () => {
    renderTerm();
    const input = screen.getByPlaceholderText("ide.commandPlaceholder");
    fireEvent.change(input, { target: { value: "zzz" } });
    fireEvent.keyDown(input, { key: "Tab" });
    expect((input as HTMLInputElement).value).toBe("zzz");
  });

  it("普通字符键重置补全循环索引", () => {
    renderTerm();
    const input = screen.getByPlaceholderText("ide.commandPlaceholder");
    fireEvent.change(input, { target: { value: "git " } });
    fireEvent.keyDown(input, { key: "Tab" });
    fireEvent.keyDown(input, { key: "Tab" }); // git log
    fireEvent.keyDown(input, { key: "a", bubbles: true }); // 任意其他键 → setTabIndex(-1)
    fireEvent.change(input, { target: { value: "git " } });
    fireEvent.keyDown(input, { key: "Tab" });
    expect((input as HTMLInputElement).value).toBe("git status"); // 重新从第一个开始
  });

  it("ArrowUp/ArrowDown 在历史中导航, 到底清空", () => {
    renderTerm();
    const input = screen.getByPlaceholderText("ide.commandPlaceholder");
    fireEvent.change(input, { target: { value: "pwd" } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.change(input, { target: { value: "ls" } });
    fireEvent.keyDown(input, { key: "Enter" });
    // history = [pwd, ls]
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect((input as HTMLInputElement).value).toBe("ls");
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect((input as HTMLInputElement).value).toBe("pwd");
    // 顶部钳制
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect((input as HTMLInputElement).value).toBe("pwd");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect((input as HTMLInputElement).value).toBe("ls");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect((input as HTMLInputElement).value).toBe(""); // 到底清空
  });

  it("无历史时 ArrowUp 不变", () => {
    renderTerm();
    const input = screen.getByPlaceholderText("ide.commandPlaceholder");
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect((input as HTMLInputElement).value).toBe("");
  });
});

describe("IDETerminal — 多 Tab 管理", () => {
  it("新建 tab → 激活并显示 New terminal session", () => {
    renderTerm();
    fireEvent.click(screen.getByTitle("ide.newTerminal"));
    expect(screen.getByText("New terminal session")).toBeInTheDocument();
    // 两个 tab 按钮
    expect(screen.getAllByText("bash").length).toBe(2);
  });

  it("切换 tab → 内容独立; 新 tab 执行命令不影响旧 tab", () => {
    renderTerm();
    const input = screen.getByPlaceholderText("ide.commandPlaceholder");
    fireEvent.change(input, { target: { value: "whoami" } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.click(screen.getByTitle("ide.newTerminal"));
    expect(screen.queryByText("yyc3-dev")).toBeNull(); // 新 tab 无旧输出
    // 切回第一个 tab
    fireEvent.click(screen.getAllByText("bash")[0]);
    expect(screen.getByText("yyc3-dev")).toBeInTheDocument();
    expect(screen.getByText("$ whoami")).toBeInTheDocument();
  });

  it("关闭非激活 tab; 关闭激活 tab → 激活最后一个剩余 tab", () => {
    renderTerm();
    fireEvent.click(screen.getByTitle("ide.newTerminal")); // term-2 激活
    fireEvent.click(screen.getByTitle("ide.newTerminal")); // term-3 激活
    expect(screen.getAllByText("bash").length).toBe(3);
    const closeOf = (idx: number) =>
      screen.getAllByText("bash")[idx].parentElement!.querySelectorAll("span")[1];
    // 关闭 term-1 (非激活) → 剩 term-2/term-3
    fireEvent.click(closeOf(0));
    expect(screen.getAllByText("bash").length).toBe(2);
    // 关闭激活 tab (term-3, 列表最后一个) → 激活剩余的最后一个 (term-2)
    fireEvent.click(closeOf(1));
    expect(screen.getAllByText("bash").length).toBe(1);
  });

  it("单 tab 时 X 关闭按钮不渲染 (tabs.length>1 条件)", () => {
    renderTerm();
    expect(screen.getAllByText("bash").length).toBe(1);
    // 没有可关闭的 X
    const closeSpans = document.querySelectorAll("span.hover\\:text-\\[\\#ff3366\\]");
    expect(closeSpans.length).toBe(0);
  });
});
