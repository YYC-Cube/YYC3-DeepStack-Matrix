// @vitest-environment jsdom
/**
 * components-database-connection-panel-sl.test.tsx
 * ==================================================
 * DatabaseConnectionPanel 分支/语句覆盖深测
 *
 * 覆盖:
 * - 渲染: header / 默认连接卡 (元信息/密码掩码/状态) / 空态
 * - 密码显示/隐藏 (含空密码 "(空)" 分支)
 * - CRUD: 新建 (校验禁用/类型切换端口联动/默认值) / 编辑 (预填+保存) / 删除 / 重置
 * - 连接测试模拟: 成功 / 失败 (fake timers + Math.random spy)
 * - 导出 (Blob) / 导入 (FileReader 成功/失败)
 * - 连接池配置: 展开 / checkbox / 数值 clamp / 状态模拟 / 重置默认
 * - SQL 快速测试: SELECT/INSERT/SHOW/DESC 结果分支 / 危险操作拦截 / 历史 (去重+清除+回填)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, act } from "@testing-library/react";
import React from "react";

// ── mocks ──
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

vi.mock("@yyc3-deepstack/core/view-context", () => ({
  ViewContext: React.createContext<{ isMobile: boolean } | null>(null),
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

import { DatabaseConnectionPanel } from "../components/DatabaseConnectionPanel";
import { dbConnectionStore } from "../stores/dashboard-stores";
import { ViewContext } from "@yyc3-deepstack/core/view-context";
import { toast } from "sonner";

const POOL_KEY = "yyc3_db_pool_config";
const SQL_HISTORY_KEY = "yyc3_sql_history";

function renderPanel(opts?: { isMobile?: boolean }) {
  const value = opts?.isMobile ? { isMobile: true } : { isMobile: false };
  return render(
    <ViewContext.Provider value={value as never}>
      <DatabaseConnectionPanel />
    </ViewContext.Provider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  dbConnectionStore.reset();
  vi.stubGlobal("URL", {
    ...URL,
    createObjectURL: vi.fn(() => "blob:db-mock"),
    revokeObjectURL: vi.fn(),
  });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  cleanup();
});

describe("DatabaseConnectionPanel — 渲染与显示", () => {
  it("渲染 header 与默认两张连接卡 (PostgreSQL/Redis)", () => {
    renderPanel();
    expect(screen.getByText("数据库连接管理")).toBeInTheDocument();
    expect(screen.getByText(/连接配置 CRUD \+ 测试模拟/)).toBeInTheDocument();
    expect(screen.getByText("主数据库 (PostgreSQL)")).toBeInTheDocument();
    expect(screen.getByText("缓存 (Redis)")).toBeInTheDocument();
    expect(screen.getAllByText("PostgreSQL").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Redis")).toBeInTheDocument();
    expect(screen.getAllByText("localhost").length).toBe(2);
    expect(screen.getByText("5433")).toBeInTheDocument();
    expect(screen.getByText("6379")).toBeInTheDocument();
    expect(screen.getByText("yyc3_matrix")).toBeInTheDocument();
    expect(screen.getByText("admin")).toBeInTheDocument();
    expect(screen.getByText("sslmode=disable")).toBeInTheDocument();
    expect(screen.getAllByText("未连接").length).toBe(2);
    // 密码默认掩码 (两个连接)
    expect(screen.getAllByText("••••••").length).toBe(2);
    expect(screen.getByText("连接池配置")).toBeInTheDocument();
    expect(screen.getByText("SQL 快速测试")).toBeInTheDocument();
    expect(screen.getByText("2~10 连接")).toBeInTheDocument();
  });

  it("密码 eye 切换: 空密码显示 (空), 再切回掩码", () => {
    renderPanel();
    const eyeBtns = screen.getAllByRole("button").filter((b) => b.querySelector("svg.lucide-eye"));
    expect(eyeBtns.length).toBe(2);
    fireEvent.click(eyeBtns[0]);
    expect(screen.getByText("(空)")).toBeInTheDocument();
    expect(screen.getAllByText("••••••").length).toBe(1);
    // 再切回
    const eyeOff = screen.getAllByRole("button").filter((b) => b.querySelector("svg.lucide-eye-off"));
    fireEvent.click(eyeOff[0]);
    expect(screen.getAllByText("••••••").length).toBe(2);
  });

  it("移除全部连接 → 空态", () => {
    dbConnectionStore.getAll().forEach((c) => dbConnectionStore.remove(c.id));
    renderPanel();
    expect(screen.getByText("暂无数据库连接")).toBeInTheDocument();
    expect(screen.getByText(/点击"新建连接"开始配置/)).toBeInTheDocument();
    // SQL 快速测试下拉 (展开后)
    fireEvent.click(screen.getByText("SQL 快速测试"));
    expect(screen.getByText("无可用连接")).toBeInTheDocument();
  });
});

describe("DatabaseConnectionPanel — CRUD", () => {
  it("新建连接: 默认值预填 / 名称空禁用 / 类型切换联动端口 / 创建成功", () => {
    renderPanel();
    fireEvent.click(screen.getByText("新建连接"));
    expect(screen.getByText("新建数据库连接")).toBeInTheDocument();
    const nameInput = screen.getByPlaceholderText("主数据库") as HTMLInputElement;
    const createBtn = screen.getByText("创建连接").closest("button")!;
    expect(createBtn).toBeDisabled();
    fireEvent.change(nameInput, { target: { value: "  订单库  " } });
    expect(createBtn).not.toBeDisabled();
    // 类型切换 → 端口联动
    const typeSelect = screen.getAllByRole("combobox")[0] as HTMLSelectElement;
    expect(typeSelect.value).toBe("postgresql");
    fireEvent.change(typeSelect, { target: { value: "mysql" } });
    const portInput = screen.getAllByRole("spinbutton")[0] as HTMLInputElement;
    expect(portInput.value).toBe("3306");
    fireEvent.change(portInput, { target: { value: "3307" } });
    fireEvent.click(screen.getByPlaceholderText("yyc3_matrix") && screen.getByText("创建连接"));
    expect(dbConnectionStore.getAll().length).toBe(3);
    const added = dbConnectionStore.getAll().find((c) => c.name === "订单库");
    expect(added).toMatchObject({ type: "mysql", host: "localhost", port: 3307, status: "disconnected" });
    expect(toast.success).toHaveBeenCalledWith("连接已添加", expect.any(Object));
    expect(screen.queryByText("新建数据库连接")).toBeNull();
  });

  it("新建连接取消: 表单关闭且不添加", () => {
    renderPanel();
    fireEvent.click(screen.getByText("新建连接"));
    fireEvent.click(screen.getByText("取消"));
    expect(screen.queryByText("新建数据库连接")).toBeNull();
    expect(dbConnectionStore.getAll().length).toBe(2);
  });

  it("编辑连接: 预填草稿 → 修改保存 → store 更新 + status 重置", () => {
    renderPanel();
    fireEvent.click(screen.getAllByText("编辑")[0]);
    // 编辑态: 名称输入框预填
    const nameInput = screen.getByPlaceholderText("名称") as HTMLInputElement;
    expect(nameInput.value).toBe("主数据库 (PostgreSQL)");
    const portInput = screen.getByPlaceholderText("port") as HTMLInputElement;
    expect(portInput.value).toBe("5433");
    fireEvent.change(nameInput, { target: { value: "主库改名" } });
    fireEvent.change(portInput, { target: { value: "6543" } });
    fireEvent.click(screen.getByText("保存"));
    const updated = dbConnectionStore.getById("db-pg-main")!;
    expect(updated.name).toBe("主库改名");
    expect(updated.port).toBe(6543);
    expect(updated.status).toBe("disconnected");
    expect(toast.success).toHaveBeenCalledWith("连接已更新", expect.any(Object));
  });

  it("编辑连接取消: 不保存", () => {
    renderPanel();
    fireEvent.click(screen.getAllByText("编辑")[0]);
    fireEvent.click(screen.getByText("取消"));
    expect(dbConnectionStore.getById("db-pg-main")!.name).toBe("主数据库 (PostgreSQL)");
  });

  it("删除连接: store 移除 + toast", () => {
    renderPanel();
    fireEvent.click(screen.getAllByText("删除")[0]);
    expect(dbConnectionStore.getAll().length).toBe(1);
    expect(toast.success).toHaveBeenCalledWith("连接已删除", expect.any(Object));
  });

  it("重置按钮: store 恢复默认 + toast", () => {
    dbConnectionStore.remove("db-redis");
    renderPanel();
    fireEvent.click(screen.getByText("重置"));
    expect(dbConnectionStore.getAll().length).toBe(2);
    expect(toast.info).toHaveBeenCalledWith("已恢复默认");
  });

  it("导出: Blob 下载调用", () => {
    renderPanel();
    fireEvent.click(screen.getByText("导出"));
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith("已导出", expect.any(Object));
  });

  it("导入: 文件读取成功 → store.importData + toast 已导入", async () => {
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
    let captured: HTMLInputElement | null = null;
    const orig = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag: string, opts?: any) => {
      const el = orig(tag, opts);
      if (tag === "input" && !captured) captured = el as HTMLInputElement;
      return el;
    });
    renderPanel();
    fireEvent.click(screen.getByText("导入"));
    expect(captured!.accept).toBe(".json");
    dbConnectionStore.remove("db-pg-main");
    dbConnectionStore.remove("db-redis");
    const file = new File([JSON.stringify([
      { id: "x1", name: "导入库", type: "custom", host: "h", port: 1, database: "", username: "", password: "", status: "disconnected" },
    ])], "conns.json", { type: "application/json" });
    Object.defineProperty(captured!, "files", { value: [file], configurable: true });
    captured!.dispatchEvent(new Event("change", { bubbles: true }));
    await waitFor(() => {
      expect(dbConnectionStore.getAll().some((c) => c.name === "导入库")).toBe(true);
      expect(toast.success).toHaveBeenCalledWith("已导入", expect.any(Object));
    });
    clickSpy.mockRestore();
  });

  it("导入: 非法 JSON → toast 导入失败", async () => {
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
    let captured: HTMLInputElement | null = null;
    const orig = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag: string, opts?: any) => {
      const el = orig(tag, opts);
      if (tag === "input" && !captured) captured = el as HTMLInputElement;
      return el;
    });
    renderPanel();
    fireEvent.click(screen.getByText("导入"));
    const file = new File(["{bad-json"], "bad.json", { type: "application/json" });
    Object.defineProperty(captured!, "files", { value: [file], configurable: true });
    captured!.dispatchEvent(new Event("change", { bubbles: true }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("导入失败", expect.any(Object)));
    clickSpy.mockRestore();
  });
});

describe("DatabaseConnectionPanel — 连接测试模拟", () => {
  it("成功路径: 3 步 toast + status connected + lastTestAt", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    vi.spyOn(Math, "random").mockReturnValue(0.5); // 800+200=1000ms/步, success
    renderPanel();
    fireEvent.click(screen.getAllByText("测试连接")[0]);
    // 中间态: testing
    expect(screen.getByText("测试中")).toBeInTheDocument();
    expect(dbConnectionStore.getById("db-pg-main")!.status).toBe("testing");
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    const updated = dbConnectionStore.getById("db-pg-main")!;
    expect(updated.status).toBe("connected");
    expect(updated.lastTestAt).toBeTypeOf("number");
    expect(toast.info).toHaveBeenCalledWith("网络 Ping...", expect.any(Object));
    expect(toast.success).toHaveBeenCalledWith("连接测试成功", expect.any(Object));
    // lastTestAt 显示
    expect(screen.getByText(/上次测试:/)).toBeInTheDocument();
    expect(screen.getByText("已连接")).toBeInTheDocument();
  });

  it("失败路径: status error + toast 连接测试失败", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    vi.spyOn(Math, "random").mockReturnValue(0.1); // ≤0.2 → 失败
    renderPanel();
    fireEvent.click(screen.getAllByText("测试连接")[0]);
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(dbConnectionStore.getById("db-pg-main")!.status).toBe("error");
    expect(toast.error).toHaveBeenCalledWith("连接测试失败: 模拟超时", expect.any(Object));
    expect(screen.getByText("错误")).toBeInTheDocument();
  });

  it("测试中按钮禁用 (isTesting 分支)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    renderPanel();
    const testBtn = screen.getAllByText("测试连接")[0].closest("button")!;
    expect(testBtn).not.toBeDisabled();
    fireEvent.click(testBtn);
    expect(screen.getAllByText("测试连接")[0].closest("button")).toBeDisabled();
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(screen.getAllByText("测试连接")[0].closest("button")).not.toBeDisabled();
  });
});

describe("DatabaseConnectionPanel — 连接池配置", () => {
  function expandPool() {
    fireEvent.click(screen.getByText("连接池配置"));
  }

  it("默认折叠; 展开后显示数值配置/开关/状态模拟/重置", () => {
    renderPanel();
    expandPool();
    expect(screen.getByText("自动伸缩")).toBeInTheDocument();
    expect(screen.getByText("健康检查")).toBeInTheDocument();
    expect(screen.getByText("最小连接数")).toBeInTheDocument();
    expect(screen.getByText("连接池状态 (模拟)")).toBeInTheDocument();
    expect(screen.getByText("重置默认")).toBeInTheDocument();
    // 状态模拟: 活跃=min(2), 空闲=floor(10*0.3)=3, 上限=10
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
  });

  it("checkbox 开关持久化", () => {
    renderPanel();
    expandPool();
    const checkboxes = screen.getAllByRole("checkbox");
    expect((checkboxes[0] as HTMLInputElement).checked).toBe(true);
    fireEvent.click(checkboxes[0]);
    expect(JSON.parse(localStorage.getItem(POOL_KEY)!).enableAutoScale).toBe(false);
    fireEvent.click(checkboxes[1]);
    expect(JSON.parse(localStorage.getItem(POOL_KEY)!).enableHealthCheck).toBe(false);
  });

  it("数值输入 clamp (min/max) 分支", () => {
    renderPanel();
    expandPool();
    const spins = screen.getAllByRole("spinbutton");
    // maxConnections (第 2 个) → 500 clamp 到 200
    fireEvent.change(spins[1], { target: { value: "500" } });
    expect(JSON.parse(localStorage.getItem(POOL_KEY)!).maxConnections).toBe(200);
    // minConnections (第 1 个) → -5 clamp 到 0
    fireEvent.change(spins[0], { target: { value: "-5" } });
    expect(JSON.parse(localStorage.getItem(POOL_KEY)!).minConnections).toBe(0);
    // 非数字 → fallback min
    fireEvent.change(spins[0], { target: { value: "abc" } });
    expect(JSON.parse(localStorage.getItem(POOL_KEY)!).minConnections).toBe(0);
  });

  it("重置默认: 清除 localStorage + toast", () => {
    localStorage.setItem(POOL_KEY, JSON.stringify({ maxConnections: 99 }));
    renderPanel();
    expandPool();
    fireEvent.click(screen.getByText("重置默认"));
    expect(localStorage.getItem(POOL_KEY)).toBeNull();
    expect(toast.info).toHaveBeenCalledWith("连接池配置已重置", expect.any(Object));
    expect((screen.getAllByRole("spinbutton")[1] as HTMLInputElement).value).toBe("10");
  });
});

describe("DatabaseConnectionPanel — SQL 快速测试", () => {
  function expandSQL() {
    fireEvent.click(screen.getByText("SQL 快速测试"));
  }

  it("默认折叠; 展开: 编辑器/执行按钮/连接下拉", () => {
    renderPanel();
    expandSQL();
    expect(screen.getByLabelText("sql-editor-stub")).toBeInTheDocument();
    expect((screen.getByLabelText("sql-editor-stub") as HTMLTextAreaElement).value).toContain("SELECT * FROM nodes");
    expect(screen.getByText("主数据库 (PostgreSQL) (postgresql)")).toBeInTheDocument();
    expect(screen.getByText(/Ctrl\+Enter 快速执行/)).toBeInTheDocument();
  });

  it("SELECT → 结果表 3 行 (mock 数据)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    vi.spyOn(Math, "random").mockReturnValue(0.1);
    renderPanel();
    expandSQL();
    fireEvent.click(screen.getByTestId("sql-exec-stub"));
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(screen.getByText("3 行")).toBeInTheDocument();
    expect(screen.getByText("GPU-A100-01")).toBeInTheDocument();
    expect(screen.getByText("id")).toBeInTheDocument();
    // 历史记录写入
    expect(JSON.parse(localStorage.getItem(SQL_HISTORY_KEY)!).length).toBe(1);
    expect(screen.getByText(/历史查询 \(1\)/)).toBeInTheDocument();
  });

  it("INSERT/UPDATE → affected_rows; SHOW → 表清单; DESC/EXPLAIN → 列定义", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    vi.spyOn(Math, "random").mockReturnValue(0.1);
    renderPanel();
    expandSQL();
    const editor = screen.getByLabelText("sql-editor-stub") as HTMLTextAreaElement;
    // INSERT
    fireEvent.change(editor, { target: { value: "INSERT INTO nodes VALUES (1);" } });
    fireEvent.click(screen.getByTestId("sql-exec-stub"));
    await act(async () => { await vi.advanceTimersByTimeAsync(1200); });
    expect(screen.getByText("affected_rows")).toBeInTheDocument();
    expect(screen.getByText("1 行")).toBeInTheDocument();
    // SHOW
    fireEvent.change(editor, { target: { value: "SHOW TABLES;" } });
    fireEvent.click(screen.getByTestId("sql-exec-stub"));
    await act(async () => { await vi.advanceTimersByTimeAsync(1200); });
    expect(screen.getByText("table_name")).toBeInTheDocument();
    // DESCRIBE
    fireEvent.change(editor, { target: { value: "DESC nodes;" } });
    fireEvent.click(screen.getByTestId("sql-exec-stub"));
    await act(async () => { await vi.advanceTimersByTimeAsync(1200); });
    expect(screen.getByText("nullable")).toBeInTheDocument();
    // INFORMATION_SCHEMA 分支 (contains)
    fireEvent.change(editor, { target: { value: "SELECT * FROM INFORMATION_SCHEMA.TABLES;" } });
    fireEvent.click(screen.getByTestId("sql-exec-stub"));
    await act(async () => { await vi.advanceTimersByTimeAsync(1200); });
    expect(screen.getByText("table_name")).toBeInTheDocument();
  });

  it("危险操作拦截: DROP → 安全拦截错误提示", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    vi.spyOn(Math, "random").mockReturnValue(0.1);
    renderPanel();
    expandSQL();
    fireEvent.change(screen.getByLabelText("sql-editor-stub"), { target: { value: "drop table nodes;" } });
    fireEvent.click(screen.getByTestId("sql-exec-stub"));
    await act(async () => { await vi.advanceTimersByTimeAsync(1200); });
    expect(screen.getByText(/安全拦截: 危险操作/)).toBeInTheDocument();
    // DELETE 分支
    fireEvent.change(screen.getByLabelText("sql-editor-stub"), { target: { value: "DELETE FROM nodes;" } });
    fireEvent.click(screen.getByTestId("sql-exec-stub"));
    await act(async () => { await vi.advanceTimersByTimeAsync(1200); });
    expect(screen.getByText(/安全拦截: 危险操作/)).toBeInTheDocument();
    // TRUNCATE 分支
    fireEvent.change(screen.getByLabelText("sql-editor-stub"), { target: { value: "TRUNCATE nodes;" } });
    fireEvent.click(screen.getByTestId("sql-exec-stub"));
    await act(async () => { await vi.advanceTimersByTimeAsync(1200); });
    expect(screen.getByText(/安全拦截: 危险操作/)).toBeInTheDocument();
  });

  it("历史: 去重置顶 / 点击回填 / 清除历史", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    vi.spyOn(Math, "random").mockReturnValue(0.1);
    renderPanel();
    expandSQL();
    const editor = screen.getByLabelText("sql-editor-stub") as HTMLTextAreaElement;
    fireEvent.change(editor, { target: { value: "SELECT 1;" } });
    fireEvent.click(screen.getByTestId("sql-exec-stub"));
    await act(async () => { await vi.advanceTimersByTimeAsync(1200); });
    fireEvent.change(editor, { target: { value: "SELECT 2;" } });
    fireEvent.click(screen.getByTestId("sql-exec-stub"));
    await act(async () => { await vi.advanceTimersByTimeAsync(1200); });
    fireEvent.change(editor, { target: { value: "SELECT 1;" } }); // 与历史重复 → 去重置顶
    fireEvent.click(screen.getByTestId("sql-exec-stub"));
    await act(async () => { await vi.advanceTimersByTimeAsync(1200); });
    const history = JSON.parse(localStorage.getItem(SQL_HISTORY_KEY)!);
    expect(history[0]).toBe("SELECT 1;");
    expect(history.length).toBe(2);
    // 点击历史回填
    fireEvent.click(screen.getByText("SELECT 2;"));
    expect((screen.getByLabelText("sql-editor-stub") as HTMLTextAreaElement).value).toBe("SELECT 2;");
    // 清除
    fireEvent.click(screen.getByText("清除"));
    expect(localStorage.getItem(SQL_HISTORY_KEY)).toBeNull();
    expect(screen.queryByText(/历史查询/)).toBeNull();
    expect(toast.info).toHaveBeenCalledWith("历史已清除");
  });

  it("空 SQL 时执行按钮禁用", () => {
    renderPanel();
    expandSQL();
    fireEvent.change(screen.getByLabelText("sql-editor-stub"), { target: { value: "   " } });
    expect(screen.getByText("执行").closest("button")).toBeDisabled();
  });
});
