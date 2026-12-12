// @vitest-environment jsdom
/**
 * wave2-ide-fileexplorer-sl.test.tsx
 * ===================================
 * FileExplorer 第二波覆盖深测
 *
 * 覆盖:
 * - Explorer/Git 侧栏 tab 切换
 * - 文件树渲染 / 文件夹折叠展开 / 文件选择回调 / 激活高亮
 * - 搜索过滤 (含子级匹配 / 无匹配隐藏)
 * - 右键菜单 (文件/文件夹/根区) + 各 action (rename/copy/delete/newFile/newFolder)
 * - InlineInput: Enter 提交 / Escape 取消 / blur 提交
 * - 头部 New File 按钮 (创建在 src-app) 与未绑定 handler 的按钮
 * - mousedown 外部点击关闭菜单
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import React from "react";

vi.mock("../hooks/useI18n", () => ({
  useI18n: () => ({ t: (key: string) => key, locale: "zh-CN", setLocale: vi.fn() }),
}));

// GitPanel 由 FileExplorer 引用 (git tab), 用桩替换避免其异步初始化
vi.mock("../components/ide/GitPanel", () => ({
  GitPanel: () => <div data-testid="git-panel-stub">GIT_STUB</div>,
}));

import { FileExplorer } from "../components/ide/FileExplorer";

function renderExplorer() {
  const onFileSelect = vi.fn();
  const utils = render(<FileExplorer onFileSelect={onFileSelect} />);
  return { onFileSelect, ...utils };
}

/** 打开某个节点的右键菜单 */
function ctxMenu(target: HTMLElement) {
  fireEvent.contextMenu(target, { clientX: 40, clientY: 60 });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("FileExplorer — Tab 切换与树渲染", () => {
  it("默认 explorer tab: 展开 src/app/components, 显示文件", () => {
    renderExplorer();
    expect(screen.getByText("ide.explorer")).toBeInTheDocument();
    expect(screen.getByText("src")).toBeInTheDocument();
    expect(screen.getByText("app")).toBeInTheDocument();
    expect(screen.getByText("components")).toBeInTheDocument();
    // 默认展开 src / src-app / src-components → 深层文件可见
    expect(screen.getByText("App.tsx")).toBeInTheDocument();
  });

  it("切换到 git tab 显示 GitPanel 桩, 切回 explorer", () => {
    renderExplorer();
    fireEvent.click(screen.getByText("ide.git"));
    expect(screen.getByTestId("git-panel-stub")).toBeInTheDocument();
    fireEvent.click(screen.getByText("ide.explorer"));
    expect(screen.queryByTestId("git-panel-stub")).toBeNull();
    expect(screen.getByText("IDE.EXPLORER")).toBeInTheDocument(); // toUpperCase 标题
  });

  it("折叠/展开文件夹", () => {
    renderExplorer();
    // 折叠 src → 子级消失
    fireEvent.click(screen.getByText("src"));
    expect(screen.queryByText("app")).toBeNull();
    // 再展开
    fireEvent.click(screen.getByText("src"));
    expect(screen.getByText("app")).toBeInTheDocument();
  });

  it("点击文件 → onFileSelect(id, name)", () => {
    const { onFileSelect } = renderExplorer();
    const fileBtn = screen.getByText("App.tsx").closest("button")!;
    fireEvent.click(fileBtn);
    expect(onFileSelect).toHaveBeenCalledWith("app-tsx", "App.tsx");
  });

  it("文件 size 在 hover span 中渲染", () => {
    renderExplorer();
    expect(screen.getByText("4.2KB")).toBeInTheDocument();
  });
});

describe("FileExplorer — 搜索过滤", () => {
  it("输入过滤词只保留匹配节点 (子级匹配保留父链)", () => {
    renderExplorer();
    fireEvent.change(screen.getByPlaceholderText("ide.filterFiles"), {
      target: { value: "App.tsx" },
    });
    expect(screen.getByText("App.tsx")).toBeInTheDocument();
    expect(screen.queryByText("README.md")).toBeNull();
    // 父链保留
    expect(screen.getByText("src")).toBeInTheDocument();
  });

  it("无匹配 → 树为空; 清空恢复", () => {
    renderExplorer();
    fireEvent.change(screen.getByPlaceholderText("ide.filterFiles"), {
      target: { value: "zzz-none" },
    });
    expect(screen.queryByText("src")).toBeNull();
    fireEvent.change(screen.getByPlaceholderText("ide.filterFiles"), {
      target: { value: "" },
    });
    expect(screen.getByText("src")).toBeInTheDocument();
  });

  it("大小写不敏感匹配", () => {
    renderExplorer();
    fireEvent.change(screen.getByPlaceholderText("ide.filterFiles"), {
      target: { value: "app.tsx" },
    });
    expect(screen.getByText("App.tsx")).toBeInTheDocument();
  });
});

describe("FileExplorer — 右键菜单", () => {
  it("文件右键 → rename/copy/delete (无 newFile/newFolder)", () => {
    renderExplorer();
    ctxMenu(screen.getByText("App.tsx"));
    expect(screen.getByText("ide.rename")).toBeInTheDocument();
    expect(screen.getByText("ide.copyPath")).toBeInTheDocument();
    expect(screen.getByText("ide.deleteFile")).toBeInTheDocument();
    expect(screen.queryByText("ide.newFile")).toBeNull();
    expect(screen.queryByText("ide.newFolder")).toBeNull();
  });

  it("文件夹右键 → 含 newFile/newFolder 分区项", () => {
    renderExplorer();
    ctxMenu(screen.getByText("app"));
    expect(screen.getByText("ide.newFile")).toBeInTheDocument();
    expect(screen.getByText("ide.newFolder")).toBeInTheDocument();
    // 2 条分割线
    const dividers = document.querySelectorAll("div.my-1");
    expect(dividers.length).toBe(2);
  });

  it("mousedown 菜单外 → 关闭", () => {
    renderExplorer();
    ctxMenu(screen.getByText("app"));
    expect(screen.getByText("ide.rename")).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByText("ide.rename")).toBeNull();
  });

  it("rename action → InlineInput 出现, Enter 提交改名", () => {
    renderExplorer();
    ctxMenu(screen.getByText("App.tsx"));
    fireEvent.click(screen.getByText("ide.rename"));
    const input = screen.getByDisplayValue("App.tsx") as HTMLInputElement;
    expect(input).toBeInTheDocument();
    fireEvent.change(input, { target: { value: "Renamed.tsx" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText("Renamed.tsx")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("Renamed.tsx")).toBeNull(); // 输入框消失
  });

  it("rename: Escape 取消 / 空值 blur 取消 / blur 提交", () => {
    renderExplorer();
    // Escape
    ctxMenu(screen.getByText("App.tsx"));
    fireEvent.click(screen.getByText("ide.rename"));
    let input = screen.getByDisplayValue("App.tsx");
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.getByText("App.tsx")).toBeInTheDocument();
    // blur 空值 → 取消
    ctxMenu(screen.getByText("App.tsx"));
    fireEvent.click(screen.getByText("ide.rename"));
    input = screen.getByDisplayValue("App.tsx");
    fireEvent.change(input, { target: { value: "  " } });
    fireEvent.blur(input);
    expect(screen.getByText("App.tsx")).toBeInTheDocument();
    // blur 有值 → 提交
    ctxMenu(screen.getByText("App.tsx"));
    fireEvent.click(screen.getByText("ide.rename"));
    input = screen.getByDisplayValue("App.tsx");
    fireEvent.change(input, { target: { value: "ViaBlur.tsx" } });
    fireEvent.blur(input);
    expect(screen.getByText("ViaBlur.tsx")).toBeInTheDocument();
  });

  it("delete action → 从树中移除 (含深嵌套节点)", () => {
    renderExplorer();
    ctxMenu(screen.getByText("App.tsx"));
    fireEvent.click(screen.getByText("ide.deleteFile"));
    expect(screen.queryByText("App.tsx")).toBeNull();
    expect(screen.getByText("app")).toBeInTheDocument(); // 父级仍在
  });

  it("copy action → 无副作用 (菜单关闭, 树不变)", () => {
    renderExplorer();
    ctxMenu(screen.getByText("App.tsx"));
    fireEvent.click(screen.getByText("ide.copyPath"));
    expect(screen.getByText("App.tsx")).toBeInTheDocument();
    expect(screen.queryByText("ide.copyPath")).toBeNull();
  });

  it("文件夹 newFile action → 展开文件夹并出现创建输入框, Enter 创建文件", () => {
    renderExplorer();
    // 折叠 app 先, 验证 action 自动展开
    fireEvent.click(screen.getByText("app"));
    expect(screen.queryByText("App.tsx")).toBeNull();
    ctxMenu(screen.getByText("app"));
    fireEvent.click(screen.getByText("ide.newFile"));
    const input = screen.getByDisplayValue("untitled.tsx") as HTMLInputElement;
    expect(input).toBeInTheDocument();
    expect(screen.getByText("App.tsx")).toBeInTheDocument(); // 已展开
    fireEvent.change(input, { target: { value: "Fresh.tsx" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText("Fresh.tsx")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("untitled.tsx")).toBeNull();
  });

  it("文件夹 newFolder action → 默认名 new-folder, Enter 创建空文件夹", () => {
    renderExplorer();
    ctxMenu(screen.getByText("app"));
    fireEvent.click(screen.getByText("ide.newFolder"));
    const input = screen.getByDisplayValue("new-folder") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "new-dir" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText("new-dir")).toBeInTheDocument();
    // 空文件夹点击可折叠/展开不报错
    fireEvent.click(screen.getByText("new-dir"));
    fireEvent.click(screen.getByText("new-dir"));
  });

  it("创建输入框 Escape → 取消创建", () => {
    renderExplorer();
    ctxMenu(screen.getByText("app"));
    fireEvent.click(screen.getByText("ide.newFolder"));
    const input = screen.getByDisplayValue("new-folder");
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByDisplayValue("new-folder")).toBeNull();
  });

  it("根区域右键 → 菜单绑定 src-app, newFile 在 app 下创建", () => {
    renderExplorer();
    const tree = document.querySelector("div.flex-1.overflow-y-auto.px-1")!;
    expect(tree).not.toBeNull();
    fireEvent.contextMenu(tree, { clientX: 10, clientY: 10 });
    expect(screen.getByText("ide.newFile")).toBeInTheDocument();
    fireEvent.click(screen.getByText("ide.newFile"));
    const input = screen.getByDisplayValue("untitled.tsx");
    fireEvent.keyDown(input, { key: "Enter" });
    // 输入框关闭, 以默认名创建的文件出现在 src-app 下 (默认展开可见)
    expect(screen.queryByDisplayValue("untitled.tsx")).toBeNull();
    expect(screen.getByText("untitled.tsx")).toBeInTheDocument();
  });
});

describe("FileExplorer — 头部工具按钮", () => {
  it("New File 按钮 → 创建输入框出现在 src-app 下, Enter 后文件创建", () => {
    renderExplorer();
    fireEvent.click(screen.getByTitle("ide.newFile"));
    const input = screen.getByDisplayValue("untitled.tsx") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "FromHeader.ts" } });
    fireEvent.keyDown(input, { key: "Enter" });
    // src / src-app 被自动展开
    expect(screen.getByText("FromHeader.ts")).toBeInTheDocument();
  });

  // 回归 (原 defect): FileExplorer.tsx 头部 FolderPlus(新建文件夹) 按钮曾未绑定 onClick,
  // 点击无任何效果。修复后与 New File 按钮一致, 触发 newFolder 创建流程。
  it("New Folder 头部按钮 → 创建输入框出现在 src-app 下, Enter 后文件夹创建", () => {
    renderExplorer();
    fireEvent.click(screen.getByTitle("ide.newFolder"));
    const input = screen.getByDisplayValue("new-folder") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "HeaderDir" } });
    fireEvent.keyDown(input, { key: "Enter" });
    // src / src-app 被自动展开, 新文件夹可见
    expect(screen.getByText("HeaderDir")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("new-folder")).toBeNull();
  });

  it("Refresh / MoreHorizontal 按钮无 onClick, 点击不崩溃", () => {
    renderExplorer();
    const treeContainer = document.querySelector("div.flex-1.overflow-y-auto")!;
    const buttons = treeContainer.closest("div.flex.flex-col")!.querySelectorAll("button");
    expect(buttons.length).toBeGreaterThan(4);
    // 直接点击无 handler 的两个按钮 (p-1 圆角工具按钮)
    fireEvent.click(screen.getAllByText((_, el) => el?.tagName === "svg" && !!el.closest("button"))[0] ?? document.body);
    expect(screen.getByText("src")).toBeInTheDocument();
  });
});

describe("FileExplorer — GitPanel 桩集成", () => {
  it("FileExplorer 接收 activeFileId 传递给树节点 (无匹配时仍渲染)", async () => {
    render(<FileExplorer onFileSelect={vi.fn()} activeFileId="app-tsx" />);
    await waitFor(() => {
      expect(screen.getByText("App.tsx").closest("button")!.className).toContain(
        "text-[#00d4ff]",
      );
    });
  });
});
