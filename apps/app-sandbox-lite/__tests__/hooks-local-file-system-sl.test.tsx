// @vitest-environment jsdom
/**
 * hooks-local-file-system-sl.test.tsx
 * ====================================
 * useLocalFileSystem 分支/语句覆盖深测 (sl = sandbox-lite)
 *
 * 覆盖范围:
 * - localStorage 持久化: 首次初始化默认树 / 已存树加载 / 损坏 JSON 回退默认
 * - 文件树 CRUD: addFile(根/子目录/未知父目录) addDirectory renameItem(命中/未命中)
 *   deleteItem deleteBatch resetFileTree exportFileTree importFileTree(合法/裸数组/坏 JSON/非数组)
 * - 导航: currentItems / breadcrumbs / navigateTo / selectFile(文件 vs 目录) / goUp(根与非根)
 * - 日志: 级别过滤 / 来源过滤 / 搜索(消息+来源) / logSources 去重
 * - 报告: generateReport (json/markdown/csv 三格式, isGenerating, filename/size)
 * - 文件内容: getFileContent(localStorage 命中/未命中→按扩展名生成/未知 id)
 *   saveFileContent(写入 localStorage + 更新 size/modifiedAt)
 * - 快捷操作: downloadLogs / executeBackup / clearCache / formatSize
 *
 * TODO(defect) 备注: addFile 中 `findItem(tree, "")` 恒为 null 的死代码
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, cleanup } from "@testing-library/react";

const { mockToast } = vi.hoisted(() => ({
  mockToast: {
    success: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("sonner", () => ({ toast: mockToast }));

import { useLocalFileSystem } from "../hooks/useLocalFileSystem";

const ROOT = "~/.yyc3-cloudpivot";

describe("useLocalFileSystem (sl 深测)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const findInTree = (tree: ReturnType<typeof useLocalFileSystem>["fileTree"], id: string) => {
    const walk = (items: any[]): any =>
      items.find((i) => i.id === id) ??
      items.map((i) => (i.children ? walk(i.children) : null)).find(Boolean) ??
      null;
    return walk(tree);
  };

  // ----------------------------------------------------------
  // 持久化初始化
  // ----------------------------------------------------------
  describe("持久化初始化", () => {
    it("首次初始化: 默认树写入 localStorage", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      expect(result.current.fileTree.length).toBeGreaterThanOrEqual(4);
      const raw = window.localStorage.getItem("yyc3_file_tree");
      expect(raw).toBeTruthy();
      expect(JSON.parse(raw!).length).toBe(result.current.fileTree.length);
    });

    it("已有持久化树: 以 localStorage 为准", () => {
      window.localStorage.setItem("yyc3_file_tree", JSON.stringify([
        { id: "custom-1", name: "custom", type: "directory", path: `${ROOT}/custom`, modifiedAt: 1, children: [] },
      ]));
      const { result } = renderHook(() => useLocalFileSystem());
      expect(result.current.fileTree).toHaveLength(1);
      expect(result.current.fileTree[0].id).toBe("custom-1");
    });

    it("损坏 JSON 回退默认树", () => {
      window.localStorage.setItem("yyc3_file_tree", "{broken json");
      const { result } = renderHook(() => useLocalFileSystem());
      expect(result.current.fileTree.length).toBeGreaterThanOrEqual(4);
      // 回退后重写默认树
      expect(() => JSON.parse(window.localStorage.getItem("yyc3_file_tree")!)).not.toThrow();
    });
  });

  // ----------------------------------------------------------
  // CRUD
  // ----------------------------------------------------------
  describe("文件树 CRUD", () => {
    it("addFile 在根路径创建文件", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      let created: any;
      act(() => {
        created = result.current.addFile(ROOT, "readme.md");
      });
      expect(created.type).toBe("file");
      expect(created.path).toBe(`${ROOT}/readme.md`);
      expect(created.extension).toBe("md");
      expect(result.current.fileTree.some((f) => f.id === created.id)).toBe(true);
      // 已持久化
      expect(window.localStorage.getItem("yyc3_file_tree")).toContain("readme.md");
      expect(mockToast.success).toHaveBeenCalledWith("文件已创建: readme.md");
    });

    it("TODO(defect): 同一 tick 连续调用 addFile/addDirectory 丢失先前的写入", () => {
      // TODO(defect) hooks/useLocalFileSystem.ts:267-309 (addFile), 312-347 (addDirectory),
      // 350-367 (renameItem), 370-378 (deleteItem) — 均基于闭包中的 fileTree 快照
      // `JSON.parse(JSON.stringify(fileTree))` 生成新树再 persistTree,
      // 同一渲染周期内连续调用时所有调用读到同一份旧快照, 最后一次写入覆盖之前的写入 (丢失更新)。
      // 按真实行为断言 (正常逐次调用不受影响, 仅同 tick 批量调用受影响):
      const { result } = renderHook(() => useLocalFileSystem());
      act(() => {
        result.current.addFile(ROOT, "a.txt");
        result.current.addFile(ROOT, "b.txt");
        result.current.addFile(ROOT, "c.txt");
      });
      const names = result.current.fileTree.filter((f) => f.type === "file").map((f) => f.name);
      expect(names).toEqual(["c.txt"]);
    });

    it("addFile 在子目录创建文件", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      act(() => {
        result.current.addFile(`${ROOT}/configs`, "extra.json");
      });
      const configs = result.current.fileTree.find((f) => f.name === "configs");
      expect(configs?.children?.some((c) => c.name === "extra.json")).toBe(true);
    });

    it("addFile 未知父目录: 按真实行为回落到根 (无报错)", () => {
      // TODO(defect) hooks/useLocalFileSystem.ts:267-307 — addFile 传入不存在的父目录时
      // findByPath 返回 null, 文件被静默追加到根目录而非报错; 且函数开头
      // `findItem(tree, "")` 恒为 null, parent 变量为死代码。按真实行为断言:
      const { result } = renderHook(() => useLocalFileSystem());
      const before = result.current.fileTree.length;
      act(() => {
        result.current.addFile(`${ROOT}/not-exist-dir`, "orphan.txt");
      });
      expect(result.current.fileTree).toHaveLength(before + 1);
      expect(result.current.fileTree[result.current.fileTree.length - 1].name).toBe("orphan.txt");
      expect(mockToast.success).toHaveBeenCalled();
    });

    it("addFile 无扩展名: extension 取 name.split 末段", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      let created: any;
      act(() => {
        created = result.current.addFile(ROOT, "Dockerfile");
      });
      expect(created.extension).toBe("Dockerfile");
      act(() => {
        created = result.current.addFile(ROOT, "plain", "txt");
      });
      expect(created.extension).toBe("txt");
    });

    it("addDirectory 在根与子目录创建目录", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      act(() => {
        result.current.addDirectory(ROOT, "newdir");
      });
      expect(result.current.fileTree.some((f) => f.name === "newdir" && f.type === "directory")).toBe(true);
      act(() => {
        result.current.addDirectory(`${ROOT}/configs`, "sub");
      });
      const configs = result.current.fileTree.find((f) => f.name === "configs");
      expect(configs?.children?.some((c) => c.name === "sub")).toBe(true);
      expect(mockToast.success).toHaveBeenCalledWith("目录已创建: sub");
    });

    it("addDirectory 未知父目录回落到根 (真实行为)", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      const before = result.current.fileTree.length;
      act(() => {
        result.current.addDirectory(`${ROOT}/ghost`, "dir-in-void");
      });
      expect(result.current.fileTree).toHaveLength(before + 1);
    });

    it("renameItem 更新 name/path/extension 并持久化", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      let ok = false;
      act(() => {
        ok = result.current.renameItem("f-cfg-patrol", "patrol-v2.json");
      });
      expect(ok).toBe(true);
      const renamed = findInTree(result.current.fileTree, "f-cfg-patrol");
      expect(renamed.name).toBe("patrol-v2.json");
      expect(renamed.path).toBe(`${ROOT}/configs/patrol-v2.json`);
      expect(renamed.extension).toBe("json");
      expect(mockToast.success).toHaveBeenCalledWith("已重命名为: patrol-v2.json");
    });

    it("renameItem 目录: 不更新 extension", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      act(() => {
        result.current.renameItem("d-cache", "cache-v2");
      });
      const renamed = findInTree(result.current.fileTree, "d-cache");
      expect(renamed.name).toBe("cache-v2");
      expect(renamed.path).toBe(`${ROOT}/cache-v2`);
      expect(renamed.extension).toBeUndefined();
    });

    it("renameItem 未知 id 返回 false 且无 toast", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      let ok = true;
      act(() => {
        ok = result.current.renameItem("no-such-id", "x");
      });
      expect(ok).toBe(false);
      expect(mockToast.success).not.toHaveBeenCalled();
    });

    it("deleteItem 删除命中项; 未知 id 返回 false", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      let ok = false;
      act(() => {
        ok = result.current.deleteItem("f-cfg-patrol");
      });
      expect(ok).toBe(true);
      expect(findInTree(result.current.fileTree, "f-cfg-patrol")).toBeNull();
      expect(mockToast.success).toHaveBeenCalledWith("已删除");

      act(() => {
        ok = result.current.deleteItem("no-such-id");
      });
      expect(ok).toBe(false);
    });

    it("deleteItem 删除子树 (目录含 children)", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      act(() => {
        result.current.deleteItem("d-cache");
      });
      expect(findInTree(result.current.fileTree, "d-cache")).toBeNull();
      expect(findInTree(result.current.fileTree, "d-cache-q")).toBeNull();
    });

    it("deleteBatch 统计删除数量, 未知 id 不计入", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      let count = 0;
      act(() => {
        count = result.current.deleteBatch(["f-cfg-patrol", "f-cfg-alerts", "ghost-id"]);
      });
      expect(count).toBe(2);
      expect(mockToast.success).toHaveBeenCalledWith("已删除 2 项");

      act(() => {
        count = result.current.deleteBatch(["ghost-id"]);
      });
      expect(count).toBe(0);
      expect(mockToast.success).toHaveBeenCalledTimes(1);
    });

    it("resetFileTree 恢复默认树", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      act(() => {
        result.current.deleteItem("d-cache");
        result.current.addFile(ROOT, "junk.txt");
      });
      expect(result.current.fileTree.some((f) => f.name === "junk.txt")).toBe(true);
      act(() => {
        result.current.resetFileTree();
      });
      expect(result.current.fileTree.some((f) => f.name === "cache")).toBe(true);
      expect(result.current.fileTree.some((f) => f.name === "junk.txt")).toBe(false);
      expect(mockToast.info).toHaveBeenCalledWith("文件树已重置为默认状态");
    });

    it("exportFileTree → importFileTree 往返", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      act(() => {
        result.current.addFile(ROOT, "to-export.txt");
      });
      const json = result.current.exportFileTree();
      const parsed = JSON.parse(json);
      expect(parsed._type).toBe("file-tree");
      expect(parsed.tree.some((f: any) => f.name === "to-export.txt")).toBe(true);

      // 清空后再导入
      act(() => {
        result.current.importFileTree(JSON.stringify({ tree: [{ id: "only", name: "only", type: "directory", path: "x", modifiedAt: 1 }] }));
      });
      expect(result.current.fileTree).toHaveLength(1);
      act(() => {
        const ok = result.current.importFileTree(json);
        expect(ok).toBe(true);
      });
      expect(result.current.fileTree.some((f) => f.name === "to-export.txt")).toBe(true);
      expect(mockToast.success).toHaveBeenCalledWith("文件树已导入");
    });

    it("importFileTree 接受裸数组", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      let ok = false;
      act(() => {
        ok = result.current.importFileTree(JSON.stringify([{ id: "a", name: "a", type: "file", path: "p", modifiedAt: 1 }]));
      });
      expect(ok).toBe(true);
      expect(result.current.fileTree).toHaveLength(1);
    });

    it("importFileTree 坏 JSON / 非数组结构返回 false", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      let ok = true;
      act(() => {
        ok = result.current.importFileTree("not json{{{");
      });
      expect(ok).toBe(false);
      expect(mockToast.error).toHaveBeenCalledWith("导入失败: JSON 格式错误");
      act(() => {
        ok = result.current.importFileTree(JSON.stringify({ foo: "bar" }));
      });
      expect(ok).toBe(false);
      expect(mockToast.error).toHaveBeenCalledTimes(2);
    });
  });

  // ----------------------------------------------------------
  // 导航
  // ----------------------------------------------------------
  describe("导航", () => {
    it("currentItems 默认显示根目录内容", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      expect(result.current.currentItems).toEqual(result.current.fileTree);
    });

    it("navigateTo 进入子目录, currentItems 为其 children", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      act(() => {
        result.current.navigateTo(`${ROOT}/configs`);
      });
      expect(result.current.currentItems.map((i) => i.name)).toEqual(["patrol.json", "alerts.json", "templates.json"]);
      expect(result.current.selectedFile).toBeNull();
    });

    it("未知路径 → currentItems 为空数组", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      act(() => {
        result.current.navigateTo(`${ROOT}/void`);
      });
      expect(result.current.currentItems).toEqual([]);
    });

    it("breadcrumbs 逐级累积", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      act(() => {
        result.current.navigateTo(`${ROOT}/logs/node`);
      });
      const crumbs = result.current.breadcrumbs;
      expect(crumbs).toHaveLength(3);
      expect(crumbs[0]).toEqual({ label: ROOT, path: ROOT });
      expect(crumbs[1]).toEqual({ label: "logs", path: `${ROOT}/logs` });
      expect(crumbs[2]).toEqual({ label: "node", path: `${ROOT}/logs/node` });
    });

    it("selectFile: 文件 → 选中; 目录 → 导航进入", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      const file = result.current.fileTree.find((f) => f.name === "configs")!.children![0];
      act(() => {
        result.current.selectFile(file);
      });
      expect(result.current.selectedFile?.id).toBe(file.id);

      const dir = result.current.fileTree.find((f) => f.name === "configs")!;
      act(() => {
        result.current.selectFile(dir);
      });
      expect(result.current.currentPath).toBe(`${ROOT}/configs`);
      expect(result.current.selectedFile).toBeNull();
    });

    it("goUp: 根目录时无操作, 子目录时回上级", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      act(() => {
        result.current.goUp();
      });
      expect(result.current.currentPath).toBe(ROOT);

      act(() => {
        result.current.navigateTo(`${ROOT}/logs/node`);
      });
      act(() => {
        result.current.goUp();
      });
      expect(result.current.currentPath).toBe(`${ROOT}/logs`);
      expect(result.current.selectedFile).toBeNull();
    });

    it("formatSize: null / B / KB / MB", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      expect(result.current.formatSize(undefined)).toBe("--");
      expect(result.current.formatSize(null as unknown as number)).toBe("--");
      expect(result.current.formatSize(512)).toBe("512B");
      expect(result.current.formatSize(2048)).toBe("2.0KB");
      expect(result.current.formatSize(3 * 1048576)).toBe("3.0MB");
    });
  });

  // ----------------------------------------------------------
  // 日志
  // ----------------------------------------------------------
  describe("日志", () => {
    it("生成 50 条 mock 日志, logSources 去重", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      expect(result.current.allLogs).toHaveLength(50);
      const sources = new Set(result.current.allLogs.map((l) => l.source));
      expect(result.current.logSources.length).toBe(sources.size);
      expect(result.current.logSources.length).toBeGreaterThan(0);
    });

    it("级别过滤 all → 单一级别", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      expect(result.current.logs).toHaveLength(50);
      act(() => {
        result.current.setLogLevelFilter("error");
      });
      expect(result.current.logs.every((l) => l.level === "error")).toBe(true);
      expect(result.current.logs.length).toBeGreaterThan(0);
      act(() => {
        result.current.setLogLevelFilter("all");
      });
      expect(result.current.logs).toHaveLength(50);
    });

    it("来源过滤", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      const source = result.current.logSources[0];
      act(() => {
        result.current.setLogSourceFilter(source);
      });
      expect(result.current.logs.every((l) => l.source === source)).toBe(true);
      act(() => {
        result.current.setLogSourceFilter("all");
      });
      expect(result.current.logs).toHaveLength(50);
    });

    it("搜索: 命中消息或来源 (大小写不敏感)", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      const sample = result.current.allLogs[0];
      act(() => {
        result.current.setLogSearchQuery(sample.source.toUpperCase());
      });
      expect(result.current.logs.every((l) => l.source.toLowerCase().includes(sample.source.toLowerCase()))).toBe(true);
      act(() => {
        result.current.setLogSearchQuery("不存在的关键词xyz");
      });
      expect(result.current.logs).toHaveLength(0);
    });

    it("组合过滤: 级别 + 搜索", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      act(() => {
        result.current.setLogLevelFilter("info");
        result.current.setLogSearchQuery("GPU");
      });
      expect(result.current.logs.every((l) => l.level === "info")).toBe(true);
      expect(result.current.logs.every((l) => l.message.toLowerCase().includes("gpu") || l.source.toLowerCase().includes("gpu"))).toBe(true);
    });
  });

  // ----------------------------------------------------------
  // 报告
  // ----------------------------------------------------------
  describe("报告生成", () => {
    const baseConfig = {
      type: "performance" as const,
      format: "json" as const,
      dateRange: "today" as const,
      includeCharts: false,
      includeRawData: false,
    };

    it("json 格式: 生成预览与元数据", async () => {
      vi.useFakeTimers();
      const { result } = renderHook(() => useLocalFileSystem());
      let promise!: Promise<any>;
      await act(async () => {
        promise = result.current.generateReport(baseConfig);
        await Promise.resolve();
      });
      expect(result.current.isGenerating).toBe(true);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3200);
        await promise;
      });
      const report = await promise;
      expect(result.current.isGenerating).toBe(false);
      expect(JSON.parse(report.previewContent).report.type).toBe("performance");
      expect(report.filename).toMatch(/^yyc3-performance-\d{4}-\d{2}-\d{2}\.json$/);
      expect(report.size).toBeGreaterThan(0);
      expect(result.current.reports[0].id).toBe(report.id);
      expect(mockToast.success).toHaveBeenCalledWith("性能报告已生成");
    });

    it("markdown 格式", async () => {
      vi.useFakeTimers();
      const { result } = renderHook(() => useLocalFileSystem());
      let report: any;
      await act(async () => {
        const p = result.current.generateReport({ ...baseConfig, format: "markdown", type: "health" });
        await vi.advanceTimersByTimeAsync(3200);
        report = await p;
      });
      expect(report.previewContent).toContain("# ");
      expect(report.filename).toMatch(/\.md$/);
      expect(mockToast.success).toHaveBeenCalledWith("健康报告已生成");
    });

    it("csv 格式 (default 分支)", async () => {
      vi.useFakeTimers();
      const { result } = renderHook(() => useLocalFileSystem());
      let report: any;
      await act(async () => {
        const p = result.current.generateReport({ ...baseConfig, format: "csv", type: "security" });
        await vi.advanceTimersByTimeAsync(3200);
        report = await p;
      });
      expect(report.previewContent).toContain("type,dateRange");
      expect(report.filename).toMatch(/\.csv$/);
      expect(mockToast.success).toHaveBeenCalledWith("安全报告已生成");
    });
  });

  // ----------------------------------------------------------
  // 文件内容
  // ----------------------------------------------------------
  describe("文件内容", () => {
    it("getFileContent: json/log/md/csv/未知扩展名 各生成模拟内容", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      const json = JSON.parse(result.current.getFileContent("f-cfg-patrol"));
      expect(json.system).toBe("yyc3-matrix");
      expect(result.current.getFileContent("f-app-log")).toContain("INFO");
      // md/csv: 默认树没有, 借 addFile 构造。
      // 注意: 必须逐个 act — 同一 tick 连续调用 addFile 会因闭包快照互相覆盖 (见缺陷记录)
      let mdFile: any, csvFile: any, otherFile: any;
      act(() => {
        mdFile = result.current.addFile(ROOT, "doc.md");
      });
      act(() => {
        csvFile = result.current.addFile(ROOT, "data.csv");
      });
      act(() => {
        otherFile = result.current.addFile(ROOT, "script.py");
      });
      expect(result.current.getFileContent(mdFile.id)).toContain("# doc.md");
      expect(result.current.getFileContent(csvFile.id)).toContain("node,gpu,mem,temp,status");
      expect(result.current.getFileContent(otherFile.id)).toContain("// script.py");
    });

    it("getFileContent: localStorage 已保存内容优先; 未知 id 返回空串", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      act(() => {
        result.current.saveFileContent("f-cfg-patrol", "my custom content");
      });
      expect(result.current.getFileContent("f-cfg-patrol")).toBe("my custom content");
      expect(result.current.getFileContent("no-such-file-id")).toBe("");
    });

    it("saveFileContent 更新树中 size 与 modifiedAt 并持久化", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      const before = findInTree(result.current.fileTree, "f-cfg-alerts");
      const oldSize = before.size ?? 0;
      act(() => {
        result.current.saveFileContent("f-cfg-alerts", "0123456789");
      });
      const after = findInTree(result.current.fileTree, "f-cfg-alerts");
      expect(after.size).toBe(10);
      expect(after.size).not.toBe(oldSize);
      expect(after.modifiedAt).toBeGreaterThanOrEqual(before.modifiedAt);
      expect(window.localStorage.getItem("yyc3_file_contents")).toContain("0123456789");
      expect(mockToast.success).toHaveBeenCalledWith("文件已保存");
    });

    it("saveFileContent 未知 id: 内容仍写入 localStorage, 树不变", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      act(() => {
        result.current.saveFileContent("ghost-id", "hello");
      });
      expect(JSON.parse(window.localStorage.getItem("yyc3_file_contents")!)["ghost-id"]).toBe("hello");
      expect(mockToast.success).toHaveBeenCalledWith("文件已保存");
    });
  });

  // ----------------------------------------------------------
  // 快捷操作
  // ----------------------------------------------------------
  describe("快捷操作", () => {
    it("downloadLogs 弹 toast", () => {
      const { result } = renderHook(() => useLocalFileSystem());
      act(() => {
        result.current.downloadLogs();
      });
      expect(mockToast.success).toHaveBeenCalledWith("日志已导出到 ~/.yyc3-cloudpivot/logs/export/");
    });

    it("executeBackup 约 2s 后完成", async () => {
      vi.useFakeTimers();
      const { result } = renderHook(() => useLocalFileSystem());
      await act(async () => {
        const p = result.current.executeBackup();
        await vi.advanceTimersByTimeAsync(2100);
        await p;
      });
      expect(mockToast.info).toHaveBeenCalledWith("正在执行备份...");
      expect(mockToast.success).toHaveBeenCalledWith("备份完成: configs/ → backups/config/");
    });

    it("clearCache 约 1s 后完成", async () => {
      vi.useFakeTimers();
      const { result } = renderHook(() => useLocalFileSystem());
      await act(async () => {
        const p = result.current.clearCache();
        await vi.advanceTimersByTimeAsync(1100);
        await p;
      });
      expect(mockToast.success).toHaveBeenCalledWith("缓存已清理 (释放 20.5KB)");
    });
  });
});
