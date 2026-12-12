// @vitest-environment jsdom
/**
 * wave2-ide-ide-layout-sl.test.tsx
 * =================================
 * IDELayout 第二波覆盖深测
 *
 * 覆盖:
 * - 三种布局模式 (edit / preview / free) 面板组合
 * - 三种视图模式 (default / preview / code) 面板可见性
 * - 文件选择 → 打开 tab / 重复选择激活既有 tab / 关闭 tab / 内容修改
 * - 键盘快捷键 (Ctrl+1 / Ctrl+2 / Ctrl+3 / Ctrl+Shift+F / Esc / Ctrl+`)
 * - 全屏切换 / 返回导航 / 搜索遮罩
 * - SplitContainer 拖拽分割 (真实 mouse 事件链)
 *
 * 子面板以受控桩替换, 通过回调触发 IDELayout 内部逻辑。
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";
import React from "react";
import { MemoryRouter, Routes, Route, useLocation } from "react-router";

vi.mock("../hooks/useI18n", () => ({
  useI18n: () => ({ t: (key: string) => key, locale: "zh-CN", setLocale: vi.fn() }),
}));

/* ── 受控子组件桩 ─────────────────────────────── */

const cb = {
  onFileSelect: null as null | ((id: string, name: string) => void),
  onTabSelect: null as null | ((id: string) => void),
  onTabClose: null as null | ((id: string) => void),
  onContentChange: null as null | ((id: string, c: string) => void),
  onBack: null as null | (() => void),
  onModelChange: null as null | ((id: string) => void),
  onNotificationsClick: null as null | (() => void),
  onSettingsClick: null as null | (() => void),
  onShareClick: null as null | (() => void),
  onDeployClick: null as null | (() => void),
  onViewChange: null as null | ((m: "default" | "preview" | "code") => void),
  onLayoutModeChange: null as null | ((m: "edit" | "preview" | "free") => void),
  onSearch: null as null | (() => void),
  onFullscreen: null as null | (() => void),
  terminalToggle: null as null | (() => void),
  terminalCollapsed: false as boolean,
  openTabs: [] as Array<{ id: string; filename: string }>,
  activeTabId: "",
};

vi.mock("../components/ide/AIChatPanel", () => ({
  AIChatPanel: () => <div data-testid="ai-chat-panel">AI_CHAT</div>,
}));

vi.mock("../components/ide/FileExplorer", () => ({
  FileExplorer: (props: { onFileSelect: (id: string, name: string) => void }) => {
    cb.onFileSelect = props.onFileSelect;
    return (
      <button data-testid="explorer-stub" onClick={() => props.onFileSelect("app-tsx", "App.tsx")}>
        EXPLORER
      </button>
    );
  },
}));

vi.mock("../components/ide/CodePreviewPanel", () => ({
  CodePreviewPanel: (props: {
    openTabs: Array<{ id: string; filename: string }>;
    activeTabId: string;
    onTabSelect: (id: string) => void;
    onTabClose: (id: string) => void;
    onContentChange: (id: string, c: string) => void;
  }) => {
    cb.onTabSelect = props.onTabSelect;
    cb.onTabClose = props.onTabClose;
    cb.onContentChange = props.onContentChange;
    cb.openTabs = props.openTabs;
    cb.activeTabId = props.activeTabId;
    return (
      <div data-testid="code-panel-stub">
        <span>TABS:{props.openTabs.length}</span>
        <span>ACTIVE:{props.activeTabId}</span>
        <button onClick={() => props.onTabSelect(props.openTabs[0]?.id ?? "")}>STUB-SELECT</button>
        <button onClick={() => props.onTabClose(props.openTabs[0]?.id ?? "")}>STUB-CLOSE</button>
        <button onClick={() => props.onContentChange(props.openTabs[0]?.id ?? "", "// edited")}>
          STUB-EDIT
        </button>
      </div>
    );
  },
}));

vi.mock("../components/ide/IDETerminal", () => ({
  IDETerminal: (props: { isCollapsed: boolean; onToggleCollapse: () => void }) => {
    cb.terminalToggle = props.onToggleCollapse;
    cb.terminalCollapsed = props.isCollapsed;
    return (
      <button data-testid="terminal-stub" onClick={props.onToggleCollapse}>
        TERM:{props.isCollapsed ? "C" : "O"}
      </button>
    );
  },
}));

vi.mock("../components/ide/IDEStatusBar", () => ({
  IDEStatusBar: (props: { activeTab: { filename: string } | null; totalErrors: number; totalWarnings: number }) => (
    <div data-testid="status-bar-stub">
      TAB:{props.activeTab?.filename ?? "none"} ERR:{props.totalErrors} WARN:{props.totalWarnings}
    </div>
  ),
}));

vi.mock("../components/ide/Workspace", () => ({
  Workspace: () => <div data-testid="workspace-stub">WORKSPACE</div>,
}));

vi.mock("../components/ide/IDETopBar", () => ({
  IDETopBar: (props: {
    projectName: string;
    unreadCount: number;
    selectedModel: string;
    onBack: () => void;
    onModelChange: (id: string) => void;
    onNotificationsClick: () => void;
    onSettingsClick: () => void;
    onShareClick: () => void;
    onDeployClick: () => void;
  }) => {
    cb.onBack = props.onBack;
    cb.onModelChange = props.onModelChange;
    cb.onNotificationsClick = props.onNotificationsClick;
    cb.onSettingsClick = props.onSettingsClick;
    cb.onShareClick = props.onShareClick;
    cb.onDeployClick = props.onDeployClick;
    return (
      <div data-testid="top-bar-stub">
        <span>PROJECT:{props.projectName}</span>
        <span>UNREAD:{props.unreadCount}</span>
        <span>MODEL:{props.selectedModel}</span>
        <button onClick={props.onBack}>STUB-BACK</button>
        <button onClick={() => props.onModelChange("gpt-4o")}>STUB-MODEL</button>
        <button onClick={props.onNotificationsClick}>STUB-NOTIF</button>
        <button onClick={props.onSettingsClick}>STUB-SETTINGS</button>
        <button onClick={props.onShareClick}>STUB-SHARE</button>
        <button onClick={props.onDeployClick}>STUB-DEPLOY</button>
      </div>
    );
  },
}));

vi.mock("../components/ide/IDEViewSwitcher", () => ({
  IDEViewSwitcher: (props: {
    viewMode: string;
    layoutMode: string;
    onViewChange: (m: "default" | "preview" | "code") => void;
    onLayoutModeChange: (m: "edit" | "preview" | "free") => void;
    onSearch: () => void;
    onFullscreen: () => void;
  }) => {
    cb.onViewChange = props.onViewChange;
    cb.onLayoutModeChange = props.onLayoutModeChange;
    cb.onSearch = props.onSearch;
    cb.onFullscreen = props.onFullscreen;
    return (
      <div data-testid="view-switcher-stub">
        <span>VIEW:{props.viewMode}</span>
        <span>LAYOUT:{props.layoutMode}</span>
        <button onClick={() => props.onViewChange("preview")}>STUB-VIEW-PREVIEW</button>
        <button onClick={() => props.onViewChange("code")}>STUB-VIEW-CODE</button>
        <button onClick={() => props.onViewChange("default")}>STUB-VIEW-DEFAULT</button>
        <button onClick={() => props.onLayoutModeChange("free")}>STUB-MODE-FREE</button>
        <button onClick={() => props.onLayoutModeChange("edit")}>STUB-MODE-EDIT</button>
        <button onClick={() => props.onLayoutModeChange("preview")}>STUB-MODE-PREVIEW</button>
        <button onClick={props.onSearch}>STUB-SEARCH</button>
        <button onClick={props.onFullscreen}>STUB-FULLSCREEN</button>
      </div>
    );
  },
}));

import { IDELayout } from "../components/ide/IDELayout";
import { useIDESettingsSlice } from "../store/slices/ide-settings-slice";

function LocationProbe() {
  const loc = useLocation();
  return <span data-testid="loc">{loc.pathname}</span>;
}

function renderLayout(initialEntries: string[] = ["/dashboard", "/ide"]) {
  return render(
    <MemoryRouter initialEntries={initialEntries} initialIndex={1}>
      <Routes>
        <Route path="/ide" element={<IDELayout />} />
        <Route path="/dashboard" element={<div data-testid="dashboard">DASH</div>} />
        <Route path="*" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  cb.openTabs = [];
  cb.activeTabId = "";
  cb.terminalCollapsed = false;
  localStorage.clear();
  useIDESettingsSlice.setState({ layoutMode: "edit", layoutConfig: null });
  vi.spyOn(console, "info").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  useIDESettingsSlice.setState({ layoutMode: "edit", layoutConfig: null });
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("IDELayout — 顶栏 / 视图切换器 / 状态栏", () => {
  it("渲染 TopBar(项目名/unread=3/默认模型) + ViewSwitcher + StatusBar + 模式描述", () => {
    renderLayout();
    expect(screen.getByText("PROJECT:YYC-IDE")).toBeInTheDocument();
    expect(screen.getByText("UNREAD:3")).toBeInTheDocument();
    expect(screen.getByText("MODEL:glm-4-flash")).toBeInTheDocument();
    expect(screen.getByText("VIEW:default")).toBeInTheDocument();
    expect(screen.getByText("LAYOUT:edit")).toBeInTheDocument();
    expect(screen.getByText("ide.editModeDesc")).toBeInTheDocument();
    expect(screen.getByTestId("status-bar-stub")).toHaveTextContent("TAB:none ERR:0 WARN:1");
    expect(screen.getByTestId("ai-chat-panel")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-stub")).toBeInTheDocument();
    expect(screen.getByTestId("terminal-stub")).toHaveTextContent("TERM:O");
  });

  it("TopBar 各回调不崩溃 (通知/设置/分享/部署/模型切换)", () => {
    renderLayout();
    fireEvent.click(screen.getByText("STUB-NOTIF"));
    fireEvent.click(screen.getByText("STUB-SETTINGS"));
    fireEvent.click(screen.getByText("STUB-SHARE"));
    fireEvent.click(screen.getByText("STUB-DEPLOY"));
    fireEvent.click(screen.getByText("STUB-MODEL"));
    expect(screen.getByText("MODEL:gpt-4o")).toBeInTheDocument();
  });

  it("handleBack → navigate(-1) 回到上一路由", () => {
    renderLayout();
    fireEvent.click(screen.getByText("STUB-BACK"));
    expect(screen.getByTestId("dashboard")).toBeInTheDocument();
  });

  it("搜索按钮 → 显示搜索遮罩; Esc / 再点关闭", () => {
    renderLayout();
    fireEvent.click(screen.getByText("STUB-SEARCH"));
    expect(screen.getByPlaceholderText(/ide\.search\.\.\. \(Esc\)/)).toBeInTheDocument();
    // 输入框内 Esc 关闭
    fireEvent.keyDown(screen.getByPlaceholderText(/ide\.search/), { key: "Escape" });
    expect(screen.queryByPlaceholderText(/ide\.search/)).toBeNull();
    // 全局 Esc 也会关闭
    fireEvent.click(screen.getByText("STUB-SEARCH"));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByPlaceholderText(/ide\.search/)).toBeNull();
  });

  it("全屏: 无 fullscreenElement → requestFullscreen; 有 → exitFullscreen", () => {
    const reqFS = vi.fn().mockResolvedValue(undefined);
    const exitFS = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      value: null,
    });
    document.documentElement.requestFullscreen = reqFS as never;
    document.exitFullscreen = exitFS as never;
    renderLayout();
    fireEvent.click(screen.getByText("STUB-FULLSCREEN"));
    expect(reqFS).toHaveBeenCalledTimes(1);
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      value: document.documentElement,
    });
    fireEvent.click(screen.getByText("STUB-FULLSCREEN"));
    expect(exitFS).toHaveBeenCalledTimes(1);
    // rejected promise 被吞掉
    reqFS.mockRejectedValue(new Error("denied"));
    Object.defineProperty(document, "fullscreenElement", { configurable: true, value: null });
    fireEvent.click(screen.getByText("STUB-FULLSCREEN"));
  });
});

describe("IDELayout — Tab 管理 (FileExplorer/CodePreviewPanel 回调)", () => {
  it("explorer 选择文件 → 新 tab 打开 (MOCK 内容), 状态栏同步 activeTab", () => {
    renderLayout();
    fireEvent.click(screen.getByTestId("explorer-stub"));
    expect(screen.getByText("TABS:1")).toBeInTheDocument();
    expect(screen.getByText("ACTIVE:app-tsx")).toBeInTheDocument();
    expect(screen.getByTestId("status-bar-stub")).toHaveTextContent("TAB:App.tsx");
  });

  it("重复选择同一文件 → 不新增 tab, 仅激活", () => {
    renderLayout();
    fireEvent.click(screen.getByTestId("explorer-stub"));
    fireEvent.click(screen.getByTestId("explorer-stub"));
    expect(screen.getByText("TABS:1")).toBeInTheDocument();
    expect(screen.getByText("ACTIVE:app-tsx")).toBeInTheDocument();
  });

  it("未知文件 id → placeholder 内容", () => {
    renderLayout();
    act(() => {
      cb.onFileSelect!("unknown-id", "Mystery.ts");
    });
    expect(screen.getByText("TABS:1")).toBeInTheDocument();
  });

  it("tabSelect / tabClose / contentChange 回调", () => {
    renderLayout();
    fireEvent.click(screen.getByTestId("explorer-stub"));
    // 关闭唯一 tab → activeTabId 清空
    fireEvent.click(screen.getByText("STUB-CLOSE"));
    expect(screen.getByText("TABS:0")).toBeInTheDocument();
    expect(screen.getByText("ACTIVE:")).toBeInTheDocument();
    // 再开两个, 关闭激活 tab → 激活剩余最后一个
    fireEvent.click(screen.getByTestId("explorer-stub"));
    act(() => {
      cb.onFileSelect!("routes-ts", "routes.ts");
    });
    expect(screen.getByText("TABS:2")).toBeInTheDocument();
    expect(screen.getByText("ACTIVE:routes-ts")).toBeInTheDocument();
    act(() => {
      cb.onTabClose!("routes-ts");
    });
    expect(screen.getByText("TABS:1")).toBeInTheDocument();
    expect(screen.getByText("ACTIVE:app-tsx")).toBeInTheDocument();
    // 内容修改 → isModified (状态栏显示 tab)
    act(() => {
      cb.onContentChange!("app-tsx", "// custom");
    });
    expect(screen.getByTestId("status-bar-stub")).toHaveTextContent("TAB:App.tsx");
    // select
    act(() => {
      cb.onTabSelect!("app-tsx");
    });
    expect(screen.getByText("ACTIVE:app-tsx")).toBeInTheDocument();
  });
});

describe("IDELayout — 视图模式", () => {
  it("preview 视图: 中间 explorer 隐藏 (showCenterPanel=false), AI Chat 保留", () => {
    renderLayout();
    fireEvent.click(screen.getByText("STUB-VIEW-PREVIEW"));
    expect(screen.getByText("VIEW:preview")).toBeInTheDocument();
    // 真实行为: showLeftPanel = viewMode !== "code" → preview 下 AI Chat 仍在
    expect(screen.getByTestId("ai-chat-panel")).toBeInTheDocument();
    expect(screen.queryByTestId("explorer-stub")).toBeNull();
    expect(screen.getByTestId("code-panel-stub")).toBeInTheDocument();
  });

  it("code 视图: 左侧 AI Chat 隐藏, explorer 保留 (showCenterPanel=true)", () => {
    renderLayout();
    fireEvent.click(screen.getByText("STUB-VIEW-CODE"));
    expect(screen.getByText("VIEW:code")).toBeInTheDocument();
    expect(screen.queryByTestId("ai-chat-panel")).toBeNull();
    expect(screen.getByTestId("explorer-stub")).toBeInTheDocument();
    expect(screen.getByTestId("code-panel-stub")).toBeInTheDocument();
  });

  it("切回 default 视图恢复三栏", () => {
    renderLayout();
    fireEvent.click(screen.getByText("STUB-VIEW-CODE"));
    fireEvent.click(screen.getByText("STUB-VIEW-DEFAULT"));
    expect(screen.getByTestId("ai-chat-panel")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-stub")).toBeInTheDocument();
  });
});

describe("IDELayout — 布局模式", () => {
  it("free 模式 → LayoutProvider + Workspace 桩, 模式描述切换", () => {
    renderLayout();
    fireEvent.click(screen.getByText("STUB-MODE-FREE"));
    expect(screen.getByText("LAYOUT:free")).toBeInTheDocument();
    expect(screen.getByText("ide.freeModeDesc")).toBeInTheDocument();
    expect(screen.getByTestId("workspace-stub")).toBeInTheDocument();
    expect(screen.queryByTestId("explorer-stub")).toBeNull();
    // 切回 edit
    fireEvent.click(screen.getByText("STUB-MODE-EDIT"));
    expect(screen.getByTestId("explorer-stub")).toBeInTheDocument();
  });

  it("preview 布局模式 → 模式描述 + 面板组合", () => {
    renderLayout();
    fireEvent.click(screen.getByText("STUB-MODE-PREVIEW"));
    expect(screen.getByText("ide.previewModeDesc")).toBeInTheDocument();
    expect(screen.getByTestId("ai-chat-panel")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-stub")).toBeInTheDocument();
    expect(screen.getByTestId("code-panel-stub")).toBeInTheDocument();
  });

  it("free 模式下视图切换到 code → Workspace 仍渲染 (free 不受视图影响)", () => {
    renderLayout();
    fireEvent.click(screen.getByText("STUB-MODE-FREE"));
    fireEvent.click(screen.getByText("STUB-VIEW-CODE"));
    expect(screen.getByTestId("workspace-stub")).toBeInTheDocument();
  });
});

describe("IDELayout — 键盘快捷键", () => {
  function key(k: string, opts: { ctrl?: boolean; meta?: boolean; shift?: boolean } = {}) {
    fireEvent.keyDown(window, {
      key: k,
      ctrlKey: opts.ctrl ?? false,
      metaKey: opts.meta ?? false,
      shiftKey: opts.shift ?? false,
    });
  }

  it("Ctrl+1 → default/preview 切换 (preview 隐藏 AI Chat)", () => {
    renderLayout();
    key("1", { ctrl: true });
    expect(screen.getByText("VIEW:preview")).toBeInTheDocument();
    key("1", { ctrl: true });
    expect(screen.getByText("VIEW:default")).toBeInTheDocument();
    // meta 键同样生效
    key("1", { meta: true });
    expect(screen.getByText("VIEW:preview")).toBeInTheDocument();
  });

  it("Ctrl+2 → default/code 切换", () => {
    renderLayout();
    key("2", { ctrl: true });
    expect(screen.getByText("VIEW:code")).toBeInTheDocument();
    key("2", { ctrl: true });
    expect(screen.getByText("VIEW:default")).toBeInTheDocument();
  });

  it("Ctrl+Shift+F → 搜索遮罩切换", () => {
    renderLayout();
    key("F", { ctrl: true, shift: true });
    expect(screen.getByPlaceholderText(/ide\.search/)).toBeInTheDocument();
    key("F", { ctrl: true, shift: true });
    expect(screen.queryByPlaceholderText(/ide\.search/)).toBeNull();
  });

  it("Ctrl+` → 终端折叠切换", () => {
    renderLayout();
    expect(screen.getByTestId("terminal-stub")).toHaveTextContent("TERM:O");
    key("`", { ctrl: true });
    expect(screen.getByTestId("terminal-stub")).toHaveTextContent("TERM:C");
    key("`", { ctrl: true });
    expect(screen.getByTestId("terminal-stub")).toHaveTextContent("TERM:O");
    // 桩按钮直接触发也能折叠
    fireEvent.click(screen.getByTestId("terminal-stub"));
    expect(screen.getByTestId("terminal-stub")).toHaveTextContent("TERM:C");
  });

  it("Ctrl+3 → 布局模式循环 edit → preview → free → edit (写回 store)", () => {
    renderLayout();
    key("3", { ctrl: true });
    expect(screen.getByText("LAYOUT:preview")).toBeInTheDocument();
    key("3", { ctrl: true });
    expect(screen.getByText("LAYOUT:free")).toBeInTheDocument();
    key("3", { ctrl: true });
    expect(screen.getByText("LAYOUT:edit")).toBeInTheDocument();
    expect(useIDESettingsSlice.getState().layoutMode).toBe("edit");
  });

  it("Escape 无搜索遮罩时也不崩溃; 其他键无副作用", () => {
    renderLayout();
    key("Escape");
    key("x", { ctrl: true });
    expect(screen.getByText("VIEW:default")).toBeInTheDocument();
  });
});

describe("IDELayout — SplitContainer 拖拽分割", () => {
  beforeEach(() => {
    // 统一容器尺寸, 让 deltaPct 可预期
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 0, top: 0, left: 0, right: 1000, bottom: 500,
      width: 1000, height: 500,
      toJSON: () => ({}),
    } as DOMRect);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
  });

  function panelWrappers(): HTMLElement[] {
    // 外层水平分割的 wrapper 才带 style.width; 内层垂直 wrapper 用 height
    return Array.from(
      document.querySelectorAll<HTMLDivElement>("div.relative.overflow-hidden"),
    ).filter((el) => el.style.width !== "");
  }

  it("edit 模式水平分割初始尺寸 25/45/30, 拖拽第一道分割条重新分配", () => {
    renderLayout();
    let wrappers = panelWrappers();
    expect(wrappers.length).toBe(3);
    expect(wrappers[0].style.width).toBe("25%");
    expect(wrappers[1].style.width).toBe("45%");
    expect(wrappers[2].style.width).toBe("30%");

    // mousedown 分割条 (flex-shrink-0 z-10)
    const handle = document.querySelector<HTMLDivElement>("div.flex-shrink-0.z-10")!;
    expect(handle).not.toBeNull();
    fireEvent.mouseDown(handle, { clientX: 100, clientY: 0, preventDefault: () => {} });
    expect(document.body.style.cursor).toBe("col-resize");
    expect(document.body.style.userSelect).toBe("none");

    // +100px → +10%
    fireEvent.mouseMove(window, { clientX: 200, clientY: 0 });
    wrappers = panelWrappers();
    expect(wrappers[0].style.width).toBe("35%");
    expect(wrappers[1].style.width).toBe("35%");

    // mouseup 结束拖拽, cursor 复位; 再 move 不再更新
    fireEvent.mouseUp(window, { clientX: 200, clientY: 0 });
    expect(document.body.style.cursor).toBe("");
    fireEvent.mouseMove(window, { clientX: 500, clientY: 0 });
    expect(panelWrappers()[0].style.width).toBe("35%");
  });

  it("拖拽钳制: 左侧不小于 min 15%, 且面板对总和保持初始份额 (不溢出 100%)", () => {
    renderLayout();
    const handle = document.querySelector<HTMLDivElement>("div.flex-shrink-0.z-10")!;
    fireEvent.mouseDown(handle, { clientX: 100, clientY: 0, preventDefault: () => {} });
    fireEvent.mouseMove(window, { clientX: -500, clientY: 0 }); // -60%
    const wrappers = panelWrappers();
    // 回归 (原 defect): 曾只做下限钳制, 相邻面板 max(5, 45+60)=105 无上限 → 溢出。
    // 修复后 pair 总和保持 25+45=70: 左侧钳到 min 15 → 相邻 55, 三栏总和仍 100%。
    expect(parseFloat(wrappers[0].style.width)).toBeGreaterThanOrEqual(15);
    expect(parseFloat(wrappers[1].style.width)).toBeCloseTo(55);
    const total = wrappers
      .map((w) => parseFloat(w.style.width))
      .reduce((s, v) => s + v, 0);
    expect(total).toBeCloseTo(100);
    fireEvent.mouseUp(window);
  });

  it("拖拽上限钳制: 左侧不会推过 pair 总和 (上限 = pairTotal - 相邻 min)", () => {
    renderLayout();
    const handle = document.querySelector<HTMLDivElement>("div.flex-shrink-0.z-10")!;
    fireEvent.mouseDown(handle, { clientX: 100, clientY: 0, preventDefault: () => {} });
    // +40% → 左侧 25+40=65 > 上限 70-15=55 → 钳到 55, 相邻 15 (min 15)
    fireEvent.mouseMove(window, { clientX: 500, clientY: 0 });
    const wrappers = panelWrappers();
    expect(parseFloat(wrappers[0].style.width)).toBeCloseTo(55);
    expect(parseFloat(wrappers[1].style.width)).toBeCloseTo(15);
    // 继续右拖不再放大左侧
    fireEvent.mouseMove(window, { clientX: 900, clientY: 0 }); // +80%
    expect(parseFloat(panelWrappers()[0].style.width)).toBeCloseTo(55);
    expect(parseFloat(panelWrappers()[1].style.width)).toBeCloseTo(15);
    fireEvent.mouseUp(window);
  });

  it("preview 布局模式垂直分割: 分割条 cursor 为 row-resize", () => {
    renderLayout();
    fireEvent.click(screen.getByText("STUB-MODE-PREVIEW"));
    // 外层 horizontal + 内层 vertical + 顶部 horizontal
    const vHandle = document.querySelector<HTMLDivElement>("div.cursor-row-resize");
    expect(vHandle).not.toBeNull();
    fireEvent.mouseDown(vHandle!, { clientX: 0, clientY: 100, preventDefault: () => {} });
    expect(document.body.style.cursor).toBe("row-resize");
    fireEvent.mouseMove(window, { clientX: 0, clientY: 150 });
    expect(document.body.style.userSelect).toBe("none");
    fireEvent.mouseUp(window);
    expect(document.body.style.cursor).toBe("");
    expect(document.body.style.userSelect).toBe("");
  });
});
