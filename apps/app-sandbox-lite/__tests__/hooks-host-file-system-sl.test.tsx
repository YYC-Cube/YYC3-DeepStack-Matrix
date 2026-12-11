// @vitest-environment jsdom
/**
 * hooks-host-file-system-sl.test.tsx
 * ===================================
 * useHostFileSystem 分支/语句覆盖深测 (sl = sandbox-lite)
 *
 * 覆盖范围:
 * - 工具导出: getExtension / formatSize / getFileTypeInfo / isTextFile / isImageFile
 * - openDirectory: 不支持(后端关闭/命中/失败) / 支持(成功/AbortError/其他错误)
 * - 目录导航: navigateToDir(文件 no-op/目录/错误) / navigateUp(边界/错误)
 *   / navigateToBreadcrumb(0 级/中间级/错误)
 * - readFile: 文本 / 图片(createObjectURL) / 超大 / 二进制 / 空 binary / 读取失败
 *   / 最近文件记录(localStorage)
 * - saveFile: 版本快照(idbPut) + 写入 / 快照失败不阻塞 / 无选中 no-op / dirty 标记
 * - createFile / createDirectory / deleteEntry / renameEntry(文件 vs 目录)
 * - downloadFile / uploadFiles / searchFiles / restoreVersion / deleteVersion
 * - versions 加载与 currentFileVersions / stats / breadcrumbs
 * - 图片预览 URL 卸载时 revoke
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

const { DEFAULT_API_CONFIG, mockGetAPIConfig } = vi.hoisted(() => {
  const DEFAULT_API_CONFIG = {
    enableBackend: false,
    timeout: 15000,
    maxRetries: 2,
    dbBase: "/api/db",
    fsBase: "/api/fs",
    wsEndpoint: "ws://localhost:3113/ws",
    aiBase: "https://api.openai.com/v1",
    clusterBase: "/api/cluster",
  };
  return {
    DEFAULT_API_CONFIG,
    mockGetAPIConfig: vi.fn(() => ({ ...DEFAULT_API_CONFIG })),
  };
});

vi.mock("sonner", () => ({ toast: mockToast }));

vi.mock("@yyc3-deepstack/core/yyc3-storage", () => ({
  idbGetAll: vi.fn().mockResolvedValue([]),
  idbPut: vi.fn().mockResolvedValue(undefined),
  idbPutMany: vi.fn().mockResolvedValue(undefined),
  idbDelete: vi.fn().mockResolvedValue(undefined),
  idbClear: vi.fn().mockResolvedValue(undefined),
  idbGet: vi.fn().mockResolvedValue(null),
}));

vi.mock("@yyc3-deepstack/core/api-config", () => ({
  getAPIConfig: mockGetAPIConfig,
}));

import { useHostFileSystem } from "../hooks/useHostFileSystem";
import { idbGetAll, idbPut, idbDelete } from "@yyc3-deepstack/core/yyc3-storage";

const mockIdbGetAll = vi.mocked(idbGetAll);
const mockIdbPut = vi.mocked(idbPut);
const mockIdbDelete = vi.mocked(idbDelete);

// ----------------------------------------------------------
// File System Access API fake handles
// ----------------------------------------------------------

interface FakeFileSpec {
  size?: number;
  type?: string;
  lastModified?: number;
  content?: string;
  getFileError?: Error;
}

/** getFile 返回可变 content 的 file handle */
function fakeFileHandle(name: string, spec: FakeFileSpec = {}) {
  const state = { content: spec.content ?? "" };
  const fileObj = () => ({
    name,
    size: spec.size ?? state.content.length,
    type: spec.type ?? "text/plain",
    lastModified: spec.lastModified ?? 1,
    text: async () => state.content,
    arrayBuffer: async () => new TextEncoder().encode(state.content).buffer,
  });
  const handle = {
    kind: "file" as const,
    name,
    getFile: vi.fn(() => (spec.getFileError ? Promise.reject(spec.getFileError) : Promise.resolve(fileObj()))),
    createWritable: vi.fn(async () => ({
      write: vi.fn(async (data: unknown) => {
        state.content = typeof data === "string" ? data : "[binary]";
      }),
      close: vi.fn(async () => {}),
    })),
  };
  return handle;
}

function fakeDirHandle(
  name: string,
  children: Array<[string, unknown]> = [],
) {
  const map = new Map(children);
  return {
    kind: "directory" as const,
    name,
    entries: () => map.entries(),
    getDirectoryHandle: vi.fn(async (seg: string) => {
      const h = map.get(seg);
      if (!h) throw new Error(`NotFoundError: ${seg}`);
      return h;
    }),
    getFileHandle: vi.fn(async (seg: string) => {
      const h = map.get(seg);
      if (!h) throw new Error(`NotFoundError: ${seg}`);
      return h;
    }),
    removeEntry: vi.fn(async () => {}),
  };
}


/** stub 已在 render 之前注入 (supported 在首次渲染时求值), 并自动打开目录 */
async function renderWithRoot(root: unknown) {
  vi.stubGlobal("showDirectoryPicker", vi.fn().mockResolvedValue(root));
  const rendered = renderHook(() => useHostFileSystem());
  await act(async () => {
    await rendered.result.current.openDirectory();
  });
  return rendered;
}

describe("useHostFileSystem (sl 深测)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mockGetAPIConfig.mockReturnValue({ ...DEFAULT_API_CONFIG });
    // mockReset 彻底清除上个用例 mockResolvedValue 的实现, 避免泄漏
    mockIdbGetAll.mockReset();
    mockIdbGetAll.mockResolvedValue([]);
    mockIdbPut.mockReset();
    mockIdbPut.mockResolvedValue(undefined);
    mockIdbDelete.mockReset();
    mockIdbDelete.mockResolvedValue(undefined);
    // jsdom: 锚点 click 会触发 navigation 报错, 拦截之
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock-url");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  // ----------------------------------------------------------
  // 工具函数导出
  // ----------------------------------------------------------
  describe("工具函数", () => {
    it("getExtension: 常规/无扩展名/隐藏文件/大写", () => {
      const { result } = renderHook(() => useHostFileSystem());
      expect(result.current.getExtension("a.txt")).toBe("txt");
      expect(result.current.getExtension("README")).toBe("");
      expect(result.current.getExtension(".gitignore")).toBe("");
      expect(result.current.getExtension("Archive.TS")).toBe("ts");
    });

    it("formatSize: B/KB/MB/GB", () => {
      const { result } = renderHook(() => useHostFileSystem());
      expect(result.current.formatSize(512)).toBe("512 B");
      expect(result.current.formatSize(2048)).toBe("2.0 KB");
      expect(result.current.formatSize(3 * 1048576)).toBe("3.0 MB");
      expect(result.current.formatSize(2 * 1073741824)).toBe("2.00 GB");
    });

    it("getFileTypeInfo: 已知/未知/无扩展名", () => {
      const { result } = renderHook(() => useHostFileSystem());
      expect(result.current.getFileTypeInfo("a.json")).toEqual({ icon: "{ }", color: "#ffaa00" });
      expect(result.current.getFileTypeInfo("x.zyx")).toEqual({ icon: "ZYX", color: "rgba(0,212,255,0.5)" });
      expect(result.current.getFileTypeInfo("noext").icon).toBe("FILE");
    });

    it("isTextFile / isImageFile", () => {
      const { result } = renderHook(() => useHostFileSystem());
      expect(result.current.isTextFile("main.ts")).toBe(true);
      expect(result.current.isTextFile("Dockerfile")).toBe(true);
      expect(result.current.isTextFile("app.exe")).toBe(false);
      expect(result.current.isImageFile("logo.png")).toBe(true);
      expect(result.current.isImageFile("logo.svg")).toBe(true);
      expect(result.current.isImageFile("logo.txt")).toBe(false);
    });
  });

  // ----------------------------------------------------------
  // 初始状态
  // ----------------------------------------------------------
  describe("初始状态", () => {
    it("默认不支持 FS Access API, breadcrumbs 根为 '根目录', stats 全零", () => {
      const { result } = renderHook(() => useHostFileSystem());
      expect(result.current.supported).toBe(false);
      expect(result.current.breadcrumbs).toEqual(["根目录"]);
      expect(result.current.rootHandle).toBeNull();
      expect(result.current.stats).toEqual({
        totalEntries: 0, dirs: 0, files: 0, totalSize: 0, totalVersions: 0,
      });
      expect(result.current.currentFileVersions).toEqual([]);
    });

    it("从 localStorage 恢复最近文件; 损坏 JSON 回退空", () => {
      window.localStorage.setItem("yyc3_recent_files", JSON.stringify([
        { id: "r1", name: "a.txt", path: "/a.txt", size: 1, accessedAt: 1 },
      ]));
      const { result } = renderHook(() => useHostFileSystem());
      expect(result.current.recentFiles).toHaveLength(1);
      cleanup();

      window.localStorage.setItem("yyc3_recent_files", "{broken");
      const { result: r2 } = renderHook(() => useHostFileSystem());
      expect(r2.current.recentFiles).toEqual([]);
    });
  });

  // ----------------------------------------------------------
  // openDirectory
  // ----------------------------------------------------------
  describe("openDirectory", () => {
    it("不支持 + 后端关闭: 仅报错提示, 不发网络请求", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch");
      const { result } = renderHook(() => useHostFileSystem());
      await act(async () => {
        await result.current.openDirectory();
      });
      expect(mockToast.error).toHaveBeenCalledWith(
        expect.stringContaining("浏览器不支持"),
      );
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(result.current.rootName).toBe("");
      expect(result.current.entries).toEqual([]);
    });

    it("不支持 + 后端命中: entries 装载, rootName=远程文件系统", async () => {
      const remoteEntries = [
        { id: "r1", name: "remote.txt", kind: "file" as const, path: "/remote.txt", size: 5 },
      ];
      // 注意: apiFallback 直接透传 res.json() 作为 data, 后端约定返回原始数组
      // (接口注释中的 FSAPIResponse {ok,data} 包装与实际透传行为不一致, 见报告)
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response(JSON.stringify(remoteEntries), { status: 200 }),
      );
      mockGetAPIConfig.mockReturnValue({ ...DEFAULT_API_CONFIG, enableBackend: true });
      const { result } = renderHook(() => useHostFileSystem());
      await act(async () => {
        await result.current.openDirectory();
      });
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/fs/list",
        expect.objectContaining({ method: "POST" }),
      );
      expect(result.current.rootName).toBe("远程文件系统");
      expect(result.current.entries).toEqual(remoteEntries);
      fetchSpy.mockRestore();
    });

    it("不支持 + 后端 HTTP 500: 回退无副作用", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response("", { status: 500 }),
      );
      mockGetAPIConfig.mockReturnValue({ ...DEFAULT_API_CONFIG, enableBackend: true });
      const { result } = renderHook(() => useHostFileSystem());
      await act(async () => {
        await result.current.openDirectory();
      });
      expect(result.current.rootName).toBe("");
      fetchSpy.mockRestore();
    });

    it("支持: 打开目录读取递归条目 (目录在前), 加载版本历史", async () => {
      const fileZ = fakeFileHandle("z.log", { content: "log" });
      const fileB = fakeFileHandle("b.txt", { content: "hi" });
      const sub = fakeDirHandle("a-dir", [["nested.json", fakeFileHandle("nested.json", { content: "{}" })]]);
      const root = fakeDirHandle("MyRoot", [
        ["z.log", fileZ],
        ["a-dir", sub],
        ["b.txt", fileB],
      ]);
      vi.stubGlobal("showDirectoryPicker", vi.fn().mockResolvedValue(root));
      mockIdbGetAll.mockResolvedValue([
        { id: "v2", fileId: "f", fileName: "a.txt", filePath: "/a.txt", content: "2", size: 1, savedAt: 200 },
        { id: "v1", fileId: "f", fileName: "a.txt", filePath: "/a.txt", content: "1", size: 1, savedAt: 100 },
      ] as never);

      const { result } = renderHook(() => useHostFileSystem());
      expect(result.current.supported).toBe(true);
      await act(async () => {
        await result.current.openDirectory();
      });
      expect(root).toBeTruthy();
      expect(result.current.rootName).toBe("MyRoot");
      expect(result.current.rootHandle).toBe(root as never);
      // 目录在前, 文件按字母排序
      expect(result.current.entries.map((e) => e.name)).toEqual(["a-dir", "b.txt", "z.log"]);
      expect(result.current.breadcrumbs).toEqual(["MyRoot"]);
      // 子目录递归
      expect(result.current.entries[0].children?.map((c) => c.name)).toEqual(["nested.json"]);
      // 文件元数据
      const fileEntry = result.current.entries[1];
      expect(fileEntry.size).toBe(2);
      expect(fileEntry.mimeType).toBe("text/plain");
      // 统计
      expect(result.current.stats).toEqual({
        totalEntries: 3, dirs: 1, files: 2, totalSize: 2 + 3, totalVersions: 2,
      });
      // 版本按 savedAt 降序
      expect(result.current.versions.map((v) => v.id)).toEqual(["v2", "v1"]);
      expect(mockIdbGetAll).toHaveBeenCalledWith("fileVersions");
      expect(mockToast.success).toHaveBeenCalledWith("已打开目录: MyRoot");
    });

    it("AbortError 取消选择: 不报错", async () => {
      vi.stubGlobal("showDirectoryPicker", vi.fn().mockRejectedValue(
        new DOMException("user aborted", "AbortError"),
      ));
      const { result } = renderHook(() => useHostFileSystem());
      await act(async () => {
        await result.current.openDirectory();
      });
      expect(mockToast.error).not.toHaveBeenCalled();
    });

    it("其他错误: toast 报错", async () => {
      vi.stubGlobal("showDirectoryPicker", vi.fn().mockRejectedValue(new Error("boom")));
      const { result } = renderHook(() => useHostFileSystem());
      await act(async () => {
        await result.current.openDirectory();
      });
      expect(mockToast.error).toHaveBeenCalledWith("打开目录失败: boom");
    });
  });

  // ----------------------------------------------------------
  // 目录导航
  // ----------------------------------------------------------
  describe("目录导航", () => {
    it("navigateToDir: 文件条目 no-op", async () => {
      const file = fakeFileHandle("a.txt", { content: "x" });
      const root = fakeDirHandle("R", [["a.txt", file]]);
      const { result } = await renderWithRoot(root);
      const fileEntry = result.current.entries.find((e) => e.name === "a.txt")!;
      await act(async () => {
        await result.current.navigateToDir(fileEntry);
      });
      expect(result.current.currentPath).toEqual([]);
      expect(result.current.entries.map((e) => e.name)).toEqual(["a.txt"]);
    });

    it("navigateToDir: 进入子目录, breadcrumbs 更新", async () => {
      const sub = fakeDirHandle("sub", [["c.md", fakeFileHandle("c.md", { content: "md" })]]);
      const root = fakeDirHandle("R", [["sub", sub]]);
      const { result } = await renderWithRoot(root);
      const dirEntry = result.current.entries.find((e) => e.name === "sub")!;
      await act(async () => {
        await result.current.navigateToDir(dirEntry);
      });
      expect(result.current.currentPath).toEqual(["sub"]);
      expect(result.current.entries.map((e) => e.name)).toEqual(["c.md"]);
      expect(result.current.breadcrumbs).toEqual(["R", "sub"]);
      expect(result.current.loading).toBe(false);
    });

    it("navigateToDir: 读取失败 toast", async () => {
      const badDir = fakeDirHandle("bad");
      const root = fakeDirHandle("R", [["bad", badDir]]);
      const { result } = await renderWithRoot(root);
      const entry = result.current.entries.find((e) => e.name === "bad")!;
      // 目录子项在根列表阶段即被递归读取, 因此让读取失败发生在导航时
      badDir.entries = () => {
        throw new Error("perm denied");
      };
      await act(async () => {
        await result.current.navigateToDir(entry);
      });
      expect(mockToast.error).toHaveBeenCalledWith("无法打开: perm denied");
      expect(result.current.currentPath).toEqual([]);
    });

    it("navigateUp: 根/无 root 时 no-op, 子目录返回上级", async () => {
      const sub = fakeDirHandle("sub", []);
      const root = fakeDirHandle("R", [["sub", sub]]);
      const { result } = await renderWithRoot(root);
      // 根: no-op
      // 根: no-op
      await act(async () => {
        await result.current.navigateUp();
      });
      expect(result.current.currentPath).toEqual([]);
      await act(async () => {
        await result.current.navigateToDir(result.current.entries.find((e) => e.name === "sub")!);
      });
      await act(async () => {
        await result.current.navigateUp();
      });
      expect(result.current.currentPath).toEqual([]);
      expect(result.current.entries.map((e) => e.name)).toEqual(["sub"]);
      expect(mockToast.error).not.toHaveBeenCalled();
    });

    it("navigateToBreadcrumb: 0 → 根目录; 中间级 → 对应层级; 错误 → toast", async () => {
      const leaf = fakeDirHandle("leaf", []);
      const mid = fakeDirHandle("mid", [["leaf", leaf]]);
      const root = fakeDirHandle("R", [["mid", mid]]);
      const { result } = await renderWithRoot(root);

      await act(async () => {
        await result.current.navigateToDir(result.current.entries.find((e) => e.name === "mid")!);
      });
      await act(async () => {
        await result.current.navigateToDir(result.current.entries.find((e) => e.name === "leaf")!);
      });
      expect(result.current.currentPath).toEqual(["mid", "leaf"]);

      // 面包屑 1 → mid 层级
      await act(async () => {
        await result.current.navigateToBreadcrumb(1);
      });
      expect(result.current.currentPath).toEqual(["mid"]);

      // 面包屑 0 → 根
      await act(async () => {
        await result.current.navigateToBreadcrumb(0);
      });
      expect(result.current.currentPath).toEqual([]);

      // 未打开 root 时 no-op
      cleanup();
      const { result: r2 } = renderHook(() => useHostFileSystem());
      await act(async () => {
        await r2.current.navigateToBreadcrumb(0);
      });
      expect(r2.current.currentPath).toEqual([]);
    });

    it("navigateToBreadcrumb: 中间级解析失败 → toast.error", async () => {
      const ok = fakeDirHandle("ok");
      const root = fakeDirHandle("R", [["ok", ok]]);
      const { result } = await renderWithRoot(root);
      await act(async () => {
        await result.current.navigateToDir(result.current.entries.find((e) => e.name === "ok")!);
      });
      expect(result.current.currentPath).toEqual(["ok"]);
      // 导航成功后再破坏解析路径, 使面包屑回跳失败
      root.getDirectoryHandle = vi.fn(async () => {
        throw new Error("gone");
      });
      await act(async () => {
        await result.current.navigateToBreadcrumb(1);
      });
      expect(mockToast.error).toHaveBeenCalledWith(
        expect.stringContaining("导航失败"),
      );
    });
  });

  // ----------------------------------------------------------
  // readFile
  // ----------------------------------------------------------
  describe("readFile", () => {
    it("目录条目 no-op", async () => {
      const { result } = renderHook(() => useHostFileSystem());
      await act(async () => {
        await result.current.readFile({ id: "d", name: "x", kind: "directory", path: "/x" });
      });
      expect(result.current.selectedEntry).toBeNull();
      expect(result.current.editingContent).toBeNull();
    });

    const openWithFile = async (spec: FakeFileSpec, name = "note.txt") => {
      const file = fakeFileHandle(name, spec);
      const root = fakeDirHandle("R", [[name, file]]);
      const { result } = await renderWithRoot(root);
      const entry = result.current.entries.find((e) => e.name === name)!;
      await act(async () => {
        await result.current.readFile(entry);
      });
      return { result, entry, file };
    };

    it("文本文件: 内容载入 + selectedEntry + 最近文件记录", async () => {
      const { result } = await openWithFile({ content: "hello world" });
      expect(result.current.selectedEntry?.name).toBe("note.txt");
      expect(result.current.editingContent).toBe("hello world");
      expect(result.current.editingDirty).toBe(false);
      expect(result.current.imagePreviewUrl).toBeNull();
      // 最近文件 (localStorage + state)
      expect(result.current.recentFiles).toHaveLength(1);
      expect(result.current.recentFiles[0].path).toBe("R/note.txt");
      const saved = JSON.parse(window.localStorage.getItem("yyc3_recent_files")!);
      expect(saved[0].name).toBe("note.txt");
      // 再次读取同一文件: 最近文件去重后仍在首位
      await act(async () => {
        await result.current.readFile(result.current.entries.find((e) => e.name === "note.txt")!);
      });
      expect(result.current.recentFiles).toHaveLength(1);
    });

    it("图片文件: imagePreviewUrl (blob:) + 不进入编辑", async () => {
      const { result } = await openWithFile({ content: "pngbytes", type: "image/png" }, "pic.png");
      expect(result.current.imagePreviewUrl).toBe("blob:mock-url");
      expect(result.current.editingContent).toBeNull();
    });

    it("图片预览 URL 卸载时 revoke", async () => {
      const file = fakeFileHandle("pic.jpg", { content: "jpg", type: "image/jpeg" });
      const { result, unmount } = await renderWithRoot(fakeDirHandle("R", [["pic.jpg", file]]));
      await act(async () => {
        await result.current.readFile(result.current.entries.find((e) => e.name === "pic.jpg")!);
      });
      unmount();
      expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:mock-url");
    });

    it("超过 10MB: 大文件占位提示", async () => {
      const { result } = await openWithFile({ content: "", size: 11 * 1024 * 1024 });
      expect(result.current.editingContent).toContain("[文件过大");
      expect(result.current.editingContent).toContain("11.0 MB");
    });

    it("二进制文件: 占位提示; 空二进制按文本读出空串", async () => {
      const { result } = await openWithFile({ content: "", size: 2048, type: "application/octet-stream" }, "run.exe");
      expect(result.current.editingContent).toContain("[二进制文件: run.exe");
      cleanup();

      // size=0 的非文本扩展名 → 落入文本读取分支
      const { result: r2 } = await openWithFile({ content: "", size: 0, type: "" }, "empty.bin");
      expect(r2.current.editingContent).toBe("");
    });

    it("getFile 失败: toast + 清空编辑内容", async () => {
      const { result } = await openWithFile({ getFileError: new Error("denied") });
      expect(mockToast.error).toHaveBeenCalledWith(
        expect.stringContaining("读取失败: denied"),
      );
      expect(result.current.editingContent).toBeNull();
    });
  });

  // ----------------------------------------------------------
  // saveFile / setEditingContent
  // ----------------------------------------------------------
  describe("saveFile", () => {
    const prepare = async () => {
      const file = fakeFileHandle("doc.txt", { content: "old-content" });
      const root = fakeDirHandle("R", [["doc.txt", file]]);
      const { result } = await renderWithRoot(root);
      await act(async () => {
        await result.current.readFile(result.current.entries.find((e) => e.name === "doc.txt")!);
      });
      return { result, file };
    };

    it("无选中文件 no-op", async () => {
      const { result } = renderHook(() => useHostFileSystem());
      await act(async () => {
        await result.current.saveFile();
      });
      expect(mockToast.error).not.toHaveBeenCalled();
      expect(mockToast.success).not.toHaveBeenCalled();
    });

    it("保存: 版本快照 (旧内容) + 写入新内容 + dirty 复位 + currentFileVersions", async () => {
      const { result, file } = await prepare();
      act(() => {
        result.current.setEditingContent("new-content");
      });
      expect(result.current.editingDirty).toBe(true);
      await act(async () => {
        await result.current.saveFile();
      });
      // 版本快照: 保存前旧内容
      expect(mockIdbPut).toHaveBeenCalledWith(
        "fileVersions",
        expect.objectContaining({
          fileId: result.current.selectedEntry!.id,
          fileName: "doc.txt",
          filePath: "R/doc.txt",
          content: "old-content",
          label: expect.stringContaining("v1"),
        }),
      );
      // 写入
      const writable = await file.createWritable.mock.results[0]!.value;
      expect(writable.write).toHaveBeenCalledWith("new-content");
      expect(writable.close).toHaveBeenCalled();
      expect(result.current.editingDirty).toBe(false);
      expect(mockToast.success).toHaveBeenCalledWith("已保存: doc.txt");
      expect(result.current.currentFileVersions).toHaveLength(1);
      expect(result.current.stats.totalVersions).toBe(1);
    });

    it("版本快照失败: 不入库, 但保存后元数据刷新失败仍会报错 (真实行为)", async () => {
      const { result, file } = await prepare();
      // 让 selectedEntry 的 handle getFile 拒绝 → 快照跳过;
      // 写入成功后刷新元数据的 getFile 再次拒绝 → 走外层 catch
      const badFile = fakeFileHandle("doc.txt", { getFileError: new Error("snap fail") });
      act(() => {
        result.current.setSelectedEntry({
          ...result.current.selectedEntry!,
          handle: badFile as never,
        });
      });
      act(() => {
        result.current.setEditingContent("v-next");
      });
      await act(async () => {
        await result.current.saveFile();
      });
      expect(mockIdbPut).not.toHaveBeenCalled();
      // 写入本身已发生
      const writable = await badFile.createWritable.mock.results[0]!.value;
      expect(writable.write).toHaveBeenCalledWith("v-next");
      // 但保存整体报错 (真实行为: 元数据刷新失败不隔离)
      expect(mockToast.error).toHaveBeenCalledWith("保存失败: snap fail");
      void file;
    });

    it("写入失败: toast 报错", async () => {
      const { result, file } = await prepare();
      file.createWritable.mockRejectedValueOnce(new Error("disk full"));
      act(() => {
        result.current.setEditingContent("v2");
      });
      await act(async () => {
        await result.current.saveFile();
      });
      expect(mockToast.error).toHaveBeenCalledWith("保存失败: disk full");
    });
  });

  // ----------------------------------------------------------
  // createFile / createDirectory / deleteEntry / renameEntry
  // ----------------------------------------------------------
  describe("文件与目录操作", () => {
    const prepare = async () => {
      const file = fakeFileHandle("existing.txt", { content: "" });
      const root = fakeDirHandle("R", [["existing.txt", file]]);
      const { result } = await renderWithRoot(root);
      return { result, root };
    };

    it("createFile: 无 root no-op", async () => {
      const { result } = renderHook(() => useHostFileSystem());
      await act(async () => {
        await result.current.createFile("x.txt");
      });
      expect(mockToast.success).not.toHaveBeenCalled();
    });

    it("createFile: 成功(含内容写入); 失败 toast", async () => {
      const root = fakeDirHandle("R", [["seed.txt", fakeFileHandle("seed.txt", { content: "" })]]);
      const { result } = await renderWithRoot(root);
      const newFile = fakeFileHandle("made.txt");
      root.getFileHandle = vi.fn(async () => newFile);
      await act(async () => {
        await result.current.createFile("made.txt", "seed content");
      });
      expect(root.getFileHandle).toHaveBeenCalledWith("made.txt", { create: true });
      const writable = await newFile.createWritable.mock.results[0]!.value;
      expect(writable.write).toHaveBeenCalledWith("seed content");
      expect(mockToast.success).toHaveBeenCalledWith("已创建: made.txt");

      root.getFileHandle = vi.fn(async () => {
        throw new Error("exists");
      });
      await act(async () => {
        await result.current.createFile("made.txt");
      });
      expect(mockToast.error).toHaveBeenCalledWith("创建失败: exists");
    });

    it("createDirectory: 无 root no-op", async () => {
      const { result } = renderHook(() => useHostFileSystem());
      await act(async () => {
        await result.current.createDirectory("d");
      });
      expect(mockToast.success).not.toHaveBeenCalled();
    });

    it("createDirectory: 成功 / 失败", async () => {
      const root = fakeDirHandle("R", [["seed.txt", fakeFileHandle("seed.txt", { content: "" })]]);
      const { result } = await renderWithRoot(root);
      root.getDirectoryHandle = vi.fn(async () => fakeDirHandle("newdir"));
      await act(async () => {
        await result.current.createDirectory("newdir");
      });
      expect(root.getDirectoryHandle).toHaveBeenCalledWith("newdir", { create: true });
      expect(mockToast.success).toHaveBeenCalledWith("已创建目录: newdir");

      root.getDirectoryHandle = vi.fn(async () => {
        throw new Error("bad name");
      });
      await act(async () => {
        await result.current.createDirectory("newdir");
      });
      expect(mockToast.error).toHaveBeenCalledWith("创建目录失败: bad name");
    });

    it("deleteEntry: 成功移除条目; 删除选中项时清空编辑区; 失败 toast", async () => {
      const { result, root } = await prepare();
      const victim = result.current.entries.find((e) => e.name === "existing.txt")!;
      await act(async () => {
        await result.current.readFile(victim);
      });
      await act(async () => {
        await result.current.deleteEntry(victim);
      });
      expect(root.removeEntry).toHaveBeenCalledWith("existing.txt", { recursive: false });
      expect(result.current.entries).toHaveLength(0);
      expect(result.current.selectedEntry).toBeNull();
      expect(result.current.editingContent).toBeNull();
      expect(mockToast.success).toHaveBeenCalledWith("已删除: existing.txt");

      // 目录删除带 recursive: true
      const dir = fakeDirHandle("sub");
      root.entries = () => new Map([["sub", dir]]).entries() as never;
      await act(async () => {
        await result.current.refreshCurrentDir();
      });
      const dirEntry = result.current.entries.find((e) => e.name === "sub")!;
      await act(async () => {
        await result.current.deleteEntry(dirEntry);
      });
      expect(root.removeEntry).toHaveBeenLastCalledWith("sub", { recursive: true });

      // 失败
      root.removeEntry = vi.fn(async () => {
        throw new Error("locked");
      });
      await act(async () => {
        await result.current.deleteEntry(dirEntry);
      });
      expect(mockToast.error).toHaveBeenCalledWith("删除失败: locked");
    });

    it("renameEntry: 文件复制到新名并删除旧条目; 目录不支持; 失败 toast", async () => {
      const { result, root } = await prepare();
      const entry = result.current.entries.find((e) => e.name === "existing.txt")!;

      // 目录 → 不支持
      await act(async () => {
        await result.current.renameEntry({ ...entry, kind: "directory" }, "any");
      });
      expect(mockToast.error).toHaveBeenCalledWith(
        expect.stringContaining("暂不支持目录重命名"),
      );

      // 文件成功
      const newHandle = fakeFileHandle("renamed.txt");
      root.getFileHandle = vi.fn(async () => newHandle);
      await act(async () => {
        await result.current.renameEntry(entry, "renamed.txt");
      });
      expect(root.getFileHandle).toHaveBeenCalledWith("renamed.txt", { create: true });
      const writable = await newHandle.createWritable.mock.results[0]!.value;
      expect(writable.write).toHaveBeenCalled();
      expect(root.removeEntry).toHaveBeenCalledWith("existing.txt");
      expect(mockToast.success).toHaveBeenCalledWith("已重命名: existing.txt → renamed.txt");

      // 失败
      root.getFileHandle = vi.fn(async () => {
        throw new Error("nope");
      });
      await act(async () => {
        await result.current.renameEntry(entry, "x");
      });
      expect(mockToast.error).toHaveBeenCalledWith("重命名失败: nope");

      // 无 handle no-op
      await act(async () => {
        await result.current.renameEntry({ ...entry, handle: undefined }, "y");
      });
      expect(mockToast.error).toHaveBeenCalledTimes(2);
    });
  });

  // ----------------------------------------------------------
  // downloadFile / uploadFiles
  // ----------------------------------------------------------
  describe("下载与上传", () => {
    it("downloadFile: 文件触发锚点下载; 目录 no-op; 失败 toast", async () => {
      const file = fakeFileHandle("down.txt", { content: "dl" });
      const root = fakeDirHandle("R", [["down.txt", file]]);
      const { result } = await renderWithRoot(root);
      const entry = result.current.entries.find((e) => e.name === "down.txt")!;

      await act(async () => {
        await result.current.downloadFile(entry);
      });
      expect(URL.createObjectURL).toHaveBeenCalled();
      expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled();
      expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:mock-url");
      expect(mockToast.success).toHaveBeenCalledWith("下载中: down.txt");
      const successCount = mockToast.success.mock.calls.filter(
        (c) => String(c[0]).includes("下载中"),
      ).length;
      expect(successCount).toBe(1);

      await act(async () => {
        await result.current.downloadFile({ ...entry, kind: "directory" });
      });
      expect(
        mockToast.success.mock.calls.filter((c) => String(c[0]).includes("下载中")),
      ).toHaveLength(1);

      const bad = fakeFileHandle("bad.txt", { getFileError: new Error("gone") });
      await act(async () => {
        await result.current.downloadFile({ ...entry, name: "bad.txt", handle: bad as never });
      });
      expect(mockToast.error).toHaveBeenCalledWith("下载失败: gone");
    });

    it("uploadFiles: 逐文件写入 + toast; 无 root no-op; 失败 toast", async () => {
      const files = [
        new File(["a"], "a.txt"),
        new File(["b"], "b.txt"),
      ];
      // 无 root
      const bare = renderHook(() => useHostFileSystem());
      await act(async () => {
        await bare.result.current.uploadFiles(files);
      });
      expect(mockToast.success).not.toHaveBeenCalled();
      bare.unmount();

      const { result, unmount } = await renderWithRoot(fakeDirHandle("R", []));
      const rootHandle = result.current.rootHandle as unknown as ReturnType<typeof fakeDirHandle>;
      // 让 getFileHandle 返回可写 handle
      rootHandle.getFileHandle = vi.fn(async (n: string) => fakeFileHandle(n));
      await act(async () => {
        await result.current.uploadFiles(files);
      });
      expect(rootHandle.getFileHandle).toHaveBeenCalledTimes(2);
      expect(mockToast.success).toHaveBeenCalledWith("已上传 2 个文件");

      rootHandle.getFileHandle = vi.fn(async () => {
        throw new Error("readonly");
      });
      await act(async () => {
        await result.current.uploadFiles(files);
      });
      expect(mockToast.error).toHaveBeenCalledWith("上传失败: readonly");
      unmount();
    });
  });

  // ----------------------------------------------------------
  // searchFiles
  // ----------------------------------------------------------
  describe("searchFiles", () => {
    it("空查询清空结果; 命中大小写不敏感; 未打开 root 时清空", async () => {
      const file = fakeFileHandle("Report.JSON", { content: "{}" });
      const inner = fakeDirHandle("sub", [["deep-note.md", fakeFileHandle("deep-note.md", { content: "x" })]]);
      const root = fakeDirHandle("R", [["Report.JSON", file], ["sub", inner]]);
      const { result } = renderHook(() => useHostFileSystem());

      // 未打开 root: 任何查询都清空结果
      await act(async () => {
        await result.current.searchFiles("report");
      });
      expect(result.current.searchResults).toEqual([]);
      expect(result.current.searchQuery).toBe("report");

      const { result: r2 } = await renderWithRoot(root);

      // 空查询
      await act(async () => {
        await r2.current.searchFiles("   ");
      });
      expect(r2.current.searchResults).toEqual([]);

      // 命中文件名 (大小写不敏感) + 递归子目录
      await act(async () => {
        await r2.current.searchFiles("REPORT");
      });
      expect(r2.current.searchResults.map((r) => r.name)).toEqual(["Report.JSON"]);
      await act(async () => {
        await r2.current.searchFiles("note");
      });
      expect(r2.current.searchResults.map((r) => r.name)).toEqual(["deep-note.md"]);
      expect(r2.current.searching).toBe(false);
    });

    it("搜索异常: 结果清空, searching 复位", async () => {
      const broken = fakeDirHandle("broken");
      broken.entries = () => {
        throw new Error("bad");
      };
      const root = fakeDirHandle("R", [["broken", broken]]);
      const { result } = renderHook(() => useHostFileSystem());
      vi.stubGlobal("showDirectoryPicker", vi.fn().mockResolvedValue(root));
      await act(async () => {
        await result.current.openDirectory();
      });
      await act(async () => {
        await result.current.searchFiles("x");
      });
      expect(result.current.searchResults).toEqual([]);
      expect(result.current.searching).toBe(false);
    });
  });

  // ----------------------------------------------------------
  // restoreVersion / deleteVersion
  // ----------------------------------------------------------
  describe("版本管理", () => {
    const prepareWithSelection = async () => {
      const file = fakeFileHandle("doc.txt", { content: "current" });
      const root = fakeDirHandle("R", [["doc.txt", file]]);
      const { result } = await renderWithRoot(root);
      await act(async () => {
        await result.current.readFile(result.current.entries.find((e) => e.name === "doc.txt")!);
      });
      return { result, file };
    };

    it("restoreVersion: 路径不匹配 → 提示先打开文件", async () => {
      const { result } = await prepareWithSelection();
      await act(async () => {
        await result.current.restoreVersion({
          id: "v9", fileId: "f", fileName: "other.txt", filePath: "R/other.txt",
          content: "x", size: 1, savedAt: 1,
        });
      });
      expect(mockToast.error).toHaveBeenCalledWith("请先打开对应文件");
    });

    it("restoreVersion: 匹配 → 写入版本内容 + 编辑区更新", async () => {
      const { result, file } = await prepareWithSelection();
      const version = {
        id: "v1", fileId: "f", fileName: "doc.txt", filePath: "R/doc.txt",
        content: "old version text", size: 16, savedAt: 1, label: "v1 · 10:00",
      };
      await act(async () => {
        await result.current.restoreVersion(version);
      });
      const writable = await file.createWritable.mock.results[0]!.value;
      expect(writable.write).toHaveBeenCalledWith("old version text");
      expect(result.current.editingContent).toBe("old version text");
      expect(result.current.editingDirty).toBe(false);
      expect(mockToast.success).toHaveBeenCalledWith("已恢复到: v1 · 10:00");
    });

    it("restoreVersion 写入失败 → toast", async () => {
      const { result, file } = await prepareWithSelection();
      file.createWritable.mockRejectedValueOnce(new Error("locked"));
      await act(async () => {
        await result.current.restoreVersion({
          id: "v1", fileId: "f", fileName: "doc.txt", filePath: "R/doc.txt",
          content: "x", size: 1, savedAt: 1,
        });
      });
      expect(mockToast.error).toHaveBeenCalledWith("恢复失败: locked");
    });

    it("deleteVersion: idbDelete + 状态过滤 + toast", async () => {
      mockIdbGetAll.mockResolvedValue([
        { id: "v1", fileId: "f", fileName: "d", filePath: "p", content: "1", size: 1, savedAt: 1 },
        { id: "v2", fileId: "f", fileName: "d", filePath: "p", content: "2", size: 1, savedAt: 2 },
      ] as never);
      const { result } = await renderWithRoot(fakeDirHandle("R"));
      expect(result.current.versions).toHaveLength(2);
      await act(async () => {
        await result.current.deleteVersion("v1");
      });
      expect(mockIdbDelete).toHaveBeenCalledWith("fileVersions", "v1");
      expect(result.current.versions.map((v) => v.id)).toEqual(["v2"]);
      expect(mockToast.success).toHaveBeenCalledWith("版本快照已删除");
    });
  });
});
