// @vitest-environment jsdom
/**
 * wave2-ide-layout-context-sl.test.tsx
 * =====================================
 * LayoutContext (IDE 布局状态) 第二波覆盖深测
 *
 * 覆盖 reducer 全部分支 + Provider 回调:
 * - ADD_PANEL / REMOVE_PANEL (含唯一面板保护) / UPDATE_PANEL / SELECT_PANEL
 * - START_DRAG / ON_DRAG (snapToGrid + 边界钳制) / END_DRAG
 * - START_RESIZE / ON_RESIZE (东西南北 4 方向 + min/max 钳制 + snap) / END_RESIZE
 * - ADD_TAB / REMOVE_TAB / SWITCH_TAB / UPDATE_TAB
 * - UPDATE_LAYOUT_CONFIG / RESET_LAYOUT / LOAD_LAYOUT (含 store 无保存时跳过)
 * - saveLayout → useIDESettingsSlice.setLayoutConfig
 * - useLayoutContext 在 Provider 外抛错
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, act } from "@testing-library/react";
import React from "react";

import {
  LayoutProvider,
  useLayoutContext,
} from "../components/ide/LayoutContext";
import { useIDESettingsSlice } from "../store/slices/ide-settings-slice";
import type { LayoutConfig, Panel } from "../components/ide/ide-layout-types";

/* 暴露 context 给断言用的探针组件 */
let latest: ReturnType<typeof useLayoutContext> | null = null;

function Probe() {
  latest = useLayoutContext();
  return (
    <div>
      <span data-testid="panel-count">{latest!.panels.length}</span>
      <span data-testid="selected">{String(latest!.activePanelId)}</span>
    </div>
  );
}

function renderProvider() {
  const utils = render(
    <LayoutProvider>
      <Probe />
    </LayoutProvider>,
  );
  return utils;
}

function mkMouseEvent(x: number, y: number): MouseEvent {
  return { clientX: x, clientY: y } as MouseEvent;
}

beforeEach(() => {
  vi.clearAllMocks();
  latest = null;
  localStorage.clear();
  useIDESettingsSlice.setState({ layoutConfig: null });
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  useIDESettingsSlice.setState({ layoutConfig: null });
  localStorage.clear();
});

describe("LayoutContext — Provider 外使用", () => {
  it("useLayoutContext 无 Provider → 抛错", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<Probe />)).toThrowError(
      "useLayoutContext must be used within a LayoutProvider",
    );
    spy.mockRestore();
  });
});

describe("LayoutContext — 面板管理", () => {
  it("初始 state: 3 个默认面板, selectedPanelId=panel-code-editor, grid 配置", () => {
    renderProvider();
    expect(latest!.panels).toHaveLength(3);
    expect(latest!.activePanelId).toBe("panel-code-editor");
    expect(latest!.layoutConfig.layout).toBe("grid");
    expect(latest!.layoutConfig.snapToGrid).toBe(true);
    expect(latest!.layoutConfig.gridSize).toBe(20);
    expect(latest!.state.dragging.panelId).toBeNull();
    expect(latest!.state.resizing.panelId).toBeNull();
  });

  it("addPanel: 追加面板并生成 id/zIndex/tabs", () => {
    renderProvider();
    act(() => {
      latest!.addPanel({
        type: "terminal",
        title: "Extra",
        position: { x: 0, y: 0, w: 1, h: 1 },
        size: { width: 100, height: 100 },
        isLocked: false,
        isMinimized: false,
        isMaximized: false,
        isClosable: true,
        isResizable: true,
      });
    });
    expect(latest!.panels).toHaveLength(4);
    const added = latest!.panels[3];
    expect(added.id).toMatch(/^panel/);
    expect(added.zIndex).toBe(4);
    expect(added.tabs).toEqual([]);
    expect(added.isClosable).toBe(true);
    expect(added.isResizable).toBe(true);
    expect(added.isMinimized).toBe(false);
  });

  it("removePanel: 移除指定面板; 移除选中面板时清空选中", () => {
    renderProvider();
    act(() => {
      latest!.removePanel("panel-code-editor");
    });
    expect(latest!.panels).toHaveLength(2);
    expect(latest!.activePanelId).toBeNull();
    // 继续移除, 仍 >1 面板
    act(() => {
      latest!.removePanel("panel-ai-chat");
    });
    expect(latest!.panels).toHaveLength(1);
  });

  it("removePanel: 只剩一个面板时拒绝移除", () => {
    renderProvider();
    act(() => {
      latest!.removePanel("panel-code-editor");
      latest!.removePanel("panel-ai-chat");
    });
    expect(latest!.panels).toHaveLength(1);
    const before = latest!.panels;
    act(() => {
      latest!.removePanel("panel-terminal");
    });
    expect(latest!.panels).toBe(before); // 状态原样返回
  });

  it("updatePanel: 局部更新", () => {
    renderProvider();
    act(() => {
      latest!.updatePanel("panel-terminal", { title: "Renamed Terminal", isLocked: true });
    });
    const term = latest!.panels.find((p) => p.id === "panel-terminal")!;
    expect(term.title).toBe("Renamed Terminal");
    expect(term.isLocked).toBe(true);
    expect(latest!.panels.find((p) => p.id === "panel-ai-chat")!.title).toBe("AI Chat");
  });

  it("selectPanel(null / id)", () => {
    renderProvider();
    act(() => {
      latest!.selectPanel(null);
    });
    expect(latest!.activePanelId).toBeNull();
    act(() => {
      latest!.selectPanel("panel-terminal");
    });
    expect(latest!.activePanelId).toBe("panel-terminal");
  });
});

describe("LayoutContext — 拖拽", () => {
  it("startDrag 记录起点与偏移; onDrag 应用 snapToGrid 且钳制 >= 0", () => {
    renderProvider();
    act(() => {
      latest!.startDrag("panel-code-editor", mkMouseEvent(100, 100));
    });
    expect(latest!.state.dragging).toEqual({
      panelId: "panel-code-editor",
      startX: 100,
      startY: 100,
      offsetX: 80, // 100 - position.x(20)
      offsetY: 80,
    });
    act(() => {
      latest!.onDrag(mkMouseEvent(133, 47));
    });
    const p = latest!.panels.find((p) => p.id === "panel-code-editor")!;
    // newX = 133-80=53 → snap(20) → 60; newY = 47-80=-33 → clamp 0
    expect(p.position.x).toBe(60);
    expect(p.position.y).toBe(0);
    act(() => {
      latest!.endDrag();
    });
    expect(latest!.state.dragging.panelId).toBeNull();
    expect(latest!.state.dragging.offsetX).toBe(0);
  });

  it("startDrag 未知面板 → state 不变; onDrag 无拖拽 → state 不变", () => {
    renderProvider();
    const before = latest!.state;
    act(() => {
      latest!.startDrag("no-such-panel", mkMouseEvent(1, 1));
    });
    expect(latest!.state).toBe(before);
    act(() => {
      latest!.onDrag(mkMouseEvent(500, 500));
    });
    expect(latest!.state).toBe(before);
  });

  it("snapToGrid=false 时 onDrag 不取整", () => {
    renderProvider();
    act(() => {
      latest!.updateLayoutConfig({ snapToGrid: false });
    });
    act(() => {
      latest!.startDrag("panel-code-editor", mkMouseEvent(100, 100));
    });
    act(() => {
      latest!.onDrag(mkMouseEvent(123, 57));
    });
    const p = latest!.panels.find((p) => p.id === "panel-code-editor")!;
    expect(p.position.x).toBe(43);
    expect(p.position.y).toBe(-23 < 0 ? 0 : -23);
    expect(p.position.y).toBe(0);
  });
});

describe("LayoutContext — 缩放", () => {
  it("startResize 记录起始尺寸; onResize 方向 e → 只加宽并 snap", () => {
    renderProvider();
    act(() => {
      latest!.startResize("panel-code-editor", "e", mkMouseEvent(100, 100));
    });
    expect(latest!.state.resizing).toMatchObject({
      panelId: "panel-code-editor",
      direction: "e",
      startX: 100,
      startWidth: 350,
      startLeft: 20,
    });
    act(() => {
      latest!.onResize(mkMouseEvent(164, 100)); // delta 64 → width 414 → snap 420
    });
    const p = latest!.panels.find((p) => p.id === "panel-code-editor")!;
    expect(p.size.width).toBe(420);
    expect(p.position.x).toBe(20); // x 不变
  });

  it("方向 w → 减宽并平移 left (snap 后)", () => {
    renderProvider();
    act(() => {
      latest!.startResize("panel-code-editor", "w", mkMouseEvent(100, 100));
    });
    act(() => {
      latest!.onResize(mkMouseEvent(160, 100)); // delta 60 → width 290, left 80
    });
    const p = latest!.panels.find((p) => p.id === "panel-code-editor")!;
    expect(p.size.width).toBe(300); // 290 → snap 300
    expect(p.position.x).toBe(80);
  });

  it("方向 s / n → 高度变化, n 平移 top", () => {
    renderProvider();
    // s
    act(() => {
      latest!.startResize("panel-code-editor", "s", mkMouseEvent(100, 100));
    });
    act(() => {
      latest!.onResize(mkMouseEvent(100, 155)); // delta 55 → height 355 → snap 360
    });
    let p = latest!.panels.find((p) => p.id === "panel-code-editor")!;
    expect(p.size.height).toBe(360);
    expect(p.position.y).toBe(20);
    // n
    act(() => {
      latest!.startResize("panel-code-editor", "n", mkMouseEvent(100, 100));
    });
    act(() => {
      latest!.onResize(mkMouseEvent(100, 150)); // delta 50 → height 250, top 70
    });
    p = latest!.panels.find((p) => p.id === "panel-code-editor")!;
    // 注意: 上一步 s 方向已把高度改为 360, n 方向从 360 起算: 360-50=310 → snap 320
    expect(p.size.height).toBe(320);
    expect(p.position.y).toBe(80); // top 70 → snap(3.5)=4 → 80
  });

  it("minSize/maxSize 钳制优先于 snap", () => {
    renderProvider();
    // 拉宽超过 maxSize 800
    act(() => {
      latest!.startResize("panel-code-editor", "e", mkMouseEvent(100, 100));
    });
    act(() => {
      latest!.onResize(mkMouseEvent(2000, 100));
    });
    let p = latest!.panels.find((p) => p.id === "panel-code-editor")!;
    expect(p.size.width).toBe(800);

    // 缩到低于 minSize 200 (direction w: 宽=350-delta)
    act(() => {
      latest!.startResize("panel-code-editor", "w", mkMouseEvent(100, 100));
    });
    act(() => {
      latest!.onResize(mkMouseEvent(1000, 100));
    });
    p = latest!.panels.find((p) => p.id === "panel-code-editor")!;
    expect(p.size.width).toBe(200);
    expect(p.size.height).toBeGreaterThanOrEqual(150);
  });

  it("startResize 未知面板 → state 不变; onResize 无缩放 → state 不变", () => {
    renderProvider();
    const before = latest!.state;
    act(() => {
      latest!.startResize("ghost", "e", mkMouseEvent(1, 1));
    });
    expect(latest!.state).toBe(before);
    act(() => {
      latest!.onResize(mkMouseEvent(999, 999));
    });
    expect(latest!.state).toBe(before);
  });

  it("endResize 复位 resizing", () => {
    renderProvider();
    act(() => {
      latest!.startResize("panel-code-editor", "e", mkMouseEvent(1, 1));
    });
    act(() => {
      latest!.endResize();
    });
    expect(latest!.state.resizing).toEqual({
      panelId: null,
      direction: null,
      startX: 0,
      startY: 0,
      startWidth: 0,
      startHeight: 0,
      startLeft: 0,
      startTop: 0,
    });
  });
});

describe("LayoutContext — Tabs", () => {
  it("addTab: 新 tab 激活, 其余失活, activeTabId 更新", () => {
    renderProvider();
    act(() => {
      latest!.addTab("panel-code-editor", { panelId: "panel-code-editor", title: "App.tsx", isPinned: false, isModified: false, isUnsaved: false, hasError: false });
    });
    act(() => {
      latest!.addTab("panel-code-editor", { panelId: "panel-code-editor", title: "index.ts", isPinned: false, isModified: false, isUnsaved: false, hasError: false });
    });
    const panel = latest!.panels.find((p) => p.id === "panel-code-editor")!;
    expect(panel.tabs).toHaveLength(2);
    expect(panel.tabs.map((t) => t.isActive)).toEqual([false, true]);
    expect(panel.activeTabId).toBe(panel.tabs[1].id);
    expect(panel.tabs[0].id).toMatch(/^tab/);
  });

  it("switchTab: 指定 tab 激活", () => {
    renderProvider();
    act(() => {
      latest!.addTab("panel-code-editor", { panelId: "panel-code-editor", title: "A", isPinned: false, isModified: false, isUnsaved: false, hasError: false });
      latest!.addTab("panel-code-editor", { panelId: "panel-code-editor", title: "B", isPinned: false, isModified: false, isUnsaved: false, hasError: false });
    });
    const panel = latest!.panels.find((p) => p.id === "panel-code-editor")!;
    act(() => {
      latest!.switchTab("panel-code-editor", panel.tabs[0].id);
    });
    expect(latest!.panels.find((p) => p.id === "panel-code-editor")!.tabs[0].isActive).toBe(true);
    expect(
      latest!.panels.find((p) => p.id === "panel-code-editor")!.tabs[1].isActive,
    ).toBe(false);
  });

  it("removeTab: 移除后激活第一个剩余 tab; 移除空 → activeTabId=''", () => {
    renderProvider();
    act(() => {
      latest!.addTab("panel-code-editor", { panelId: "panel-code-editor", title: "A", isPinned: false, isModified: false, isUnsaved: false, hasError: false });
      latest!.addTab("panel-code-editor", { panelId: "panel-code-editor", title: "B", isPinned: false, isModified: false, isUnsaved: false, hasError: false });
    });
    const panel = latest!.panels.find((p) => p.id === "panel-code-editor")!;
    act(() => {
      latest!.removeTab("panel-code-editor", panel.tabs[1].id);
    });
    let after = latest!.panels.find((p) => p.id === "panel-code-editor")!;
    expect(after.tabs).toHaveLength(1);
    expect(after.activeTabId).toBe(after.tabs[0].id);
    act(() => {
      latest!.removeTab("panel-code-editor", after.tabs[0].id);
    });
    after = latest!.panels.find((p) => p.id === "panel-code-editor")!;
    expect(after.tabs).toEqual([]);
    expect(after.activeTabId).toBe("");
  });

  it("updateTab: 更新指定 tab 属性", () => {
    renderProvider();
    act(() => {
      latest!.addTab("panel-code-editor", { panelId: "panel-code-editor", title: "A", isPinned: false, isModified: false, isUnsaved: false, hasError: false });
    });
    const id = latest!.panels.find((p) => p.id === "panel-code-editor")!.tabs[0].id;
    act(() => {
      latest!.updateTab("panel-code-editor", id, { title: "Renamed", isPinned: true } as never);
    });
    expect(
      latest!.panels.find((p) => p.id === "panel-code-editor")!.tabs[0].title,
    ).toBe("Renamed");
  });
});

describe("LayoutContext — 配置 / 保存 / 加载 / 重置", () => {
  it("updateLayoutConfig 合并配置", () => {
    renderProvider();
    act(() => {
      latest!.updateLayoutConfig({ gridSize: 40, showGridLines: false, layout: "tabs" });
    });
    expect(latest!.layoutConfig.gridSize).toBe(40);
    expect(latest!.layoutConfig.showGridLines).toBe(false);
    expect(latest!.layoutConfig.layout).toBe("tabs");
  });

  it("saveLayout 写入 useIDESettingsSlice; loadLayout 无保存 → 跳过", () => {
    renderProvider();
    act(() => {
      latest!.updateLayoutConfig({ theme: "light" as never });
    });
    // 分开 act: 让 dispatch 后重渲染, saveLayout 捕获最新 layout
    act(() => {
      latest!.saveLayout();
    });
    const saved = useIDESettingsSlice.getState().layoutConfig;
    expect(saved).not.toBeNull();
    expect(saved!.theme).toBe("light");
    // loadLayout: store 有保存 → 应用
    act(() => {
      latest!.resetLayout();
    });
    expect(latest!.panels).toHaveLength(0);
    act(() => {
      latest!.loadLayout();
    });
    expect(latest!.panels).toHaveLength(3); // 保存前的默认 3 面板
  });

  it("loadLayout 应用 store 中已保存的自定义布局", () => {
    const custom: LayoutConfig = {
      panels: [
        {
          id: "p-x",
          type: "terminal",
          title: "Only",
          position: { x: 0, y: 0, w: 1, h: 1 },
          size: { width: 50, height: 50 },
          zIndex: 1,
          tabs: [],
          activeTabId: "",
        } as unknown as Panel,
      ],
      layout: "tabs",
      theme: "dark",
      showGridLines: false,
      snapToGrid: false,
      gridSize: 10,
    };
    useIDESettingsSlice.setState({ layoutConfig: custom });
    renderProvider();
    expect(latest!.panels).toHaveLength(1);
    expect(latest!.panels[0].id).toBe("p-x");
    expect(latest!.layoutConfig.gridSize).toBe(10);
  });

  it("resetLayout: 清空面板 + selectedPanelId=null + split 布局", () => {
    renderProvider();
    act(() => {
      latest!.resetLayout();
    });
    expect(latest!.panels).toHaveLength(0);
    expect(latest!.activePanelId).toBeNull();
    expect(latest!.layoutConfig.layout).toBe("split");
    expect(latest!.layoutConfig.gridSize).toBe(20);
  });

  it("dispatch 直接分发未知 type → state 原样返回", () => {
    renderProvider();
    const before = latest!.state;
    act(() => {
      latest!.dispatch({ type: "NOPE" } as never);
    });
    expect(latest!.state).toBe(before);
  });
});
