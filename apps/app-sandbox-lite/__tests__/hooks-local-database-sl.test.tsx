// @vitest-environment jsdom
/**
 * hooks-local-database-sl.test.tsx
 * =================================
 * useLocalDatabase 分支/语句覆盖深测 (sl = sandbox-lite)
 *
 * 覆盖范围:
 * - 初始化: IndexedDB 加载连接(密码解码/状态重置) + 查询历史(排序/截断)
 * - detectDatabases: mock 路径(去重) / 真实 API 命中(过滤 unreachable) / AbortError 超时分支
 * - testConnection: 未知 id / 真实 API 成功 / mock 成功与失败 (Math.random stub)
 * - 连接 CRUD 持久化: addConnection 密码 btoa 编码入库 / updateConnection / removeConnection
 *   (活跃连接重置分支 + 非活跃分支)
 * - connectDB: 未知 id / 真实 API(含 tables 拉取) / mock(MOCK_TABLES, activeConnection)
 * - disconnectDB: 活跃重置 / 非活跃
 * - loadTableData: 未连接 no-op / 真实 API / mock(core.models 5 行)
 * - executeQuery: 空查询 / 未连接 / 真实 API 成功与 error 结果 / mock
 *   (select 已知表 / select 未知表 generic / count / insert / error sql) / 历史入库
 * - executeTemplate / clearQueryHistory
 * - createBackup: 未知连接 no-op / 真实 API / mock / deleteBackup
 * - restoreBackup: 未知 no-op / 真实 API / mock
 * - stats 聚合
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
}));

vi.mock("@yyc3-deepstack/core/api-config", () => ({
  getAPIConfig: mockGetAPIConfig,
}));

import { useLocalDatabase } from "../hooks/useLocalDatabase";
import { idbGetAll, idbPut, idbPutMany, idbDelete, idbClear } from "@yyc3-deepstack/core/yyc3-storage";

const mockIdbGetAll = vi.mocked(idbGetAll);
const mockIdbPut = vi.mocked(idbPut);
const mockIdbPutMany = vi.mocked(idbPutMany);
const mockIdbDelete = vi.mocked(idbDelete);
const mockIdbClear = vi.mocked(idbClear);

/** 在 fake timers 下执行含 mock sleep 的异步操作, 返回其结果 */
async function withTimers<T>(fn: () => Promise<T>, budgetMs: number): Promise<T> {
  let out!: T;
  await act(async () => {
    const p = fn();
    await vi.advanceTimersByTimeAsync(budgetMs);
    out = await p;
  });
  return out;
}

const jsonRes = (data: unknown) =>
  new Response(JSON.stringify(data), { status: 200 });

describe("useLocalDatabase (sl 深测)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mockGetAPIConfig.mockReturnValue({ ...DEFAULT_API_CONFIG });
    mockIdbGetAll.mockResolvedValue([]);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const addOne = (result: { current: ReturnType<typeof useLocalDatabase> }) => {
    act(() => {
      result.current.addConnection({
        name: "PG Test", type: "postgresql",
        host: "127.0.0.1", port: 5432, database: "yyc3", username: "postgres", password: "s3cret",
      });
    });
    return result.current.connections[0];
  };

  // ----------------------------------------------------------
  // 初始化 (IndexedDB 加载)
  // ----------------------------------------------------------
  describe("初始化", () => {
    it("从 IndexedDB 恢复连接: 密码解码, 状态重置为 disconnected", async () => {
      mockIdbGetAll.mockResolvedValueOnce([
        {
          id: "db-1", name: "Saved PG", type: "postgresql",
          host: "127.0.0.1", port: 5432, database: "db", username: "u",
          password: btoa("plain-pw"), status: "connected" as const,
          lastConnected: 1, createdAt: 1, color: "#336791",
        },
      ] as never);
      const { result } = renderHook(() => useLocalDatabase());
      await act(async () => {});
      expect(result.current.connections).toHaveLength(1);
      expect(result.current.connections[0].password).toBe("plain-pw");
      expect(result.current.connections[0].status).toBe("disconnected");
    });

    it("从 IndexedDB 恢复查询历史: 按 executedAt 降序", async () => {
      mockIdbGetAll.mockResolvedValueOnce([] as never).mockResolvedValueOnce([
        { id: "h1", sql: "old", columns: [], rows: [], rowCount: 0, executionTimeMs: 1, executedAt: 100 },
        { id: "h2", sql: "new", columns: [], rows: [], rowCount: 0, executionTimeMs: 1, executedAt: 300 },
        { id: "h3", sql: "mid", columns: [], rows: [], rowCount: 0, executionTimeMs: 1, executedAt: 200 },
      ] as never);
      const { result } = renderHook(() => useLocalDatabase());
      await act(async () => {});
      expect(result.current.queryHistory.map((h) => h.id)).toEqual(["h2", "h3", "h1"]);
    });

    it("IndexedDB 为空: 保持空初始状态", async () => {
      const { result } = renderHook(() => useLocalDatabase());
      await act(async () => {});
      expect(result.current.connections).toEqual([]);
      expect(result.current.queryHistory).toEqual([]);
    });
  });

  // ----------------------------------------------------------
  // detectDatabases
  // ----------------------------------------------------------
  describe("detectDatabases", () => {
    it("mock 路径: 检测到 PG + Redis, 重复调用按 type:host:port 去重", async () => {
      vi.useFakeTimers();
      const { result } = renderHook(() => useLocalDatabase());
      await withTimers(() => result.current.detectDatabases(), 2100);
      expect(result.current.detecting).toBe(false);
      expect(result.current.connections).toHaveLength(2);
      expect(result.current.connections.map((c) => c.type)).toEqual(["postgresql", "redis"]);
      expect(mockToast.success).toHaveBeenCalledWith("检测到 2 个本地数据库");

      // 第二次: mock 路径去重 (type:host:port)
      await withTimers(() => result.current.detectDatabases(), 2100);
      expect(result.current.connections).toHaveLength(2);
    });

    it("真实 API 命中: 过滤 unreachable, 端口/库名按类型填充", async () => {
      vi.useFakeTimers();
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
        jsonRes({
          detected: [
            { type: "postgresql", port: 5433, reachable: true },
            { type: "redis", port: 6380, reachable: true },
            { type: "mysql", port: 3306, reachable: false },
          ],
        }),
      );
      mockGetAPIConfig.mockReturnValue({ ...DEFAULT_API_CONFIG, enableBackend: true });
      const { result } = renderHook(() => useLocalDatabase());

      await act(async () => {
        await result.current.detectDatabases();
      });

      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/db/detect",
        expect.objectContaining({ method: "POST" }),
      );
      expect(result.current.connections).toHaveLength(2);
      const pg = result.current.connections[0];
      expect(pg.name).toBe("Local Postgresql");
      expect(pg.port).toBe(5433);
      expect(pg.database).toBe("yyc3_matrix");
      expect(pg.username).toBe("postgres");
      const redis = result.current.connections[1];
      expect(redis.database).toBe("0");
      expect(redis.username).toBe("");
      // 持久化全部连接
      expect(mockIdbClear).toHaveBeenCalledWith("dbConnections");
      expect(mockIdbPutMany).toHaveBeenCalled();
      expect(mockToast.success).toHaveBeenCalledWith("检测到 2 个数据库服务");
      fetchSpy.mockRestore();
    });

    it("dbAPI AbortError 超时分支 → 走 mock 回退", async () => {
      vi.useFakeTimers();
      mockGetAPIConfig.mockReturnValue({ ...DEFAULT_API_CONFIG, enableBackend: true, timeout: 50, maxRetries: 0 });
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(
        (_url, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () =>
              reject(new DOMException("The operation was aborted.", "AbortError")),
            );
          }),
      );
      const { result } = renderHook(() => useLocalDatabase());

      // 超时 abort (50ms) + mock 检测 sleep (2000ms)
      await withTimers(() => result.current.detectDatabases(), 2600);

      expect(result.current.connections).toHaveLength(2);
      expect(mockToast.success).toHaveBeenCalledWith("检测到 2 个本地数据库");
      fetchSpy.mockRestore();
    });

    it("真实 API 命中时持久化的密码为 btoa 编码", async () => {
      vi.useFakeTimers();
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
        jsonRes({ detected: [{ type: "redis", port: 6379, reachable: true }] }),
      );
      mockGetAPIConfig.mockReturnValue({ ...DEFAULT_API_CONFIG, enableBackend: true });
      const { result } = renderHook(() => useLocalDatabase());
      await act(async () => {
        await result.current.detectDatabases();
      });
      const putArg = mockIdbPutMany.mock.calls[0][1] as Array<Record<string, unknown>>;
      expect(putArg[0].password).toBe(""); // 空密码编码后仍为空
      expect(putArg[0].status).toBe("disconnected");
      fetchSpy.mockRestore();
    });
  });

  // ----------------------------------------------------------
  // testConnection
  // ----------------------------------------------------------
  describe("testConnection", () => {
    it("未知 id 返回 false", async () => {
      const { result } = renderHook(() => useLocalDatabase());
      let ok = true;
      await act(async () => {
        ok = await result.current.testConnection("ghost");
      });
      expect(ok).toBe(false);
      expect(result.current.testing).toBeNull();
    });

    it("真实 API 成功: 返回 true + latency toast", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonRes({ latency: 7 }));
      mockGetAPIConfig.mockReturnValue({ ...DEFAULT_API_CONFIG, enableBackend: true });
      const { result } = renderHook(() => useLocalDatabase());
      const conn = addOne(result);
      let ok = false;
      await act(async () => {
        ok = await result.current.testConnection(conn.id);
      });
      expect(ok).toBe(true);
      expect(mockToast.success).toHaveBeenCalledWith("连接测试成功: 7ms");
      fetchSpy.mockRestore();
    });

    it("mock 成功路径 (random>0.15)", async () => {
      vi.useFakeTimers();
      const randSpy = vi.spyOn(Math, "random").mockReturnValue(0.9);
      const { result } = renderHook(() => useLocalDatabase());
      const conn = addOne(result);
      const ok = await withTimers(() => result.current.testConnection(conn.id), 1300);
      expect(ok).toBe(true);
      expect(mockToast.success).toHaveBeenCalledWith(
        expect.stringContaining("连接测试成功:"),
      );
      expect(result.current.testing).toBeNull();
      randSpy.mockRestore();
    });

    it("mock 失败路径 (random<0.15): toast.error", async () => {
      vi.useFakeTimers();
      const randSpy = vi.spyOn(Math, "random").mockReturnValue(0.01);
      const { result } = renderHook(() => useLocalDatabase());
      const conn = addOne(result);
      let ok = true;
      await act(async () => {
        const p = result.current.testConnection(conn.id);
        await vi.advanceTimersByTimeAsync(1300);
        ok = await p;
      });
      expect(ok).toBe(false);
      expect(mockToast.error).toHaveBeenCalledWith(
        expect.stringContaining("连接被拒绝 (127.0.0.1:5432)"),
      );
      randSpy.mockRestore();
    });
  });

  // ----------------------------------------------------------
  // 连接 CRUD 持久化
  // ----------------------------------------------------------
  describe("连接 CRUD 持久化", () => {
    it("addConnection: 密码 btoa 编码后入库, 运行时保持明文", () => {
      const { result } = renderHook(() => useLocalDatabase());
      const conn = addOne(result);
      expect(result.current.connections[0].password).toBe("s3cret");
      expect(mockIdbPut).toHaveBeenCalledTimes(1);
      const putArg = mockIdbPut.mock.calls[0][1] as Record<string, unknown>;
      expect(putArg.password).toBe(btoa("s3cret"));
      expect(putArg.status).toBe("disconnected");
      expect(conn.color).toBe("#336791");
    });

    it("addConnection 空密码编码仍为空", () => {
      const { result } = renderHook(() => useLocalDatabase());
      act(() => {
        result.current.addConnection({
          name: "No PW", type: "redis", host: "127.0.0.1", port: 6379,
          database: "0", username: "", password: "",
        });
      });
      const putArg = mockIdbPut.mock.calls[0][1] as Record<string, unknown>;
      expect(putArg.password).toBe("");
    });

    it("updateConnection: 合并更新并重新持久化", () => {
      const { result } = renderHook(() => useLocalDatabase());
      const conn = addOne(result);
      mockIdbPut.mockClear();
      act(() => {
        result.current.updateConnection(conn.id, { port: 5433, name: "Renamed" });
      });
      const updated = result.current.connections.find((c) => c.id === conn.id);
      expect(updated?.port).toBe(5433);
      expect(updated?.name).toBe("Renamed");
      expect(mockIdbPut).toHaveBeenCalledTimes(1);
    });

    it("removeConnection 非活跃连接: 仅删除", async () => {
      const { result } = renderHook(() => useLocalDatabase());
      const conn = addOne(result);
      await act(async () => {
        await result.current.removeConnection(conn.id);
      });
      expect(result.current.connections).toHaveLength(0);
      expect(mockIdbDelete).toHaveBeenCalledWith("dbConnections", conn.id);
      expect(result.current.activeConnectionId).toBeNull();
    });

    it("removeConnection 活跃连接: 重置 tables/selectedTable/tableData/activeId", async () => {
      vi.useFakeTimers();
      const { result } = renderHook(() => useLocalDatabase());
      const conn = addOne(result);
      // 先连接 (mock 路径)
      await withTimers(() => result.current.connectDB(conn.id), 2100);
      expect(result.current.activeConnectionId).toBe(conn.id);
      expect(result.current.tables.length).toBe(5);

      await act(async () => {
        await result.current.removeConnection(conn.id);
      });
      expect(result.current.activeConnectionId).toBeNull();
      expect(result.current.tables).toEqual([]);
      expect(result.current.selectedTable).toBeNull();
      expect(result.current.tableData).toEqual([]);
      expect(mockToast.success).toHaveBeenCalledWith("连接已删除");
    });
  });

  // ----------------------------------------------------------
  // connectDB / disconnectDB
  // ----------------------------------------------------------
  describe("connectDB / disconnectDB", () => {
    it("未知 id: 不崩溃, 无 toast", async () => {
      const { result } = renderHook(() => useLocalDatabase());
      await act(async () => {
        await result.current.connectDB("ghost");
      });
      expect(mockToast.success).not.toHaveBeenCalled();
    });

    it("真实 API 成功: connected + 拉取 tables + 持久化", async () => {
      const tables = [
        { name: "t1", schema: "s", rowCount: 3, sizeBytes: 100, columns: [] },
      ];
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
        if (String(url).endsWith("/connect")) return jsonRes({ ok: true });
        return jsonRes(tables);
      });
      mockGetAPIConfig.mockReturnValue({ ...DEFAULT_API_CONFIG, enableBackend: true });
      const { result } = renderHook(() => useLocalDatabase());
      const conn = addOne(result);
      await act(async () => {
        await result.current.connectDB(conn.id);
      });
      expect(result.current.connections[0].status).toBe("connected");
      expect(result.current.activeConnectionId).toBe(conn.id);
      expect(result.current.tables).toEqual(tables);
      expect(mockToast.success).toHaveBeenCalledWith("已连接: PG Test");
      fetchSpy.mockRestore();
    });

    it("mock 路径: MOCK_TABLES 装载 + activeConnection + stats 聚合", async () => {
      vi.useFakeTimers();
      const { result } = renderHook(() => useLocalDatabase());
      const conn = addOne(result);
      expect(result.current.connections[0].status).toBe("disconnected");
      await withTimers(() => result.current.connectDB(conn.id), 2100);
      expect(result.current.connections[0].status).toBe("connected");
      expect(result.current.activeConnectionId).toBe(conn.id);
      expect(result.current.tables).toHaveLength(5);
      expect(result.current.activeConnection?.id).toBe(conn.id);
      expect(mockToast.success).toHaveBeenCalledWith("已连接: PG Test (模拟模式)");
      // stats
      expect(result.current.stats.connectedCount).toBe(1);
      expect(result.current.stats.totalTables).toBe(5);
      expect(result.current.stats.totalTableRows).toBe(5 + 5 + 128456 + 8 + 3456);
      expect(result.current.stats.totalConnections).toBe(1);
    });

    it("disconnectDB 活跃连接: 状态复位 + 上下文清空", async () => {
      vi.useFakeTimers();
      const { result } = renderHook(() => useLocalDatabase());
      const conn = addOne(result);
      await withTimers(() => result.current.connectDB(conn.id), 2100);
      act(() => {
        result.current.setSelectedTable(result.current.tables[0]);
      });
      await withTimers(() => result.current.disconnectDB(conn.id), 100);
      expect(result.current.connections[0].status).toBe("disconnected");
      expect(result.current.activeConnectionId).toBeNull();
      expect(result.current.tables).toEqual([]);
      expect(result.current.selectedTable).toBeNull();
      expect(mockToast.info).toHaveBeenCalledWith("已断开连接");
    });

    it("disconnectDB 非活跃连接: 仅改状态", async () => {
      vi.useFakeTimers();
      const { result } = renderHook(() => useLocalDatabase());
      const conn = addOne(result);
      await withTimers(() => result.current.disconnectDB(conn.id), 100);
      expect(result.current.connections[0].status).toBe("disconnected");
      expect(result.current.activeConnectionId).toBeNull();
    });
  });

  // ----------------------------------------------------------
  // loadTableData
  // ----------------------------------------------------------
  describe("loadTableData", () => {
    it("未连接时 no-op", async () => {
      const { result } = renderHook(() => useLocalDatabase());
      await act(async () => {
        await result.current.loadTableData("core.models");
      });
      expect(result.current.tableData).toEqual([]);
      expect(result.current.tableDataLoading).toBe(false);
    });

    it("真实 API 成功: 直接装载返回数据", async () => {
      const fetchSpy = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValue(jsonRes([{ id: "x", name: "y" }]));
      mockGetAPIConfig.mockReturnValue({ ...DEFAULT_API_CONFIG, enableBackend: true });
      const { result } = renderHook(() => useLocalDatabase());
      const conn = addOne(result);
      // 连接走真实 API
      const tables = [{ name: "t", schema: "s", rowCount: 1, sizeBytes: 1, columns: [] }];
      fetchSpy.mockImplementation(async (url) =>
        String(url).endsWith("/connect") ? jsonRes({}) : jsonRes(tables),
      );
      await act(async () => {
        await result.current.connectDB(conn.id);
      });
      fetchSpy.mockResolvedValue(jsonRes([{ id: "x", name: "y" }]));
      await act(async () => {
        await result.current.loadTableData("t");
      });
      expect(result.current.tableData).toEqual([{ id: "x", name: "y" }]);
      expect(result.current.tableDataLoading).toBe(false);
      fetchSpy.mockRestore();
    });

    it("mock 路径: core.models 返回 5 行; limit 生效; 未知表返回空", async () => {
      vi.useFakeTimers();
      const { result } = renderHook(() => useLocalDatabase());
      const conn = addOne(result);
      await withTimers(() => result.current.connectDB(conn.id), 2100);

      await withTimers(() => result.current.loadTableData("core.models"), 700);
      expect(result.current.tableData).toHaveLength(5);
      expect(result.current.tableData[0].name).toBe("LLaMA-70B");
      expect(result.current.tableDataLoading).toBe(false);

      await withTimers(() => result.current.loadTableData("core.models", 2), 700);
      expect(result.current.tableData).toHaveLength(2);

      await withTimers(() => result.current.loadTableData("no.such_table"), 700);
      expect(result.current.tableData).toEqual([]);
    });
  });

  // ----------------------------------------------------------
  // executeQuery
  // ----------------------------------------------------------
  describe("executeQuery", () => {
    const connect = async (result: { current: ReturnType<typeof useLocalDatabase> }) => {
      const conn = addOne(result);
      await withTimers(() => result.current.connectDB(conn.id), 2100);
      return conn;
    };

    it("空查询 (空串/纯空格) 不执行", async () => {
      const { result } = renderHook(() => useLocalDatabase());
      await act(async () => {
        await result.current.executeQuery("");
        await result.current.executeQuery("   ");
      });
      expect(mockToast.error).not.toHaveBeenCalled();
      expect(mockToast.success).not.toHaveBeenCalled();
    });

    it("未连接: 提示错误且查询状态复位", async () => {
      const { result } = renderHook(() => useLocalDatabase());
      await act(async () => {
        await result.current.executeQuery("SELECT 1;");
      });
      expect(mockToast.error).toHaveBeenCalledWith("请先连接数据库");
      expect(result.current.querying).toBe(false);
    });

    it("无参调用使用默认 sqlInput", async () => {
      vi.useFakeTimers();
      const { result } = renderHook(() => useLocalDatabase());
      await connect(result);
      await withTimers(() => result.current.executeQuery(), 800);
      expect(result.current.queryResults[0].sql).toContain("SELECT * FROM core.models LIMIT 10;");
    });

    it("真实 API 成功: 结果装载 + 历史入库 + 成功 toast", async () => {
      vi.useFakeTimers();
      const qr = {
        id: "qr-1", sql: "SELECT 1", columns: ["1"], rows: [{ "1": 1 }],
        rowCount: 1, executionTimeMs: 3.5, executedAt: 1,
      };
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
        const u = String(url);
        if (u.endsWith("/connect")) return jsonRes({});
        if (u.endsWith("/tables")) return jsonRes([]);
        return jsonRes(qr);
      });
      mockGetAPIConfig.mockReturnValue({ ...DEFAULT_API_CONFIG, enableBackend: true });
      const { result } = renderHook(() => useLocalDatabase());
      const conn = addOne(result);
      await act(async () => {
        await result.current.connectDB(conn.id);
      });
      await act(async () => {
        await result.current.executeQuery("SELECT 1");
      });
      expect(result.current.queryResults[0].rowCount).toBe(1);
      expect(mockIdbPut).toHaveBeenCalledWith(
        "queryHistory",
        expect.objectContaining({ id: "qr-1" }),
      );
      expect(mockToast.success).toHaveBeenCalledWith(
        expect.stringContaining("查询完成: 1 行"),
      );
      fetchSpy.mockRestore();
    });

    it("真实 API 返回带 error 的结果: toast.error", async () => {
      vi.useFakeTimers();
      const qr = {
        id: "qr-err", sql: "SELEVT 1", columns: [], rows: [], rowCount: 0,
        executionTimeMs: 1, executedAt: 1, error: "syntax error near SELEVT",
      };
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
        const u = String(url);
        if (u.endsWith("/connect")) return jsonRes({});
        if (u.endsWith("/tables")) return jsonRes([]);
        return jsonRes(qr);
      });
      mockGetAPIConfig.mockReturnValue({ ...DEFAULT_API_CONFIG, enableBackend: true });
      const { result } = renderHook(() => useLocalDatabase());
      const conn = addOne(result);
      await act(async () => {
        await result.current.connectDB(conn.id);
      });
      await act(async () => {
        await result.current.executeQuery("SELEVT 1");
      });
      expect(mockToast.error).toHaveBeenCalledWith(
        "查询错误: syntax error near SELEVT",
      );
      expect(result.current.queryHistory).toHaveLength(1);
      fetchSpy.mockRestore();
    });

    it("mock: SELECT 已知表 → 行数据与列名", async () => {
      vi.useFakeTimers();
      const { result } = renderHook(() => useLocalDatabase());
      await connect(result);
      await withTimers(() => result.current.executeQuery("SELECT * FROM core.agents LIMIT 3;"), 800);
      const r = result.current.queryResults[0];
      expect(r.rowCount).toBe(3);
      expect(r.columns).toContain("name_cn");
      expect(r.rows[0].role).toBe("core");
    });

    it("mock: SELECT 未知表 + count() → count 行", async () => {
      vi.useFakeTimers();
      const { result } = renderHook(() => useLocalDatabase());
      await connect(result);
      await withTimers(
        () => result.current.executeQuery("SELECT COUNT(*) AS c FROM mystery.table;"),
        800,
      );
      const r = result.current.queryResults[0];
      // 含 count( 但 FROM 表未匹配 → count 分支
      expect(r.columns).toEqual(["count"]);
      expect(r.rows[0].count).toBe(128456);
    });

    it("mock: SELECT 未知表 (无 count) → generic 行", async () => {
      vi.useFakeTimers();
      const { result } = renderHook(() => useLocalDatabase());
      await connect(result);
      await withTimers(() => result.current.executeQuery("SELECT * FROM whatever;"), 800);
      const r = result.current.queryResults[0];
      expect(r.columns).toEqual(["id", "name", "status", "latency_ms", "created_at"]);
      expect(r.rowCount).toBeGreaterThan(0);
    });

    it("mock: INSERT/UPDATE/DELETE → affected_rows", async () => {
      vi.useFakeTimers();
      const { result } = renderHook(() => useLocalDatabase());
      await connect(result);
      await withTimers(() => result.current.executeQuery("INSERT INTO core.models VALUES (1)"), 800);
      const r = result.current.queryResults[0];
      expect(r.columns).toEqual(["affected_rows"]);
      expect(r.rows[0].affected_rows).toBeGreaterThanOrEqual(1);
    });

    it("mock: 非 DML 且含 error 的 SQL → 结果带 error 并 toast", async () => {
      vi.useFakeTimers();
      const { result } = renderHook(() => useLocalDatabase());
      await connect(result);
      // 错误分支仅对非 select/insert/update/delete 开头的语句可达
      await withTimers(() => result.current.executeQuery("MERGE error INTO x;"), 800);
      const r = result.current.queryResults[0];
      expect(r.error).toContain("syntax error");
      expect(mockToast.error).toHaveBeenCalledWith(
        expect.stringContaining("查询错误:"),
      );
    });

    it("查询历史: 新结果插入头部, 历史与结果均持久化到 IndexedDB", async () => {
      vi.useFakeTimers();
      const { result } = renderHook(() => useLocalDatabase());
      await connect(result);
      await withTimers(() => result.current.executeQuery("SELECT * FROM infra.nodes;"), 800);
      await withTimers(() => result.current.executeQuery("SELECT * FROM audit.operations;"), 800);
      expect(result.current.queryHistory[0].sql).toContain("audit.operations");
      expect(result.current.queryHistory.length).toBe(2);
      expect(mockIdbPut).toHaveBeenCalledWith(
        "queryHistory",
        expect.objectContaining({ sql: expect.stringContaining("audit.operations") }),
      );
    });

    it("executeTemplate 加载模板 SQL 不执行", () => {
      const { result } = renderHook(() => useLocalDatabase());
      const tpl = result.current.sqlTemplates[1];
      act(() => {
        result.current.executeTemplate(tpl);
      });
      expect(result.current.sqlInput).toBe(tpl.sql);
      expect(result.current.queryResults).toHaveLength(0);
      expect(mockToast.info).toHaveBeenCalledWith(`已加载模板: ${tpl.label}`);
    });

    it("clearQueryHistory 清空结果与历史并 idbClear", async () => {
      vi.useFakeTimers();
      const { result } = renderHook(() => useLocalDatabase());
      await connect(result);
      await withTimers(() => result.current.executeQuery("SELECT * FROM infra.nodes;"), 800);
      await act(async () => {
        await result.current.clearQueryHistory();
      });
      expect(result.current.queryHistory).toEqual([]);
      expect(result.current.queryResults).toEqual([]);
      expect(mockIdbClear).toHaveBeenCalledWith("queryHistory");
    });
  });

  // ----------------------------------------------------------
  // 备份与恢复
  // ----------------------------------------------------------
  describe("备份与恢复", () => {
    const connect = async (result: { current: ReturnType<typeof useLocalDatabase> }) => {
      const conn = addOne(result);
      await withTimers(() => result.current.connectDB(conn.id), 2100);
      return conn;
    };

    it("createBackup 未知连接 no-op", async () => {
      const { result } = renderHook(() => useLocalDatabase());
      await act(async () => {
        await result.current.createBackup("ghost");
      });
      expect(result.current.backups).toEqual([]);
      expect(mockToast.info).not.toHaveBeenCalled();
    });

    it("真实 API 备份成功: 直接入库", async () => {
      const backup = {
        id: "bk-1", connectionId: "x", connectionName: "PG",
        type: "postgresql", fileName: "dump.sql", sizeBytes: 1, createdAt: 1, status: "completed",
      };
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
        const u = String(url);
        if (u.endsWith("/connect")) return jsonRes({});
        if (u.endsWith("/tables")) return jsonRes([]);
        return jsonRes(backup);
      });
      mockGetAPIConfig.mockReturnValue({ ...DEFAULT_API_CONFIG, enableBackend: true });
      const { result } = renderHook(() => useLocalDatabase());
      const conn = addOne(result);
      await act(async () => {
        await result.current.connectDB(conn.id);
      });
      await act(async () => {
        await result.current.createBackup(conn.id);
      });
      expect(result.current.backups[0].id).toBe("bk-1");
      expect(mockToast.success).toHaveBeenCalledWith("备份完成");
      fetchSpy.mockRestore();
    });

    it("mock 备份: 文件名/大小/状态正确", async () => {
      vi.useFakeTimers();
      const { result } = renderHook(() => useLocalDatabase());
      const conn = await connect(result);
      await withTimers(() => result.current.createBackup(conn.id), 4100);
      const bk = result.current.backups[0];
      expect(bk.connectionId).toBe(conn.id);
      expect(bk.connectionName).toBe("PG Test");
      expect(bk.type).toBe("postgresql");
      expect(bk.fileName).toMatch(/^yyc3_postgresql_\d{4}-\d{2}-\d{2}\.sql$/);
      expect(bk.status).toBe("completed");
      expect(bk.sizeBytes).toBeGreaterThan(0);
      expect(mockToast.success).toHaveBeenCalledWith(
        expect.stringContaining("备份完成: yyc3_postgresql_"),
      );
    });

    it("restoreBackup 未知 id no-op", async () => {
      const { result } = renderHook(() => useLocalDatabase());
      await act(async () => {
        await result.current.restoreBackup("ghost");
      });
      expect(mockToast.success).not.toHaveBeenCalled();
    });

    it("真实 API 恢复成功", async () => {
      const backup = {
        id: "bk-9", connectionId: "x", connectionName: "PG", type: "postgresql" as const,
        fileName: "dump.sql", sizeBytes: 1, createdAt: 1, status: "completed" as const,
      };
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
        if (String(url).endsWith("/restore")) return jsonRes({});
        return jsonRes(backup);
      });
      mockGetAPIConfig.mockReturnValue({ ...DEFAULT_API_CONFIG, enableBackend: true });
      const { result } = renderHook(() => useLocalDatabase());
      const conn = addOne(result);
      // createBackup 走真实 API 生成 backups 条目
      await act(async () => {
        await result.current.createBackup(conn.id);
      });
      expect(result.current.backups[0].id).toBe("bk-9");
      await act(async () => {
        await result.current.restoreBackup("bk-9");
      });
      expect(mockToast.success).toHaveBeenCalledWith("恢复完成");
      fetchSpy.mockRestore();
    });

    it("mock 恢复: toast 含文件名 (模拟)", async () => {
      vi.useFakeTimers();
      const { result } = renderHook(() => useLocalDatabase());
      const conn = await connect(result);
      await withTimers(() => result.current.createBackup(conn.id), 4100);
      const bkId = result.current.backups[0].id;
      await withTimers(() => result.current.restoreBackup(bkId), 5100);
      expect(mockToast.success).toHaveBeenCalledWith(
        expect.stringContaining("(模拟)"),
      );
    });

    it("deleteBackup 移除条目", async () => {
      vi.useFakeTimers();
      const { result } = renderHook(() => useLocalDatabase());
      const conn = addOne(result);
      await withTimers(() => result.current.connectDB(conn.id), 2100);
      await withTimers(() => result.current.createBackup(conn.id), 4100);
      expect(result.current.backups).toHaveLength(1);
      const bkId = result.current.backups[0].id;
      act(() => {
        result.current.deleteBackup(bkId);
      });
      expect(result.current.backups).toHaveLength(0);
      expect(mockToast.success).toHaveBeenCalledWith("备份已删除");
    });
  });

  // ----------------------------------------------------------
  // 其他导出
  // ----------------------------------------------------------
  describe("其他导出", () => {
    it("sqlTemplates 10 个, 覆盖 3 类 dbType", () => {
      const { result } = renderHook(() => useLocalDatabase());
      expect(result.current.sqlTemplates).toHaveLength(10);
      const dbTypes = new Set(result.current.sqlTemplates.map((t) => t.dbType));
      expect(dbTypes.has("postgresql")).toBe(true);
      expect(dbTypes.has("redis")).toBe(true);
      expect(dbTypes.has("all")).toBe(true);
    });

    it("setActiveConnectionId 直接驱动 activeConnection", () => {
      const { result } = renderHook(() => useLocalDatabase());
      const conn = addOne(result);
      act(() => {
        result.current.setActiveConnectionId(conn.id);
      });
      expect(result.current.activeConnection?.id).toBe(conn.id);
      act(() => {
        result.current.setActiveConnectionId(null);
      });
      expect(result.current.activeConnection).toBeNull();
    });

    it("setSelectedTable 更新选中表", () => {
      const { result } = renderHook(() => useLocalDatabase());
      const table = {
        name: "x", schema: "s", rowCount: 1, sizeBytes: 1, columns: [],
      };
      act(() => {
        result.current.setSelectedTable(table);
      });
      expect(result.current.selectedTable?.name).toBe("x");
    });
  });
});
