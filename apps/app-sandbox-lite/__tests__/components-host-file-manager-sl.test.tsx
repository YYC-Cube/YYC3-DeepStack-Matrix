// @vitest-environment jsdom
/**
 * components-host-file-manager-sl.test.tsx
 * =========================================
 * HostFileManager 分支/语句覆盖深测 (useHostFileSystem / CodeEditor 全 mock)
 *
 * 覆盖:
 * - 4 个 Tab 切换 (browser/editor/versions/recent)
 * - 未打开目录态: supported 两分支 (File System Access API 支持/降级提示)
 * - 搜索栏: 开合 / 输入搜索 / 关闭清空 / 结果列表 (file→readFile+切编辑器, directory→仅关闭)
 * - Stats Bar (仅 rootHandle 时)
 * - 文件浏览: 面包屑 / 上级 / 刷新 / 新建文件+目录对话框 (Enter/Escape/创建按钮/空名/取消) /
 *   loading / 空目录 / 条目渲染 (类型图标/大小/时间) / 目录进入 / 文件打开 /
 *   重命名 (改名提交/同名/Escape) / 删除确认 (确认/取消) / 下载 (仅文件)
 * - 编辑器: 无选中提示 / 图片预览分支 / 未保存徽标 / 语言标签 / 纯文本切换 /
 *   textarea 编辑→editingDirty / 保存按钮 disabled 分支 / 下载 / 关闭 / 字符统计
 * - Ctrl+S 快捷键 (dirty 才触发)
 * - 版本历史: 当前文件 vs 全部 / 空态 / 恢复 / 删除
 * - 最近文件: 空态 / 列表
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import React from "react";

// ── mocks ──
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

vi.mock("@yyc3-deepstack/core/view-context", () => ({
  ViewContext: React.createContext<{ isMobile: boolean } | null>(null),
}));

const fsMock = vi.hoisted(() => {
  const state = {
    supported: false,
    rootHandle: null as { name: string } | null,
    rootName: "",
    entries: [] as Array<Record<string, unknown>>,
    currentPath: [] as string[],
    selectedEntry: null as Record<string, unknown> | null,
    editingContent: null as string | null,
    editingDirty: false,
    versions: [] as Array<Record<string, unknown>>,
    currentFileVersions: [] as Array<Record<string, unknown>>,
    loading: false,
    searchQuery: "",
    searchResults: [] as Array<Record<string, unknown>>,
    searching: false,
    recentFiles: [] as Array<Record<string, unknown>>,
    imagePreviewUrl: null as string | null,
    breadcrumbs: ["根目录"] as string[],
    stats: { totalEntries: 0, dirs: 0, files: 0, totalSize: 0, totalVersions: 0 },
  };
  const fns = {
    openDirectory: vi.fn(),
    navigateToDir: vi.fn(),
    navigateUp: vi.fn(),
    navigateToBreadcrumb: vi.fn(),
    readFile: vi.fn(),
    saveFile: vi.fn(),
    createFile: vi.fn(),
    createDirectory: vi.fn(),
    deleteEntry: vi.fn(),
    renameEntry: vi.fn(),
    downloadFile: vi.fn(),
    uploadFiles: vi.fn(),
    searchFiles: vi.fn(),
    restoreVersion: vi.fn(),
    deleteVersion: vi.fn(),
    refreshCurrentDir: vi.fn(),
    setSelectedEntry: vi.fn(),
    setEditingContent: vi.fn(),
  };
  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1073741824) return `${(bytes / 1048576).toFixed(1)} MB`;
    return `${(bytes / 1073741824).toFixed(2)} GB`;
  };
  const getFileTypeInfo = (name: string) => {
    const ext = name.split(".").pop()?.toLowerCase() ?? "";
    const map: Record<string, { icon: string; color: string }> = {
      json: { icon: "{ }", color: "#ffaa00" },
      ts: { icon: "TS", color: "#3178C6" },
      log: { icon: "LOG", color: "#7b8cff" },
    };
    return map[ext] || null;
  };
  return { state, fns, formatSize, getFileTypeInfo };
});

vi.mock("../hooks/useHostFileSystem", () => ({
  useHostFileSystem: () => ({
    ...fsMock.state,
    ...fsMock.fns,
    formatSize: fsMock.formatSize,
    getExtension: (n: string) => { const d = n.lastIndexOf("."); return d > 0 ? n.slice(d + 1).toLowerCase() : ""; },
    isTextFile: () => true,
    isImageFile: () => false,
  }),
  getFileTypeInfo: fsMock.getFileTypeInfo,
}));

vi.mock("../components/CodeEditor", () => ({
  CodeEditor: ({ value, onChange, filename }: { value: string; onChange: (v: string) => void; filename: string }) => (
    <div>
      <textarea aria-label="code-editor-stub" value={value} onChange={(e) => onChange(e.target.value)} />
      <span data-testid="code-editor-filename">{filename}</span>
    </div>
  ),
  getLanguageLabel: (filename: string) => {
    const ext = filename.split(".").pop()?.toLowerCase() ?? "";
    const map: Record<string, string> = { ts: "TypeScript", json: "JSON", txt: "Text" };
    return map[ext] || ext.toUpperCase();
  },
}));

import { HostFileManager } from "../components/HostFileManager";
import { ViewContext } from "@yyc3-deepstack/core/view-context";

const { state, fns } = fsMock;

const ENTRY = (over: Record<string, unknown>): Record<string, unknown> => ({
  id: "f-1", name: "app.ts", kind: "file", path: "proj/app.ts", size: 2048, lastModified: 1730000000000, ...over,
});

function renderPanel(opts?: { isMobile?: boolean }) {
  const value = opts?.isMobile ? { isMobile: true } : { isMobile: false };
  return render(
    <ViewContext.Provider value={value as never}>
      <HostFileManager />
    </ViewContext.Provider>,
  );
}

function resetFs(over: Partial<typeof state> = {}) {
  state.supported = false;
  state.rootHandle = null;
  state.rootName = "";
  state.entries = [];
  state.currentPath = [];
  state.selectedEntry = null;
  state.editingContent = null;
  state.editingDirty = false;
  state.versions = [];
  state.currentFileVersions = [];
  state.loading = false;
  state.searchQuery = "";
  state.searchResults = [];
  state.searching = false;
  state.recentFiles = [];
  state.imagePreviewUrl = null;
  state.stats = { totalEntries: 0, dirs: 0, files: 0, totalSize: 0, totalVersions: 0 };
  Object.assign(state, over);
  state.breadcrumbs = [state.rootName || "根目录", ...state.currentPath];
  Object.values(fns).forEach((fn) => (fn as ReturnType<typeof vi.fn>).mockClear?.());
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  resetFs();
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

async function switchTab(label: string) {
  fireEvent.click(screen.getByText(label).closest("button")!);
}

describe("HostFileManager — 未打开目录态 / Header / Tabs", () => {
  it("未打开目录: 打开目录按钮 + 降级提示 (supported=false)", () => {
    renderPanel();
    expect(screen.getByText("宿主机文件系统")).toBeInTheDocument();
    expect(screen.getByText("API 降级模式 · 后端代理")).toBeInTheDocument();
    expect(screen.getByText(/点击"打开目录"选择宿主机文件夹/)).toBeInTheDocument();
    expect(screen.getByText(/当前浏览器不支持 File System Access API/)).toBeInTheDocument();
  });

  it("Tab 导航渲染 (browser/editor/versions/recent); 点击打开目录调用 hook", () => {
    renderPanel();
    for (const t of ["文件浏览", "编辑器", "版本历史", "最近文件"]) {
      expect(screen.getAllByText(t).length).toBeGreaterThanOrEqual(1);
    }
    fireEvent.click(screen.getByText("打开目录"));
    expect(fns.openDirectory).toHaveBeenCalledTimes(1);
  });

  it("supported=true → header 显示真实读写; 无降级警告", () => {
    resetFs({ supported: true });
    renderPanel();
    expect(screen.getByText("File System Access API · 真实读写")).toBeInTheDocument();
    expect(screen.queryByText(/当前浏览器不支持/)).toBeNull();
  });

  it("rootHandle 存在: header 显示目录名与 stats; Stats Bar 渲染", () => {
    resetFs({
      supported: true,
      rootHandle: { name: "proj" },
      rootName: "proj",
      entries: [ENTRY({}), ENTRY({ id: "d-1", name: "src", kind: "directory", size: null })],
      currentPath: [],
      stats: { totalEntries: 2, dirs: 1, files: 1, totalSize: 2048, totalVersions: 3 },
      versions: [{ id: "v-1" }],
    });
    renderPanel();
    expect(screen.getByText(/File System Access API · 真实读写 · proj · 1 目录 · 1 文件/)).toBeInTheDocument();
    expect(screen.getAllByText("2.0 KB").length).toBe(2); // 总大小 + 文件大小
    expect(screen.getByText("版本快照")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    // 搜索按钮出现
    expect(screen.getAllByRole("button").filter((b) => b.querySelector("svg.lucide-search")).length).toBe(1);
  });
});

describe("HostFileManager — 搜索栏", () => {
  function mountWithRoot() {
    resetFs({
      supported: true,
      rootHandle: { name: "proj" },
      rootName: "proj",
      entries: [ENTRY({})],
    });
    return renderPanel();
  }

  it("搜索按钮开合; 输入触发 searchFiles; 关闭按钮清空", () => {
    mountWithRoot();
    fireEvent.click(screen.getAllByRole("button").filter((b) => b.querySelector("svg.lucide-search"))[0]);
    expect(screen.getByPlaceholderText("搜索文件名...")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("搜索文件名..."), { target: { value: "app" } });
    expect(fns.searchFiles).toHaveBeenCalledWith("app");
    // 关闭
    fireEvent.click(screen.getAllByRole("button").filter((b) => b.querySelector("svg.lucide-x"))[0]);
    expect(fns.searchFiles).toHaveBeenLastCalledWith("");
    expect(screen.queryByPlaceholderText("搜索文件名...")).toBeNull();
    cleanup();
    // searching → spinner (重新打开搜索栏)
    resetFs({ supported: true, rootHandle: { name: "proj" }, rootName: "proj", searching: true });
    renderPanel();
    fireEvent.click(screen.getAllByRole("button").filter((b) => b.querySelector("svg.lucide-search"))[0]);
    expect(document.querySelector(".lucide-loader-circle")).not.toBeNull();
  });

  it("搜索结果: 文件条目点击 → readFile + 切到编辑器; 目录条目点击仅关闭", () => {
    resetFs({
      supported: true,
      rootHandle: { name: "proj" },
      rootName: "proj",
      searchResults: [
        ENTRY({ id: "f-9", name: "result.ts", kind: "file" }),
        ENTRY({ id: "d-9", name: "srcdir", kind: "directory", path: "proj/srcdir" }),
      ],
    });
    renderPanel();
    fireEvent.click(screen.getAllByRole("button").filter((b) => b.querySelector("svg.lucide-search"))[0]);
    // 文件结果
    fireEvent.click(screen.getByText("result.ts"));
    expect(fns.readFile).toHaveBeenCalledWith(expect.objectContaining({ id: "f-9" }));
    expect(screen.getByText("从文件浏览器选择文件开始编辑")).toBeInTheDocument(); // editor tab
    // 重新打开搜索 → 目录结果 (selectedEntry null 时 editor tab 显示提示, 所以先切回)
    fireEvent.click(screen.getByText("文件浏览"));
    fireEvent.click(screen.getAllByRole("button").filter((b) => b.querySelector("svg.lucide-search"))[0]);
    fireEvent.click(screen.getByText("srcdir"));
    expect(fns.readFile).not.toHaveBeenCalledWith(expect.objectContaining({ id: "d-9" }));
    expect(screen.queryByPlaceholderText("搜索文件名...")).toBeNull();
  });
});

describe("HostFileManager — 文件浏览", () => {
  function mountBrowser(over: Partial<typeof state> = {}) {
    resetFs({ supported: true, rootHandle: { name: "proj" }, rootName: "proj", ...over });
    return renderPanel();
  }

  it("面包屑渲染 (根/子路径) + 点击导航 + 上级按钮", () => {
    mountBrowser({ currentPath: ["src"] });
    expect(screen.getByText("proj")).toBeInTheDocument();
    expect(screen.getByText("src")).toBeInTheDocument();
    fireEvent.click(screen.getByText("proj"));
    expect(fns.navigateToBreadcrumb).toHaveBeenCalledWith(0);
    fireEvent.click(screen.getByText("src"));
    expect(fns.navigateToBreadcrumb).toHaveBeenCalledWith(1);
    // 上级
    const upBtn = screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-arrow-up"))!;
    fireEvent.click(upBtn);
    expect(fns.navigateUp).toHaveBeenCalledTimes(1);
  });

  it("无 currentPath 时无上级按钮; 刷新按钮", () => {
    mountBrowser();
    expect(screen.getAllByRole("button").filter((b) => b.querySelector("svg.lucide-arrow-up")).length).toBe(0);
    const refreshBtn = screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-refresh-ccw"))!;
    fireEvent.click(refreshBtn);
    expect(fns.refreshCurrentDir).toHaveBeenCalledTimes(1);
  });

  it("新建文件对话框: 打开/Escape 关闭/空名创建无调用/Enter 创建文件", () => {
    mountBrowser();
    // 新建文件
    const filePlus = screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-file-plus"))!;
    fireEvent.click(filePlus);
    const input = screen.getByPlaceholderText("新文件名...");
    // Escape
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByPlaceholderText("新文件名...")).toBeNull();
    // 重开 + 空名点击创建
    fireEvent.click(filePlus);
    const input2 = screen.getByPlaceholderText("新文件名...");
    fireEvent.click(screen.getByText("创建"));
    expect(fns.createFile).not.toHaveBeenCalled();
    // 输入名称 + Enter
    fireEvent.change(input2, { target: { value: "new.ts" } });
    fireEvent.keyDown(input2, { key: "Enter" });
    expect(fns.createFile).toHaveBeenCalledWith("new.ts");
    expect(screen.queryByPlaceholderText("新文件名...")).toBeNull();
  });

  it("新建目录对话框: 创建按钮调用 createDirectory", () => {
    mountBrowser();
    const folderPlus = screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-folder-plus"))!;
    fireEvent.click(folderPlus);
    const input = screen.getByPlaceholderText("新目录名...");
    fireEvent.change(input, { target: { value: "components" } });
    fireEvent.click(screen.getByText("创建"));
    expect(fns.createDirectory).toHaveBeenCalledWith("components");
  });

  it("loading spinner / 空目录文案 / 上传按钮触发 file input", () => {
    mountBrowser({ loading: true });
    expect(document.querySelector(".lucide-loader-circle")).not.toBeNull();
    cleanup();
    mountBrowser();
    expect(screen.getByText("空目录 · 拖拽文件到此处上传")).toBeInTheDocument();
    // 上传: input[type=file] hidden + click
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
    const uploadBtn = screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-upload"))!;
    fireEvent.click(uploadBtn);
    expect(clickSpy).toHaveBeenCalled();
    clickSpy.mockRestore();
  });

  it("条目渲染: 类型图标 (.ts/.json/无类型)/大小/时间; 目录 vs 文件点击行为", () => {
    mountBrowser({
      entries: [
        ENTRY({ id: "f-1", name: "app.ts", kind: "file", size: 2048, lastModified: 1730000000000 }),
        ENTRY({ id: "f-2", name: "cfg.json", kind: "file", size: 512, lastModified: null }),
        ENTRY({ id: "f-3", name: "blob.bin", kind: "file", size: 100 }),
        ENTRY({ id: "d-1", name: "src", kind: "directory", size: null }),
      ],
    });
    expect(screen.getByText("TS")).toBeInTheDocument();
    expect(screen.getByText((_, el) => el?.tagName === "SPAN" && el.textContent === "{ ")).toBeInTheDocument();
    expect(screen.getByText("2.0 KB")).toBeInTheDocument();
    expect(screen.getByText("512 B")).toBeInTheDocument();
    expect(screen.getByText("100 B")).toBeInTheDocument();
    // 目录点击 → navigateToDir
    fireEvent.click(screen.getByText("src"));
    expect(fns.navigateToDir).toHaveBeenCalledWith(expect.objectContaining({ id: "d-1" }));
    // 文件点击 → readFile + 切编辑器
    fireEvent.click(screen.getByText("app.ts"));
    expect(fns.readFile).toHaveBeenCalledWith(expect.objectContaining({ id: "f-1" }));
    expect(screen.getByText("从文件浏览器选择文件开始编辑")).toBeInTheDocument();
  });

  it("选中条目高亮 (selectedEntry.id 匹配)", () => {
    mountBrowser({ entries: [ENTRY({})], selectedEntry: ENTRY({}) });
    const row = screen.getByText("app.ts").closest("div[class*=cursor-pointer]")!;
    expect(row.className).toContain("bg-[rgba(0,212,255,0.1)]");
  });

  it("重命名: 点击进入编辑 → 输入新名 Enter → renameEntry; 同名关闭; Escape 关闭", () => {
    mountBrowser({ entries: [ENTRY({})] });
    const editBtn = screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-pen-line"))!;
    fireEvent.click(editBtn);
    const renameInput = screen.getByDisplayValue("app.ts") as HTMLInputElement;
    // 同名 → 关闭无调用
    fireEvent.keyDown(renameInput, { key: "Enter" });
    expect(fns.renameEntry).not.toHaveBeenCalled();
    // 新名 → 调用
    fireEvent.click(editBtn);
    fireEvent.change(screen.getByDisplayValue("app.ts"), { target: { value: "renamed.ts" } });
    fireEvent.keyDown(screen.getByDisplayValue("renamed.ts"), { key: "Enter" });
    expect(fns.renameEntry).toHaveBeenCalledWith(expect.objectContaining({ id: "f-1" }), "renamed.ts");
    // Escape 关闭
    fireEvent.click(editBtn);
    fireEvent.keyDown(screen.getByDisplayValue("app.ts"), { key: "Escape" });
    expect(screen.queryByDisplayValue("app.ts")).toBeNull();
  });

  it("重命名空值 → 不调用", () => {
    mountBrowser({ entries: [ENTRY({})] });
    fireEvent.click(screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-pen-line"))!);
    const input = screen.getByDisplayValue("app.ts");
    fireEvent.change(input, { target: { value: "  " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(fns.renameEntry).not.toHaveBeenCalled();
  });

  it("删除确认: 确认 → deleteEntry; 取消 → 关闭", () => {
    mountBrowser({ entries: [ENTRY({})] });
    fireEvent.click(screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-trash2"))!);
    expect(screen.getByText("确认")).toBeInTheDocument();
    fireEvent.click(screen.getByText("确认"));
    expect(fns.deleteEntry).toHaveBeenCalledWith(expect.objectContaining({ id: "f-1" }));
    expect(screen.queryByText("确认")).toBeNull();
    // 取消分支
    fireEvent.click(screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-trash2"))!);
    fireEvent.click(screen.getByText("取消"));
    expect(fns.deleteEntry).toHaveBeenCalledTimes(1);
  });

  it("目录条目无下载按钮; 文件条目有下载按钮", () => {
    mountBrowser({
      entries: [ENTRY({}), ENTRY({ id: "d-1", name: "src", kind: "directory", size: null })],
    });
    fireEvent.click(screen.getByText("src"));
    // 此时切到 editor tab 了 (不对, src 是 directory → 停在 browser)
    const downloadBtns = screen.getAllByRole("button").filter((b) => b.querySelector("svg.lucide-download"));
    expect(downloadBtns.length).toBe(1); // 仅文件行
    fireEvent.click(downloadBtns[0]);
    expect(fns.downloadFile).toHaveBeenCalledWith(expect.objectContaining({ id: "f-1" }));
  });

  it("拖拽上传: drop 事件带文件 → uploadFiles", () => {
    mountBrowser({ entries: [ENTRY({})] });
    const dropZone = screen.getByText("app.ts").closest("div.relative.rounded-xl")!.parentElement!;
    const dt = { files: [new File(["x"], "drop.txt")] };
    fireEvent.drop(dropZone, { dataTransfer: dt });
    expect(fns.uploadFiles).toHaveBeenCalledWith(dt.files);
    // 空文件列表 → 不调用
    fireEvent.drop(dropZone, { dataTransfer: { files: [] } });
    expect(fns.uploadFiles).toHaveBeenCalledTimes(1);
  });
});

describe("HostFileManager — 编辑器 Tab", () => {
  it("无选中条目 → 提示文案", async () => {
    renderPanel();
    await switchTab("编辑器");
    expect(screen.getByText("从文件浏览器选择文件开始编辑")).toBeInTheDocument();
  });

  it("选中文件: 名称/未保存徽标/语言标签/字符统计/保存 disabled→enabled/下载/关闭", async () => {
    resetFs({
      supported: true,
      rootHandle: { name: "proj" },
      selectedEntry: ENTRY({ path: "proj/app.ts", size: 2048 }),
      editingContent: "const a = 1;",
      editingDirty: true,
    });
    renderPanel();
    await switchTab("编辑器");
    expect(screen.getAllByText("app.ts").length).toBe(2); // 名称 + CodeEditor filename stub
    expect(screen.getByText("未保存")).toBeInTheDocument();
    expect(screen.getByText("TypeScript")).toBeInTheDocument();
    expect(screen.getByText("proj/app.ts")).toBeInTheDocument();
    expect(screen.getByText(/12 字符 · 12 B/)).toBeInTheDocument();
    const saveBtn = screen.getAllByText("保存")[0].closest("button")!;
    expect(saveBtn).not.toBeDisabled();
    // 保存按钮调用 fs.saveFile
    fireEvent.click(saveBtn);
    expect(fns.saveFile).toHaveBeenCalledTimes(1);
    // 下载
    fireEvent.click(screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-download"))!);
    expect(fns.downloadFile).toHaveBeenCalledWith(state.selectedEntry);
    // 关闭 → setSelectedEntry(null) + 回浏览 Tab
    fireEvent.click(screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-x"))!);
    expect(fns.setSelectedEntry).toHaveBeenCalledWith(null);
    // 切回 browser Tab (rootHandle 仍在 → 显示文件浏览空目录)
    expect(screen.getByText("空目录 · 拖拽文件到此处上传")).toBeInTheDocument();
  });

  it("非 dirty → 保存禁用 + 无未保存徽标", async () => {
    resetFs({
      supported: true,
      rootHandle: { name: "proj" },
      selectedEntry: ENTRY({}),
      editingContent: "hello",
      editingDirty: false,
    });
    renderPanel();
    await switchTab("编辑器");
    expect(screen.queryByText("未保存")).toBeNull();
    expect(screen.getByText("保存").closest("button")!).toBeDisabled();
    expect(screen.getByText(/5 字符 · 5 B/)).toBeInTheDocument();
  });

  it("图片预览分支: img 渲染 + 无保存/纯文本按钮 + 无语言标签", async () => {
    resetFs({
      supported: true,
      rootHandle: { name: "proj" },
      selectedEntry: ENTRY({ name: "logo.png", path: "proj/logo.png" }),
      imagePreviewUrl: "blob:img-mock",
    });
    renderPanel();
    await switchTab("编辑器");
    expect(screen.getByAltText("logo.png")).toHaveAttribute("src", "blob:img-mock");
    expect(screen.queryByText(/保存/)).toBeNull();
    expect(screen.queryByLabelText("code-editor-stub")).toBeNull();
    expect(screen.queryByText(/12 字符/)).toBeNull();
  });

  it("纯文本切换按钮: textarea 模式 + 编辑触发 setEditingContent; 切回 CodeMirror", async () => {
    resetFs({
      supported: true,
      rootHandle: { name: "proj" },
      selectedEntry: ENTRY({}),
      editingContent: "abc",
    });
    renderPanel();
    await switchTab("编辑器");
    // 默认 CodeEditor
    expect(screen.getByLabelText("code-editor-stub")).toBeInTheDocument();
    expect(screen.getByTestId("code-editor-filename")).toHaveTextContent("app.ts");
    // 切到纯文本
    fireEvent.click(screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-code-xml"))!);
    const ta = screen.getByRole("textbox") as HTMLTextAreaElement;
    expect(ta.value).toBe("abc");
    fireEvent.change(ta, { target: { value: "abcd" } });
    expect(fns.setEditingContent).toHaveBeenCalledWith("abcd");
    // 切回 CodeMirror
    fireEvent.click(screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-code-xml"))!);
    expect(screen.getByLabelText("code-editor-stub")).toBeInTheDocument();
  });

  it("Ctrl+S 快捷键: editor Tab + dirty → saveFile; 非 dirty / 非 editor Tab → 不调用", async () => {
    resetFs({
      supported: true,
      rootHandle: { name: "proj" },
      selectedEntry: ENTRY({}),
      editingContent: "x",
      editingDirty: true,
    });
    renderPanel();
    await switchTab("编辑器");
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    expect(fns.saveFile).toHaveBeenCalledTimes(1);
    cleanup();
    // 非 dirty
    resetFs({
      supported: true,
      rootHandle: { name: "proj" },
      selectedEntry: ENTRY({}),
      editingContent: "x",
      editingDirty: false,
    });
    renderPanel();
    await switchTab("编辑器");
    fireEvent.keyDown(window, { key: "s", metaKey: true });
    expect(fns.saveFile).toHaveBeenCalledTimes(0); // resetFs 已清 mock; 非 dirty → 不触发
    cleanup();
    // browser Tab 下 ctrl+s 不触发
    resetFs({ supported: true, rootHandle: { name: "proj" }, selectedEntry: ENTRY({}), editingContent: "x", editingDirty: true });
    renderPanel();
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    expect(fns.saveFile).toHaveBeenCalledTimes(0); // browser Tab → 不触发
  });
});

describe("HostFileManager — 版本历史 Tab", () => {
  it("空态 (无选中: 显示全部版本数)", async () => {
    resetFs({ versions: [] });
    renderPanel();
    await switchTab("版本历史");
    expect(screen.getAllByText("版本历史").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/全部 0 个快照/)).toBeInTheDocument();
    expect(screen.getByText(/编辑并保存文件后，自动生成版本快照/)).toBeInTheDocument();
  });

  it("无选中 → 显示全部 versions; 有选中 → currentFileVersions + 文件名标题", async () => {
    resetFs({
      versions: [
        { id: "v-1", label: "v1 · 10:00", fileName: "a.ts", filePath: "proj/a.ts", size: 100, savedAt: 1730000000000, content: "old" },
        { id: "v-2", label: "v2 · 11:00", fileName: "b.ts", filePath: "proj/b.ts", size: 200, savedAt: 1730000000001, content: "old2" },
      ],
    });
    renderPanel();
    await switchTab("版本历史");
    expect(screen.getByText(/全部 2 个快照/)).toBeInTheDocument();
    expect(screen.getByText("v1 · 10:00")).toBeInTheDocument();
    expect(screen.getByText("v2 · 11:00")).toBeInTheDocument();
    expect(screen.getByText(/100 B/)).toBeInTheDocument();
    cleanup();
    resetFs({
      rootHandle: { name: "proj" },
      selectedEntry: ENTRY({ name: "a.ts", path: "proj/a.ts" }),
      versions: [
        { id: "v-1", label: "v1 · 10:00", fileName: "a.ts", filePath: "proj/a.ts", size: 100, savedAt: 1730000000000, content: "old" },
        { id: "v-2", fileName: "b.ts", filePath: "proj/b.ts", size: 200, savedAt: 1730000000001, content: "old2" },
      ],
      currentFileVersions: [
        { id: "v-1", label: "v1 · 10:00", fileName: "a.ts", filePath: "proj/a.ts", size: 100, savedAt: 1730000000000, content: "old" },
      ],
    });
    renderPanel();
    await switchTab("版本历史");
    expect(screen.getByText("a.ts · 版本历史")).toBeInTheDocument();
    expect(screen.getByText(/1 个快照/)).toBeInTheDocument();
    expect(screen.queryByText("v2 · 11:00")).toBeNull();
    // 无 label → 显示 id
    // (v-1 有 label; 无 label 情况由 v-2 被过滤, 单独验证 restore)
    fireEvent.click(screen.getByText("恢复"));
    expect(fns.restoreVersion).toHaveBeenCalledWith(expect.objectContaining({ id: "v-1" }));
    fireEvent.click(screen.getByText("删除"));
    expect(fns.deleteVersion).toHaveBeenCalledWith("v-1");
  });
});

describe("HostFileManager — 最近文件 Tab", () => {
  it("空态", async () => {
    renderPanel();
    await switchTab("最近文件");
    expect(screen.getByText("最近访问的文件")).toBeInTheDocument();
    expect(screen.getByText("0 条记录")).toBeInTheDocument();
    expect(screen.getByText("打开文件后自动记录")).toBeInTheDocument();
  });

  it("列表渲染 (名称/路径/大小/时间)", async () => {
    resetFs({
      recentFiles: [
        { id: "rf-1", name: "a.ts", path: "proj/a.ts", size: 1024, accessedAt: 1730000000000 },
        { id: "rf-2", name: "b.log", path: "proj/b.log", size: null, accessedAt: 1730000000001 },
      ],
    });
    renderPanel();
    await switchTab("最近文件");
    expect(screen.getByText("2 条记录")).toBeInTheDocument();
    expect(screen.getByText("a.ts")).toBeInTheDocument();
    expect(screen.getByText(/proj\/b\.log/)).toBeInTheDocument(); // 无 size → 无大小段
    expect(screen.getByText(/1\.0 KB/)).toBeInTheDocument();
  });
});
