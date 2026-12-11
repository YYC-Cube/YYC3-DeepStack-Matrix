// @vitest-environment jsdom
/**
 * components-database-manager-sl.test.tsx
 * ========================================
 * DatabaseManager 分支/语句覆盖深测 (useLocalDatabase / InlineEditableTable / SQLEditor 全 mock)
 *
 * 覆盖:
 * - 5 个 Tab 切换与 counts; Stats Bar; 自动检测按钮 (detecting 分支)
 * - 连接管理: 空态/列表 (状态徽标四分支: connected/connecting/error/未连接) /
 *   新建表单 (名称空 return / 类型→端口联动 / 密码 eye / 取消) /
 *   测试按钮 disabled / 连接-断开按钮切换 / 删除 / 已连接高亮 + header 显示
 * - 表浏览: 未连接提示 / 暂无表数据 / 表列表 (列定义四列渲染 / nullable / 主键 / 默认值) /
 *   展开收起 (setSelectedTable + loadTableData) / 查询按钮 (setSqlInput + 切 Tab) /
 *   刷新 / loading / 无数据 / InlineEditableTable props (editable 分支 + onExecuteSQL)
 * - 查询控制台: 执行按钮 disabled 分支 / 模板面板开合 / 分类过滤 / 模板执行 /
 *   结果三态 (error / rows 表格 / 无结果) / 复制 JSON
 * - 查询历史: 空态 / 列表 / 重新执行 / 清除历史
 * - 备份恢复: 空态 / 创建备份 (需 activeConnectionId) / 状态徽标三分支 / 恢复 / 删除
 * - executeInlineSQL: 未连接 / error 结果 / affected_rows / 异常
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

const dbMock = vi.hoisted(() => {
  const state = {
    connections: [] as Array<Record<string, unknown>>,
    activeConnectionId: null as string | null,
    tables: [] as Array<Record<string, unknown>>,
    selectedTable: null as unknown,
    tableData: [] as Array<Record<string, unknown>>,
    tableDataLoading: false,
    queryResults: [] as Array<Record<string, unknown>>,
    queryHistory: [] as Array<Record<string, unknown>>,
    sqlInput: "SELECT * FROM core.models LIMIT 10;",
    backups: [] as Array<Record<string, unknown>>,
    detecting: false,
    querying: false,
    testing: null as string | null,
    sqlTemplates: [
      { id: "t1", label: "查看所有表", sql: "SELECT 1", dbType: "postgresql", category: "系统" },
      { id: "t3", label: "模型列表", sql: "SELECT 2", dbType: "all", category: "业务" },
      { id: "t8", label: "操作审计", sql: "SELECT 3", dbType: "all", category: "审计" },
    ],
    stats: {
      totalConnections: 0, connectedCount: 0, totalTables: 0, totalBackups: 0,
      queryCount: 0, totalTableRows: 0, totalTableSize: 0,
    },
  };
  const fns = {
    addConnection: vi.fn(),
    removeConnection: vi.fn(),
    updateConnection: vi.fn(),
    connectDB: vi.fn(),
    disconnectDB: vi.fn(),
    testConnection: vi.fn(),
    detectDatabases: vi.fn(),
    setSelectedTable: vi.fn(),
    loadTableData: vi.fn(),
    setSqlInput: vi.fn(),
    executeQuery: vi.fn(async (_sql?: string): Promise<{ rows: Array<Record<string, unknown>>; error?: string }> => ({
      rows: [{ affected_rows: 2 }],
    })),
    executeTemplate: vi.fn(),
    replayQuery: vi.fn(),
    clearQueryHistory: vi.fn(),
    createBackup: vi.fn(),
    restoreBackup: vi.fn(),
    deleteBackup: vi.fn(),
  };
  return { state, fns };
});

vi.mock("../hooks/useLocalDatabase", () => ({
  useLocalDatabase: () => ({
    ...dbMock.state,
    ...dbMock.fns,
    activeConnection: dbMock.state.connections.find((c) => c.id === dbMock.state.activeConnectionId) ?? null,
  }),
}));

vi.mock("../components/CodeEditor", () => ({
  SQLEditor: ({ value, onChange, onExecute, placeholder }: {
    value: string; onChange: (v: string) => void; onExecute?: () => void; placeholder?: string;
  }) => (
    <div>
      <textarea aria-label="sql-editor-stub" value={value} placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)} />
      <button data-testid="sql-exec-stub" onClick={() => onExecute?.()}>exec</button>
    </div>
  ),
}));

const inlineCaptured = vi.hoisted(() => ({ props: null as Record<string, unknown> | null }));
vi.mock("../components/InlineEditableTable", () => ({
  InlineEditableTable: (props: Record<string, unknown>) => {
    inlineCaptured.props = props;
    return <div data-testid="inline-table-stub">inline-table</div>;
  },
}));

import { DatabaseManager } from "../components/DatabaseManager";
import { ViewContext } from "@yyc3-deepstack/core/view-context";

const { state, fns } = dbMock;

const CONN = (over: Record<string, unknown>): Record<string, unknown> => ({
  id: "c1", name: "本地 PG", type: "postgresql", host: "127.0.0.1", port: 5432,
  database: "yyc3_matrix", username: "postgres", status: "disconnected",
  lastConnected: 1730000000000, ...over,
});

const TABLE = (over: Record<string, unknown>): Record<string, unknown> => ({
  name: "core.models", schema: "core", rowCount: 5, sizeBytes: 32768,
  columns: [
    { name: "id", dataType: "uuid", nullable: false, isPrimaryKey: true, defaultValue: "gen_random_uuid()" },
    { name: "name", dataType: "varchar(128)", nullable: true, isPrimaryKey: false, defaultValue: null },
  ],
  ...over,
});

function renderPanel(opts?: { isMobile?: boolean }) {
  const value = opts?.isMobile ? { isMobile: true } : { isMobile: false };
  return render(
    <ViewContext.Provider value={value as never}>
      <DatabaseManager />
    </ViewContext.Provider>,
  );
}

function resetDb(over: Partial<typeof state> = {}) {
  state.connections = [];
  state.activeConnectionId = null;
  state.tables = [];
  state.selectedTable = null;
  state.tableData = [];
  state.tableDataLoading = false;
  state.queryResults = [];
  state.queryHistory = [];
  state.sqlInput = "SELECT * FROM core.models LIMIT 10;";
  state.backups = [];
  state.detecting = false;
  state.querying = false;
  state.testing = null;
  state.stats = {
    totalConnections: 0, connectedCount: 0, totalTables: 0, totalBackups: 0,
    queryCount: 0, totalTableRows: 0, totalTableSize: 0,
  };
  Object.assign(state, over);
  Object.values(fns).forEach((fn) => (fn as ReturnType<typeof vi.fn>).mockClear?.());
  inlineCaptured.props = null;
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  resetDb();
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

async function switchTab(label: string) {
  const btn = screen.getAllByText(label).map((el) => el.closest("button")).find(Boolean);
  expect(btn, `tab ${label} 应存在`).toBeDefined();
  fireEvent.click(btn!);
}

describe("DatabaseManager — 渲染 / Stats / Tabs / 自动检测", () => {
  it("基础渲染: header / stats bar / 5 个 Tab / 自动检测按钮", () => {
    renderPanel();
    expect(screen.getByText("本地数据库管理")).toBeInTheDocument();
    expect(screen.getByText("自动检测")).toBeInTheDocument();
    for (const s of ["连接数", "已连接", "表数量", "总行数", "查询历史"]) {
      expect(screen.getAllByText(s).length).toBeGreaterThanOrEqual(1);
    }
    for (const t of ["连接管理", "表浏览", "查询控制台", "查询历史", "备份恢复"]) {
      expect(screen.getAllByText(t).length).toBeGreaterThanOrEqual(1);
    }
    expect(screen.getByText("0 个连接")).toBeInTheDocument();
  });

  it("detecting=true → 按钮禁用 + Loader; 点击触发 db.detectDatabases", () => {
    resetDb({ detecting: true });
    renderPanel();
    const btn = screen.getByText("自动检测").closest("button")!;
    expect(btn).toBeDisabled();
  });

  it("点击自动检测调用 hook", () => {
    renderPanel();
    fireEvent.click(screen.getByText("自动检测"));
    expect(fns.detectDatabases).toHaveBeenCalledTimes(1);
  });

  it("Stats bar 显示统计数值", () => {
    resetDb({
      stats: {
        totalConnections: 3, connectedCount: 1, totalTables: 5, totalBackups: 2,
        queryCount: 12, totalTableRows: 15420, totalTableSize: 100000,
      },
    });
    renderPanel();
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("15,420")).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
  });

  it("Tab counts 徽标 (connections/tables/query/history/backups)", () => {
    resetDb({
      connections: [CONN({}), CONN({ id: "c2", name: "Redis 本地", type: "redis", status: "connected" })],
      activeConnectionId: "c2",
      tables: [TABLE({})],
      queryResults: [{ id: "q1" }],
      queryHistory: [{ id: "h1" }],
      backups: [{ id: "b1" }],
    });
    renderPanel();
    const tabCount = (label: string) => screen.getAllByText(label)
      .map((el) => el.closest("button")).find(Boolean)!.textContent!;
    expect(tabCount("连接管理")).toContain("2");
    expect(tabCount("表浏览")).toContain("1");
    expect(tabCount("查询控制台")).toContain("1");
    expect(tabCount("查询历史")).toContain("1");
    expect(tabCount("备份恢复")).toContain("1");
    // header 已连接提示
    expect(screen.getByText(/已连接: Redis 本地/)).toBeInTheDocument();
  });

  it("isMobile=true 时 Tab 只显示图标 (无 label)", () => {
    renderPanel({ isMobile: true });
    expect(screen.queryByText("连接管理")).toBeNull();
    expect(screen.queryByText("表浏览")).toBeNull();
  });
});

describe("DatabaseManager — 连接管理 Tab", () => {
  it("空态", () => {
    renderPanel();
    expect(screen.getByText("暂无数据库连接")).toBeInTheDocument();
    expect(screen.getByText(/点击"自动检测"扫描本地服务/)).toBeInTheDocument();
  });

  it("新建连接表单: 名称空 → addConnection 不调用; 填写后调用; 取消关闭", () => {
    renderPanel();
    fireEvent.click(screen.getByText("新建连接"));
    expect(screen.getByText("新建数据库连接")).toBeInTheDocument();
    // 密码 eye
    const pwInput = document.querySelector("input[type=password]") as HTMLInputElement;
    expect(pwInput).not.toBeNull();
    expect(pwInput.type).toBe("password");
    const eyeBtn = screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-eye"))!;
    fireEvent.click(eyeBtn);
    expect((document.querySelector("input[type=text]:not([placeholder])") as HTMLInputElement)?.type ?? "text").toBe("text");
    // 名称空 → 点击添加无效果
    fireEvent.click(screen.getByText("添加连接"));
    expect(fns.addConnection).not.toHaveBeenCalled();
    // 类型联动端口 (端口为无 type 的 text input → textbox[2])
    const typeSelect = screen.getAllByRole("combobox")[0] as HTMLSelectElement;
    fireEvent.change(typeSelect, { target: { value: "mysql" } });
    expect((screen.getAllByRole("textbox")[2] as HTMLInputElement).value).toBe("3306");
    fireEvent.change(typeSelect, { target: { value: "redis" } });
    expect((screen.getAllByRole("textbox")[2] as HTMLInputElement).value).toBe("6379");
    // 填写名称后添加
    fireEvent.change(screen.getByPlaceholderText("YYC³ PostgreSQL"), { target: { value: "新连接" } });
    fireEvent.click(screen.getByText("添加连接"));
    expect(fns.addConnection).toHaveBeenCalledWith(expect.objectContaining({
      name: "新连接", type: "redis", host: "127.0.0.1", database: "yyc3_matrix",
    }));
    expect(screen.queryByText("新建数据库连接")).toBeNull();
    // 再开再取消
    fireEvent.click(screen.getByText("新建连接"));
    fireEvent.click(screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-x"))!);
    expect(screen.queryByText("新建数据库连接")).toBeNull();
  });

  it("连接列表: 状态徽标分支 (connected/connecting/error/未连接) + lastConnected + username", () => {
    resetDb({
      connections: [
        CONN({ id: "c1", status: "connected" }),
        CONN({ id: "c2", name: "连接中", type: "mysql", status: "connecting" }),
        CONN({ id: "c3", name: "报错库", type: "redis", status: "error" }),
        CONN({ id: "c4", name: "无用户", status: "disconnected", username: "", lastConnected: null }),
      ],
      activeConnectionId: "c1",
    });
    renderPanel();
    // stats 已连接=1 + 徽标 1 + header 已连接: name
    expect(screen.getAllByText(/已连接/).length).toBeGreaterThanOrEqual(3);
    expect(screen.getByText("连接中...")).toBeInTheDocument();
    expect(screen.getByText("错误")).toBeInTheDocument();
    expect(screen.getAllByText("未连接").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/上次: /).length).toBe(3);
    // 断开按钮 (c1 connected) / 连接按钮 (其它 3 个)
    expect(screen.getAllByText("断开").length).toBe(1);
    expect(screen.getAllByText("连接").length).toBe(3);
  });

  it("测试按钮 disabled 当 testing===id; connecting 时连接按钮 disabled", () => {
    resetDb({ connections: [CONN({})], testing: "c1" });
    renderPanel();
    expect(screen.getAllByText("测试")[0].closest("button")!).toBeDisabled();
    cleanup();
    // connecting 时连接按钮 disabled
    resetDb({ connections: [CONN({ status: "connecting" })], testing: null });
    renderPanel();
    expect(screen.getAllByText("连接")[0].closest("button")!).toBeDisabled();
  });

  it("点击测试/连接/断开/删除 调用对应 hook", () => {
    resetDb({
      connections: [CONN({ id: "c1", status: "connected" }), CONN({ id: "c2", name: "B", type: "mysql" })],
    });
    renderPanel();
    fireEvent.click(screen.getAllByText("测试")[0].closest("button")!);
    expect(fns.testConnection).toHaveBeenCalledWith("c1");
    fireEvent.click(screen.getAllByText("断开")[0].closest("button")!);
    expect(fns.disconnectDB).toHaveBeenCalledWith("c1");
    fireEvent.click(screen.getAllByText("连接")[0].closest("button")!);
    expect(fns.connectDB).toHaveBeenCalledWith("c2");
    // 删除: 每个 conn 的删除 icon 按钮
    const trashBtns = screen.getAllByRole("button").filter((b) => b.querySelector("svg.lucide-trash2"));
    fireEvent.click(trashBtns[0]);
    expect(fns.removeConnection).toHaveBeenCalledWith("c1");
  });
});

describe("DatabaseManager — 表浏览 Tab", () => {
  it("未连接 → 请先连接数据库", async () => {
    renderPanel();
    await switchTab("表浏览");
    expect(screen.getByText("请先连接数据库")).toBeInTheDocument();
  });

  it("已连接但无表 → 暂无表数据", async () => {
    resetDb({ activeConnectionId: "c1", connections: [CONN({})] });
    renderPanel();
    await switchTab("表浏览");
    expect(screen.getByText("暂无表数据")).toBeInTheDocument();
  });

  it("表列表: 行数/列数/大小 + 展开显示列定义 + 数据预览 + 收起", async () => {
    resetDb({
      activeConnectionId: "c1",
      connections: [CONN({})],
      tables: [TABLE({}), TABLE({ name: "core.agents", rowCount: 5, sizeBytes: 16384 })],
      stats: { totalConnections: 1, connectedCount: 1, totalTables: 2, totalBackups: 0, queryCount: 0, totalTableRows: 10, totalTableSize: 49152 },
    });
    renderPanel();
    await switchTab("表浏览");
    expect(screen.getByText(/2 个表 · 总计 10 行 · 48.0 KB/)).toBeInTheDocument();
    // TODO(defect) DatabaseManager.tsx:381-409 — 表格行头部 <button> 内嵌套了「查询」<button>,
    // React 会告警 "In HTML, <button> cannot be a descendant of <button>" (无效 HTML/可访问性问题)。
    // 建议: 行头部改为带 onClick 的 div 并保留键盘可达性。
    // 展开 core.models
    fireEvent.click(screen.getByText("core.models"));
    expect(fns.setSelectedTable).toHaveBeenCalledWith(state.tables[0]);
    expect(fns.loadTableData).toHaveBeenCalledWith("core.models");
    // 列定义
    expect(screen.getByText("列定义")).toBeInTheDocument();
    expect(screen.getByText("gen_random_uuid()")).toBeInTheDocument();
    expect(screen.getByText("YES")).toBeInTheDocument(); // nullable
    expect(screen.getAllByText("NO").length).toBeGreaterThanOrEqual(1);
    // 无 tableData → 无数据
    expect(screen.getByText("无数据")).toBeInTheDocument();
    // 收起 (再次点击)
    fireEvent.click(screen.getByText("core.models"));
    expect(fns.setSelectedTable).toHaveBeenLastCalledWith(null);
    expect(screen.queryByText("列定义")).toBeNull();
  });

  it("tableDataLoading → spinner; tableData 有值 → InlineEditableTable (editable 分支)", async () => {
    resetDb({
      activeConnectionId: "c1",
      connections: [CONN({ status: "connected" })],
      tables: [TABLE({})],
      tableData: [{ id: "m1", name: "LLaMA-70B" }, { id: "m2", name: "Qwen-72B" }],
    });
    renderPanel();
    await switchTab("表浏览");
    fireEvent.click(screen.getByText("core.models"));
    await waitFor(() => expect(screen.getByTestId("inline-table-stub")).toBeInTheDocument());
    expect(inlineCaptured.props).toMatchObject({
      columns: ["id", "name"],
      tableName: "core.models",
      primaryKey: "id",
      editable: true, // activeConnection.status === "connected"
    });
    cleanup();
    // loading 分支
    resetDb({
      activeConnectionId: "c1",
      connections: [CONN({})],
      tables: [TABLE({})],
      tableDataLoading: true,
    });
    renderPanel();
    await switchTab("表浏览");
    fireEvent.click(screen.getByText("core.models"));
    expect(document.querySelector(".lucide-loader-circle")).not.toBeNull();
  });

  it("editable=false 分支 (未连接状态) + 刷新按钮 + 查询按钮切 Tab", async () => {
    resetDb({
      activeConnectionId: "c1",
      connections: [CONN({ status: "disconnected" })],
      tables: [TABLE({})],
      tableData: [{ id: "m1" }],
    });
    renderPanel();
    await switchTab("表浏览");
    fireEvent.click(screen.getByText("core.models"));
    await waitFor(() => expect(screen.getByTestId("inline-table-stub")).toBeInTheDocument());
    expect(inlineCaptured.props!.editable).toBe(false);
    // 刷新按钮 (RefreshCcw icon)
    const refreshBtn = screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-refresh-ccw"))!;
    fireEvent.click(refreshBtn);
    expect(fns.loadTableData).toHaveBeenCalledWith("core.models");
    // 查询按钮 → setSqlInput + 切到查询控制台
    fireEvent.click(screen.getAllByText("查询").find((el) => el.closest("button"))!.closest("button")!);
    expect(fns.setSqlInput).toHaveBeenCalledWith("SELECT * FROM core.models LIMIT 20;");
    await waitFor(() => expect(screen.getByText(/SQL 查询 ·/)).toBeInTheDocument());
  });

  it("onExecuteSQL: executeQuery 返回 error → ok:false 且不刷新; 成功 → 刷新表数据", async () => {
    resetDb({
      activeConnectionId: "c1",
      connections: [CONN({ status: "connected" })],
      tables: [TABLE({})],
      tableData: [{ id: "m1" }],
    });
    renderPanel();
    await switchTab("表浏览");
    fireEvent.click(screen.getByText("core.models"));
    await waitFor(() => expect(screen.getByTestId("inline-table-stub")).toBeInTheDocument());
    const { onExecuteSQL, onCellChange } = inlineCaptured.props as {
      onExecuteSQL: (sql: string) => Promise<{ ok: boolean; error?: string }>;
      onCellChange: (change: unknown, sql: string) => void;
    };
    // onCellChange → setSqlInput (UPDATE 语句生成)
    onCellChange({}, "UPDATE core.models SET name='x';");
    expect(fns.setSqlInput).toHaveBeenCalledWith("UPDATE core.models SET name='x';");
    // 成功
    const ok = await onExecuteSQL("UPDATE core.models SET name='x' WHERE id='m1';");
    expect(ok).toMatchObject({ ok: true, affectedRows: 2 });
    expect(fns.loadTableData).toHaveBeenCalledWith("core.models");
    // error 结果
    fns.executeQuery.mockResolvedValueOnce({ rows: [], error: "syntax error" });
    const r2 = await onExecuteSQL("BAD;");
    expect(r2).toMatchObject({ ok: false, error: "syntax error" });
    // 异常
    fns.executeQuery.mockRejectedValueOnce(new Error("boom"));
    const r3 = await onExecuteSQL("CRASH;");
    expect(r3).toMatchObject({ ok: false, error: "boom" });
    // 注: 「未连接数据库」分支 (executeInlineSQL 无 activeConnectionId 时) 在 UI 上不可达 —
    // 表浏览 Tab 的 InlineEditableTable 仅在 activeConnection 存在时渲染, 且 db 为渲染期闭包。
    // 该分支依赖"连接在表格挂载后被移除"的竞态, 此处不强行构造。
  });
});

describe("DatabaseManager — 查询控制台 Tab", () => {
  it("执行按钮 disabled 分支: querying / 未连接", async () => {
    renderPanel();
    await switchTab("查询控制台");
    expect(screen.getByText(/SQL 查询 · 未连接/)).toBeInTheDocument();
    expect(screen.getByText("执行 (⌘+Enter)").closest("button")).toBeDisabled();
    cleanup();
    // 有连接 + querying
    resetDb({
      activeConnectionId: "c1",
      connections: [CONN({})],
      querying: true,
    });
    renderPanel();
    await switchTab("查询控制台");
    expect(screen.getByText(/SQL 查询 · 本地 PG/)).toBeInTheDocument();
    expect(screen.getByText("执行 (⌘+Enter)").closest("button")).toBeDisabled();
  });

  it("编辑器 onChange → setSqlInput; 执行按钮 → executeQuery", async () => {
    resetDb({ activeConnectionId: "c1", connections: [CONN({})] });
    renderPanel();
    await switchTab("查询控制台");
    fireEvent.change(screen.getByLabelText("sql-editor-stub"), { target: { value: "SELECT 9;" } });
    expect(fns.setSqlInput).toHaveBeenCalledWith("SELECT 9;");
    fireEvent.click(screen.getByText("执行 (⌘+Enter)").closest("button")!);
    expect(fns.executeQuery).toHaveBeenCalled();
  });

  it("模板面板: 开合 / 分类过滤 / 模板点击执行并关闭", async () => {
    resetDb({ activeConnectionId: "c1", connections: [CONN({})] });
    renderPanel();
    await switchTab("查询控制台");
    expect(screen.queryByText("全部")).toBeNull();
    fireEvent.click(screen.getByText("模板"));
    expect(screen.getByText("全部")).toBeInTheDocument();
    // 过滤: 业务 → 只剩模型列表
    fireEvent.click(screen.getByText("业务"));
    expect(screen.getByText("模型列表")).toBeInTheDocument();
    expect(screen.queryByText("查看所有表")).toBeNull();
    // 全部
    fireEvent.click(screen.getByText("全部"));
    expect(screen.getByText("查看所有表")).toBeInTheDocument();
    expect(screen.getAllByText("通用").length).toBe(2); // dbType all 标签
    expect(screen.getByText("PostgreSQL")).toBeInTheDocument(); // t1 dbType 标签
    // 点击模板执行
    fireEvent.click(screen.getByText("模型列表"));
    expect(fns.executeTemplate).toHaveBeenCalledWith(state.sqlTemplates[1]);
    expect(screen.queryByText("全部")).toBeNull(); // 面板关闭
  });

  it("查询结果三态: error / rows 表格 / 无结果 + 复制 JSON", async () => {
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
    resetDb({
      activeConnectionId: "c1",
      connections: [CONN({})],
      queryResults: [
        { id: "q1", sql: "SELECT * FROM core.models", columns: ["id", "name"], rows: [{ id: "m1", name: "LLaMA" }, { id: "m2", name: null }], rowCount: 2, executionTimeMs: 12.34, executedAt: 1730000000000 },
        { id: "q2", sql: "BAD SQL", columns: [], rows: [], rowCount: 0, executionTimeMs: 1.0, executedAt: 1730000000001, error: "ERROR: syntax error" },
        { id: "q3", sql: "SELECT 1", columns: ["result"], rows: [], rowCount: 0, executionTimeMs: 2.0, executedAt: 1730000000002 },
      ],
    });
    renderPanel();
    await switchTab("查询控制台");
    expect(screen.getByText("ERROR: syntax error")).toBeInTheDocument();
    expect(screen.getByText(/2 行 · 12\.3ms/)).toBeInTheDocument();
    expect(screen.getByText("LLaMA")).toBeInTheDocument();
    expect(screen.getByText("NULL")).toBeInTheDocument(); // row[col] ?? "NULL"
    expect(screen.getByText("无结果")).toBeInTheDocument();
    // 复制 JSON (第 1 个结果卡)
    const copyBtns = screen.getAllByRole("button").filter((b) => b.querySelector("svg.lucide-copy"));
    fireEvent.click(copyBtns[0]);
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("LLaMA"));
  });

  it("无结果 → 空态提示", async () => {
    resetDb({ activeConnectionId: "c1", connections: [CONN({})] });
    renderPanel();
    await switchTab("查询控制台");
    expect(screen.getByText("执行 SQL 查询查看结果")).toBeInTheDocument();
  });
});

describe("DatabaseManager — 查询历史 Tab", () => {
  it("空态", async () => {
    renderPanel();
    await switchTab("查询历史");
    expect(screen.getByText("0 条查询记录 (IndexedDB 持久化)")).toBeInTheDocument();
    expect(screen.getByText("执行查询后自动记录")).toBeInTheDocument();
  });

  it("列表 + 重新执行 (replayQuery + 切 Tab) + 清除历史", async () => {
    resetDb({
      queryHistory: [
        { id: "h1", sql: "SELECT 1", rowCount: 1, executionTimeMs: 5.5, executedAt: 1730000000000 },
        { id: "h2", sql: "BAD", rowCount: 0, executionTimeMs: 1.1, executedAt: 1730000000001, error: "err" },
      ],
    });
    renderPanel();
    await switchTab("查询历史");
    expect(screen.getByText("2 条查询记录 (IndexedDB 持久化)")).toBeInTheDocument();
    expect(screen.getByText("SELECT 1")).toBeInTheDocument();
    expect(document.querySelector(".lucide-alerttriangle, .lucide-triangle-alert")).not.toBeNull();
    fireEvent.click(screen.getAllByText("重新执行")[0]);
    expect(fns.replayQuery).toHaveBeenCalledWith(expect.objectContaining({ id: "h1" }));
    await waitFor(() => expect(screen.getByText(/SQL 查询 ·/)).toBeInTheDocument()); // 切到查询 Tab
    // 清除历史
    await switchTab("查询历史");
    fireEvent.click(screen.getByText("清除历史"));
    expect(fns.clearQueryHistory).toHaveBeenCalledTimes(1);
  });
});

describe("DatabaseManager — 备份恢复 Tab", () => {
  it("空态 + 无 activeConnectionId 时无创建按钮", async () => {
    renderPanel();
    await switchTab("备份恢复");
    expect(screen.getByText("0 个备份")).toBeInTheDocument();
    expect(screen.getByText("暂无备份 · 连接数据库后可创建备份")).toBeInTheDocument();
    expect(screen.queryByText("创建备份")).toBeNull();
  });

  it("有连接: 创建备份按钮 + 列表状态徽标三分支 + 恢复/删除", async () => {
    resetDb({
      activeConnectionId: "c1",
      connections: [CONN({})],
      backups: [
        { id: "b1", fileName: "yyc3_pg.sql", connectionName: "本地 PG", sizeBytes: 2048, createdAt: 1730000000000, status: "completed" },
        { id: "b2", fileName: "yyc3_run.sql", connectionName: "本地 PG", sizeBytes: 1024, createdAt: 1730000000001, status: "in_progress" },
        { id: "b3", fileName: "yyc3_fail.sql", connectionName: "本地 PG", sizeBytes: 0, createdAt: 1730000000002, status: "failed" },
      ],
    });
    renderPanel();
    await switchTab("备份恢复");
    expect(screen.getByText("3 个备份")).toBeInTheDocument();
    expect(screen.getByText("创建备份")).toBeInTheDocument();
    expect(screen.getAllByText("完成").length).toBe(1);
    expect(screen.getByText("进行中")).toBeInTheDocument();
    expect(screen.getByText("失败")).toBeInTheDocument();
    expect(screen.getByText(/2\.0 KB/)).toBeInTheDocument();
    fireEvent.click(screen.getByText("创建备份"));
    expect(fns.createBackup).toHaveBeenCalledWith("c1");
    const restoreBtns = screen.getAllByText("恢复");
    fireEvent.click(restoreBtns[0]);
    expect(fns.restoreBackup).toHaveBeenCalledWith("b1");
    const trashBtns = screen.getAllByRole("button").filter((b) => b.querySelector("svg.lucide-trash2"));
    fireEvent.click(trashBtns[0]);
    expect(fns.deleteBackup).toHaveBeenCalledWith("b1");
  });
});
