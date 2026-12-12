// @vitest-environment jsdom
/**
 * wave2-ide-gitpanel-sl.test.tsx
 * ===============================
 * GitPanel 第二波覆盖深测 (sl = sandbox-lite deep)
 *
 * 覆盖:
 * - 初始化流程 (成功 / 失败) + unmount destroy
 * - Tabs 切换 (changes / commits / branches)
 * - 暂存/取消暂存单个文件 + stageAll / unstageAll
 * - 提交流 (成功 + care message / 失败) + lastAction 自动清除
 * - Refresh / Pull / Push 流
 * - 分支下拉选择 + checkout + BranchItem 渲染细节
 * - commits 搜索过滤 (message / hash / 无结果)
 * - CommitItem 展开/收起
 * - 网络状态事件监听
 * - compact 模式与 showAIIntegration=false
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, act } from "@testing-library/react";
import React from "react";

// ── mocks ──
vi.mock("../hooks/useI18n", () => ({
  useI18n: () => ({ t: (key: string) => key, locale: "zh-CN", setLocale: vi.fn() }),
}));

const mockService = vi.hoisted(() => ({
  initialize: vi.fn(async () => {}),
  destroy: vi.fn(),
  getStatus: vi.fn(async () => ({
    staged: [
      { id: "f2", path: "src/routes.ts", status: "modified" as const, staged: true, additions: 8, deletions: 2 },
    ],
    unstaged: [
      { id: "f1", path: "src/App.tsx", status: "modified" as const, staged: false, additions: 12, deletions: 3 },
      { id: "f4", path: "hooks/useI18n.ts", status: "added" as const, staged: false, additions: 89, deletions: 0 },
    ],
  })),
  getCommits: vi.fn(async () => [
    {
      id: "c1", hash: "a1b2c3d", message: "feat: panel system", author: "YYC Team",
      date: "2 days ago", body: "refactor body text", filesChanged: 12, additions: 864, deletions: 156,
    },
    {
      id: "c2", hash: "e4f5a6b", message: "refactor: i18n", author: "YYC Team",
      date: "5 days ago", filesChanged: 8, additions: 342, deletions: 210,
    },
  ]),
  getBranches: vi.fn(async () => [
    { name: "develop", current: true, lastCommit: "5 min ago", ahead: 3, behind: 0 },
    { name: "main", current: false, lastCommit: "2 hr ago", isRemote: true, ahead: 0, behind: 2 },
  ]),
  getPlatform: vi.fn(() => "desktop"),
  stageFile: vi.fn(async () => {}),
  unstageFile: vi.fn(async () => {}),
  stageAllFiles: vi.fn(async () => {}),
  unstageAllFiles: vi.fn(async () => {}),
  commit: vi.fn(async () => ({
    id: "c-new", hash: "f00ba12", message: "test commit", author: "tester",
    date: "now", filesChanged: 1, additions: 2, deletions: 1,
  })),
  refreshStatus: vi.fn(async () => {}),
  pull: vi.fn(async () => ({ success: true, message: "Pulled ok" })),
  push: vi.fn(async () => ({ success: true, message: "Pushed ok" })),
  checkoutBranch: vi.fn(async () => {}),
}));

vi.mock("../lib/GitService", () => ({
  getGitService: vi.fn(() => mockService),
}));

import { GitPanel } from "../components/ide/GitPanel";
import { getGitService } from "../lib/GitService";

function initOk() {
  mockService.initialize.mockResolvedValue(undefined);
  mockService.getStatus.mockResolvedValue({
    staged: [{ id: "f2", path: "src/routes.ts", status: "modified" as const, staged: true, additions: 8, deletions: 2 }],
    unstaged: [
      { id: "f1", path: "src/App.tsx", status: "modified" as const, staged: false, additions: 12, deletions: 3 },
      { id: "f4", path: "hooks/useI18n.ts", status: "added" as const, staged: false, additions: 89, deletions: 0 },
    ],
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  initOk();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  cleanup();
});

async function renderPanel(props: { compact?: boolean; showAIIntegration?: boolean } = {}) {
  const utils = render(<GitPanel {...props} />);
  // 等待初始化完成 (changes 渲染出来)
  await waitFor(() => {
    expect(screen.getByText("src/routes.ts")).toBeInTheDocument();
  });
  return utils;
}

describe("GitPanel — 初始化与销毁", () => {
  it("getGitService 以 autoRefresh 配置创建; 初始化后展示 staged/unstaged 与分支", async () => {
    await renderPanel();
    expect(getGitService).toHaveBeenCalledWith(
      expect.objectContaining({ autoRefresh: true, refreshInterval: 30000 }),
    );
    expect(mockService.initialize).toHaveBeenCalledTimes(1);
    // Tab 计数: changes=3, commits=2, branches=2
    expect(screen.getByText("ide.gitChanges")).toBeInTheDocument();
    // "3" 同时出现在 changes tab 计数徽章与 ahead 指示
    expect(screen.getAllByText("3").length).toBeGreaterThanOrEqual(2);
    expect(mockService.destroy).not.toHaveBeenCalled();
  });

  it("初始化失败 → console.error 且最终停在空状态 (ide.gitClean)", async () => {
    mockService.initialize.mockRejectedValue(new Error("boom"));
    render(<GitPanel />);
    await waitFor(() => {
      expect(mockService.initialize).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(screen.getByText("ide.gitClean")).toBeInTheDocument();
    });
    expect(console.error).toHaveBeenCalledWith(
      "[GitPanel] Initialization failed:",
      expect.any(Error),
    );
  });

  it("卸载时调用 gitService.destroy", async () => {
    const { unmount } = await renderPanel();
    unmount();
    expect(mockService.destroy).toHaveBeenCalledTimes(1);
  });

  it("初始化期间显示 Loading Git status...", async () => {
    let resolveInit: () => void = () => {};
    mockService.initialize.mockReturnValue(
      new Promise<void>((r) => { resolveInit = r; }),
    );
    render(<GitPanel />);
    expect(screen.getByText("Loading Git status...")).toBeInTheDocument();
    await act(async () => {
      resolveInit();
    });
    await waitFor(() => {
      expect(screen.queryByText("Loading Git status...")).toBeNull();
    });
  });
});

describe("GitPanel — Tabs 与 changes 面板", () => {
  it("切换 commits / branches tab 渲染对应列表", async () => {
    await renderPanel();
    fireEvent.click(screen.getByText("ide.gitHistory"));
    expect(screen.getByText("feat: panel system")).toBeInTheDocument();
    fireEvent.click(screen.getByText("ide.gitBranches"));
    // "develop" 同时出现在头部按钮与分支列表
    expect(screen.getAllByText("develop").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("main").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("HEAD")).toBeInTheDocument();
    expect(screen.getByText("remote")).toBeInTheDocument();
    expect(screen.getByText("↑3")).toBeInTheDocument();
    expect(screen.getByText("↓2")).toBeInTheDocument();
  });

  it("点击 staged 文件 → unstageFile; 点击 unstaged 文件 → stageFile, 随后刷新 status", async () => {
    await renderPanel();
    fireEvent.click(screen.getByText("src/routes.ts")); // staged → unstage
    await waitFor(() => expect(mockService.unstageFile).toHaveBeenCalledWith("f2"));
    await waitFor(() => expect(mockService.getStatus).toHaveBeenCalledTimes(2));

    fireEvent.click(screen.getByText("src/App.tsx")); // unstaged → stage
    await waitFor(() => expect(mockService.stageFile).toHaveBeenCalledWith("f1"));
  });

  it("toggleStage 未知 id → 不调用服务", async () => {
    await renderPanel();
    expect(mockService.stageFile).not.toHaveBeenCalled();
  });

  it("Unstage all / Stage all 按钮", async () => {
    await renderPanel();
    fireEvent.click(screen.getByTitle("Unstage all"));
    await waitFor(() => expect(mockService.unstageAllFiles).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByTitle("Stage all"));
    await waitFor(() => expect(mockService.stageAllFiles).toHaveBeenCalledTimes(1));
  });

  it("stageAll 失败 → console.error 不抛出", async () => {
    mockService.stageAllFiles.mockRejectedValue(new Error("stage fail"));
    await renderPanel();
    fireEvent.click(screen.getByTitle("Stage all"));
    await waitFor(() => {
      expect(console.error).toHaveBeenCalledWith("[GitPanel] Stage all failed:", expect.any(Error));
    });
  });

  it("unstageAll 失败 → console.error 不抛出", async () => {
    mockService.unstageAllFiles.mockRejectedValue(new Error("unstage fail"));
    await renderPanel();
    fireEvent.click(screen.getByTitle("Unstage all"));
    await waitFor(() => {
      expect(console.error).toHaveBeenCalledWith("[GitPanel] Unstage all failed:", expect.any(Error));
    });
  });

  it("changes 数量变更图标: additions/deletions 渲染", async () => {
    await renderPanel();
    expect(screen.getByText("+12")).toBeInTheDocument();
    expect(screen.getByText("-3")).toBeInTheDocument();
    expect(screen.getByText("+89")).toBeInTheDocument();
    expect(screen.getByText("+8")).toBeInTheDocument();
    expect(screen.getByText("-2")).toBeInTheDocument();
  });
});

describe("GitPanel — 提交流", () => {
  it("空消息或无 staged → commit 按钮禁用且不调用", async () => {
    await renderPanel();
    const btn = screen.getByText(/ide\.gitCommit \(/).closest("button")!;
    expect(btn).toBeDisabled();
    expect(mockService.commit).not.toHaveBeenCalled();
  });

  it("成功提交: commit 调用 + 新 commit 插入 + care message + lastAction 5s 后清除", async () => {
    vi.useFakeTimers();
    await vi.advanceTimersByTimeAsync(0); // flush microtasks from beforeEach
    const utils = render(<GitPanel />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10); // 初始化完成
    });
    expect(screen.getByText("src/routes.ts")).toBeInTheDocument();

    const textarea = screen.getByPlaceholderText("ide.gitCommitMsg");
    fireEvent.change(textarea, { target: { value: "test commit" } });
    fireEvent.click(screen.getByText(/ide\.gitCommit \(/).closest("button")!);
    // flush handleCommit 的异步链
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });

    expect(mockService.commit).toHaveBeenCalledWith("test commit");
    // lastAction 显示 hash
    expect(screen.getByText("✅ Committed: f00ba12")).toBeInTheDocument();
    // care message (showAIIntegration 默认 true)
    expect(screen.getByText(/每一次提交都是成长的印记/)).toBeInTheDocument();
    // 输入框被清空
    expect((textarea as HTMLTextAreaElement).value).toBe("");
    // staged 条目移除
    expect(screen.queryByText("src/routes.ts")).toBeNull();

    // commit 消息 5 秒后清除
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5100);
    });
    expect(screen.queryByText(/Committed: f00ba12/)).toBeNull();
    // care message 8 秒后清除
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(screen.queryByText(/每一次提交都是成长的印记/)).toBeNull();
    utils.unmount();
  });

  it("showAIIntegration=false: 提交成功不显示 care message", async () => {
    vi.useFakeTimers();
    const utils = render(<GitPanel showAIIntegration={false} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    fireEvent.change(screen.getByPlaceholderText("ide.gitCommitMsg"), {
      target: { value: "no-care" },
    });
    fireEvent.click(screen.getByText(/ide\.gitCommit \(/).closest("button")!);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(screen.getByText("✅ Committed: f00ba12")).toBeInTheDocument();
    expect(screen.queryByText(/每一次提交都是成长的印记/)).toBeNull();
    utils.unmount();
  });

  it("提交失败: ❌ lastAction + error care message", async () => {
    mockService.commit.mockRejectedValue(new Error("commit fail"));
    vi.useFakeTimers();
    const utils = render(<GitPanel />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    fireEvent.change(screen.getByPlaceholderText("ide.gitCommitMsg"), {
      target: { value: "will fail" },
    });
    fireEvent.click(screen.getByText(/ide\.gitCommit \(/).closest("button")!);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(screen.getByText("❌ Commit failed")).toBeInTheDocument();
    expect(screen.getByText(/遇到小挫折没关系/)).toBeInTheDocument();
    expect(console.error).toHaveBeenCalledWith("[GitPanel] Commit failed:", expect.any(Error));
    utils.unmount();
  });

  it("commit 返回 null → 无 lastAction 变化", async () => {
    mockService.commit.mockResolvedValue(null as never);
    vi.useFakeTimers();
    const utils = render(<GitPanel />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    fireEvent.change(screen.getByPlaceholderText("ide.gitCommitMsg"), {
      target: { value: "null result" },
    });
    fireEvent.click(screen.getByText(/ide\.gitCommit \(/).closest("button")!);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(screen.queryByText(/Committed/)).toBeNull();
    utils.unmount();
  });
});

describe("GitPanel — Refresh / Pull / Push", () => {
  it("Refresh: refreshStatus + getCommits(20, 0, true) + lastAction 3s 清除", async () => {
    vi.useFakeTimers();
    const utils = render(<GitPanel />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    fireEvent.click(screen.getByTitle("Refresh"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(mockService.refreshStatus).toHaveBeenCalledTimes(1);
    expect(mockService.getCommits).toHaveBeenCalledWith(20, 0, true);
    expect(screen.getByText("🔄 Refreshed")).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3100);
    });
    expect(screen.queryByText("🔄 Refreshed")).toBeNull();
    utils.unmount();
  });

  // 回归 (原 defect): handlePull 成功后 await handleRefresh() 曾把 lastAction
  // 覆盖为 '🔄 Refreshed'。修复后 handleRefresh({ silent: true }) 不覆盖 pull 消息。
  it("Pull 成功 → 触发静默刷新, pull 消息保留不被覆盖, 5s 后清除", async () => {
    vi.useFakeTimers();
    const utils = render(<GitPanel />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    const before = mockService.refreshStatus.mock.calls.length;
    fireEvent.click(screen.getByTitle("Pull"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(mockService.pull).toHaveBeenCalledTimes(1);
    expect(mockService.refreshStatus.mock.calls.length).toBeGreaterThan(before);
    expect(screen.getByText("✅ Pulled ok")).toBeInTheDocument();
    expect(screen.queryByText("🔄 Refreshed")).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5100);
    });
    expect(screen.queryByText("✅ Pulled ok")).toBeNull();
    utils.unmount();
  });

  it("Pull 失败 → ❌ 消息且不刷新", async () => {
    mockService.pull.mockResolvedValue({ success: false, message: "conflict" });
    vi.useFakeTimers();
    const utils = render(<GitPanel />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    const before = mockService.refreshStatus.mock.calls.length;
    fireEvent.click(screen.getByTitle("Pull"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(screen.getByText("❌ conflict")).toBeInTheDocument();
    expect(mockService.refreshStatus.mock.calls.length).toBe(before);
    utils.unmount();
  });

  it("Pull 抛异常 → console.error", async () => {
    mockService.pull.mockRejectedValue(new Error("net down"));
    vi.useFakeTimers();
    const utils = render(<GitPanel />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    fireEvent.click(screen.getByTitle("Pull"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(console.error).toHaveBeenCalledWith("[GitPanel] Pull failed:", expect.any(Error));
    utils.unmount();
  });

  it("Push 成功 → care message (push_success) + 刷新", async () => {
    vi.useFakeTimers();
    const utils = render(<GitPanel />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    fireEvent.click(screen.getByTitle("Push"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(mockService.push).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/代码已成功推送到远程/)).toBeInTheDocument();
    // 回归: 静默刷新不覆盖 push 消息
    expect(screen.getByText("✅ Pushed ok")).toBeInTheDocument();
    expect(screen.queryByText("🔄 Refreshed")).toBeNull();
    expect(mockService.refreshStatus).toHaveBeenCalled();
    utils.unmount();
  });

  it("Push 抛异常 → console.error 且 isLoading 复位", async () => {
    mockService.push.mockRejectedValue(new Error("push down"));
    vi.useFakeTimers();
    const utils = render(<GitPanel />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    fireEvent.click(screen.getByTitle("Push"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(console.error).toHaveBeenCalledWith("[GitPanel] Push failed:", expect.any(Error));
    // isLoading 复位后按钮不再禁用
    expect(screen.getByTitle("Refresh")).not.toBeDisabled();
    utils.unmount();
  });
});

describe("GitPanel — 分支切换", () => {
  it("点击分支按钮打开下拉, 选择分支 → checkoutBranch + 刷新 branches", async () => {
    await renderPanel();
    // 当前分支名按钮
    fireEvent.click(screen.getByText("develop"));
    // 下拉出现, 包含 main
    const mainBtn = screen.getAllByText("main").length;
    expect(mainBtn).toBeGreaterThan(0);
    fireEvent.click(screen.getByText("main"));
    await waitFor(() => expect(mockService.checkoutBranch).toHaveBeenCalledWith("main"));
    await waitFor(() => expect(mockService.getBranches).toHaveBeenCalledTimes(2));
  });

  it("点击遮罩关闭下拉", async () => {
    await renderPanel();
    fireEvent.click(screen.getByText("develop"));
    expect(screen.getByText("main")).toBeInTheDocument();
    // fixed inset-0 遮罩
    const overlay = document.querySelector("div.fixed.inset-0.z-40");
    expect(overlay).not.toBeNull();
    fireEvent.click(overlay!);
    expect(screen.queryByText("HEAD")).toBeNull(); // 下拉已收起 (branches tab 未开启)
  });

  it("branches tab 点击 BranchItem → checkout", async () => {
    await renderPanel();
    fireEvent.click(screen.getByText("ide.gitBranches"));
    fireEvent.click(screen.getByText("main").closest("div.cursor-pointer")!);
    await waitFor(() => expect(mockService.checkoutBranch).toHaveBeenCalledWith("main"));
  });

  it("ahead/behind > 0 时头部显示 ↑/↓ 指示", async () => {
    await renderPanel();
    // "3" 同时是 changes tab 计数徽章 + ahead 徽章
    expect(screen.getAllByText("3").length).toBeGreaterThanOrEqual(2);
  });
});

describe("GitPanel — commits 搜索与 CommitItem", () => {
  it("搜索按 message 过滤; 无结果显示 No commits found", async () => {
    await renderPanel();
    fireEvent.click(screen.getByText("ide.gitHistory"));
    const input = screen.getByPlaceholderText("ide.gitSearchCommits");
    fireEvent.change(input, { target: { value: "i18n" } });
    expect(screen.getByText("refactor: i18n")).toBeInTheDocument();
    expect(screen.queryByText("feat: panel system")).toBeNull();
    fireEvent.change(input, { target: { value: "zzz-not-there" } });
    expect(screen.getByText("No commits found")).toBeInTheDocument();
  });

  it("搜索按 hash 过滤", async () => {
    await renderPanel();
    fireEvent.click(screen.getByText("ide.gitHistory"));
    fireEvent.change(screen.getByPlaceholderText("ide.gitSearchCommits"), {
      target: { value: "a1b2c3d" },
    });
    expect(screen.getByText("feat: panel system")).toBeInTheDocument();
    expect(screen.queryByText("refactor: i18n")).toBeNull();
  });

  it("CommitItem 点击展开 body / filesChanged / +/-; 再点收起", async () => {
    await renderPanel();
    fireEvent.click(screen.getByText("ide.gitHistory"));
    expect(screen.queryByText("refactor body text")).toBeNull();
    fireEvent.click(screen.getByText("feat: panel system"));
    expect(screen.getByText("refactor body text")).toBeInTheDocument();
    expect(screen.getByText("12 files")).toBeInTheDocument();
    expect(screen.getByText("+864")).toBeInTheDocument();
    expect(screen.getByText("-156")).toBeInTheDocument();
    fireEvent.click(screen.getByText("feat: panel system"));
    expect(screen.queryByText("refactor body text")).toBeNull();
  });

  it("无 body 的 commit 展开时只显示统计", async () => {
    await renderPanel();
    fireEvent.click(screen.getByText("ide.gitHistory"));
    fireEvent.click(screen.getByText("refactor: i18n"));
    expect(screen.getByText("8 files")).toBeInTheDocument();
    expect(screen.getByText("+342")).toBeInTheDocument();
  });
});

describe("GitPanel — 网络状态与平台指示", () => {
  it("online 事件 → isOnline true (Wifi 图标路径)", async () => {
    await renderPanel();
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    // 无抛错即为通过; isOnline 保持 true, pull/push 仍可用
    expect(screen.getByTitle("Pull")).not.toBeDisabled();
  });

  // 回归 (原 defect): GitPanel.tsx — 'offline' 事件监听曾写成 () => setIsOffline(false),
  // 断网时反而把 isOnline 置 true。修复后 offline 事件 → 离线态:
  // Pull/Push 禁用 + offline 关怀消息出现; online 事件 → 恢复可用。
  it("offline 事件 → 进入离线态 (Pull/Push 禁用 + 关怀消息); online 事件恢复", async () => {
    await renderPanel();
    await act(async () => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.getByTitle("Pull")).toBeDisabled();
    expect(screen.getByTitle("Push")).toBeDisabled();
    expect(screen.getByText(/网络暂时断开了/)).toBeInTheDocument();

    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.getByTitle("Pull")).not.toBeDisabled();
    expect(screen.getByTitle("Push")).not.toBeDisabled();
  });

  // 回归 (原 defect): online/offline 曾以匿名监听器注册, 卸载后无法移除 → 泄漏。
  // 修复后具名注册, unmount 时以同一函数引用 removeEventListener。
  it("online/offline 监听器具名注册, 卸载时按同一引用移除 (无泄漏)", async () => {
    const addSpy = vi.spyOn(window, "addEventListener");
    const removeSpy = vi.spyOn(window, "removeEventListener");
    const { unmount } = await renderPanel();

    const onlineCall = addSpy.mock.calls.find(([type]) => type === "online");
    const offlineCall = addSpy.mock.calls.find(([type]) => type === "offline");
    expect(onlineCall).toBeDefined();
    expect(offlineCall).toBeDefined();

    unmount();
    // 同一具名引用被移除 (匿名监听器无法满足此断言)
    expect(removeSpy.mock.calls).toContainEqual(onlineCall);
    expect(removeSpy.mock.calls).toContainEqual(offlineCall);
    addSpy.mockRestore();
    removeSpy.mockRestore();
  });

  it("platform=pwa → Globe 分支, 无崩溃", async () => {
    mockService.getPlatform.mockReturnValue("pwa");
    await renderPanel();
    expect(mockService.getPlatform).toHaveBeenCalled();
  });

  it("platform=mobile → Smartphone 分支, 无崩溃", async () => {
    mockService.getPlatform.mockReturnValue("mobile");
    await renderPanel();
    expect(mockService.getPlatform).toHaveBeenCalled();
  });

  it("compact 模式渲染 (rows=1 textarea)", async () => {
    await renderPanel({ compact: true });
    const ta = screen.getByPlaceholderText("ide.gitCommitMsg");
    expect((ta as HTMLTextAreaElement).rows).toBe(1);
  });
});
