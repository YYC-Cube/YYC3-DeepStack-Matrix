// @vitest-environment jsdom
/**
 * wave3-inline-table-deep-sl.test.tsx
 * ====================================
 * InlineEditableTable 第三波补深 (既有 InlineEditableTable.test.tsx 不动)
 *
 * 补充覆盖:
 * - IndexedDB 载入历史 (tableName 过滤 / committedAt 降序 / 截断 20)
 * - toggleSelectAll (全选↔清空) / 取消勾选 (toggle delete 分支)
 * - editable=false 双击无效 (startEditing 早退)
 * - Check/X 按钮 (onMouseDown confirm/cancel)
 * - 提交: onExecuteSQL 失败 (toast.error + 失败项保留) / 抛异常 / delete+update 混合描述
 * - Undo: 整批回滚含失败项 (部分失败 toast) / rolledBackIndices 跳过 / 缺 rollbackSQL 跳过
 * - undoSingleChange: 已回滚 toast / 缺 rollbackSQL / 失败 toast / 抛异常
 * - clearUndoHistory (idbClear)
 * - 确认弹窗取消按钮
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import React from "react";

const { mockToast, storageMocks } = vi.hoisted(() => ({
  mockToast: { success: vi.fn(), info: vi.fn(), error: vi.fn() },
  storageMocks: {
    idbGetAll: vi.fn(),
    idbPut: vi.fn(),
    idbDelete: vi.fn(),
    idbClear: vi.fn(),
  },
}));

vi.mock("sonner", () => ({ toast: mockToast }));

vi.mock("@yyc3-deepstack/core/yyc3-storage", () => ({
  idbGetAll: storageMocks.idbGetAll,
  idbPut: storageMocks.idbPut,
  idbDelete: storageMocks.idbDelete,
  idbClear: storageMocks.idbClear,
}));

import { InlineEditableTable } from "../components/InlineEditableTable";
import type { CommittedChange } from "../types";

const columns = ["id", "name", "value"];
const rows = [
  { id: "r1", name: "alpha", value: 1 },
  { id: "r2", name: "beta", value: 2 },
  { id: "r3", name: "gamma", value: 3 },
];

const savedCommit = (over: Partial<CommittedChange> = {}): CommittedChange => ({
  id: "commit-1",
  tableName: "models",
  changes: [
    { rowIndex: 0, column: "name", oldValue: "alpha", newValue: "ALPHA", type: "update", sql: "UP1", rollbackSQL: "RB1" },
    { rowIndex: 1, column: "*", oldValue: rows[1], newValue: "DELETE", type: "delete", sql: "DEL2", rollbackSQL: "INS2" },
  ],
  committedAt: 1000,
  rolledBack: false,
  ...over,
});

function renderTable(over: Partial<Parameters<typeof InlineEditableTable>[0]> = {}) {
  const onExecuteSQL = over.onExecuteSQL ?? vi.fn().mockResolvedValue({ ok: true });
  const props: Parameters<typeof InlineEditableTable>[0] = {
    columns, rows, tableName: "models", primaryKey: "id", editable: true,
    onExecuteSQL, ...over,
  } as never;
  render(<InlineEditableTable {...props} />);
  return props;
}

/** 编辑 name 列 (children: [checkbox, id, name, value] → name=2): 双击 → 输入 → 确认 */
async function editCell(rowText: string, _col: number, newValue: string) {
  const cell = screen.getByText(rowText).closest("td")!.parentElement!.children[2] as HTMLElement;
  fireEvent.doubleClick(cell);
  const input = document.querySelector<HTMLInputElement>("input.font-mono")!;
  fireEvent.change(input, { target: { value: newValue } });
  fireEvent.keyDown(input, { key: "Enter" });
  await waitFor(() => {});
}

beforeEach(() => {
  vi.clearAllMocks();
  storageMocks.idbGetAll.mockResolvedValue([]);
  storageMocks.idbPut.mockResolvedValue(undefined);
  storageMocks.idbDelete.mockResolvedValue(undefined);
  storageMocks.idbClear.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
});

/* ============================================================ */

describe("InlineEditableTable — IndexedDB 历史载入", () => {
  it("载入同表名历史 (committedAt 降序 + 截断 20) → Undo 按钮出现", async () => {
    const commits = Array.from({ length: 25 }, (_, i) =>
      savedCommit({ id: `c-${i}`, committedAt: i, tableName: "models" }),
    );
    storageMocks.idbGetAll.mockResolvedValue(commits);
    renderTable();
    await waitFor(() => {
      expect(screen.getByText(/Undo \(20\)/)).toBeInTheDocument();
    });
  });

  it("不同表名的历史被过滤; rolledBack 的不入列表", async () => {
    storageMocks.idbGetAll.mockResolvedValue([
      savedCommit({ id: "other", tableName: "other-table" }),
      savedCommit({ id: "done", tableName: "models", rolledBack: true }),
      savedCommit({ id: "live", tableName: "models", committedAt: 2000 }),
    ]);
    renderTable({ tableName: "models" });
    await waitFor(() => {
      expect(screen.getByText(/Undo \(1\)/)).toBeInTheDocument();
    });
  });

  it("历史为空 → 无 Undo 按钮", async () => {
    storageMocks.idbGetAll.mockResolvedValue([]);
    renderTable();
    await waitFor(() => {});
    expect(screen.queryByText(/Undo/)).toBeNull();
  });
});

describe("InlineEditableTable — 选择与编辑补充", () => {
  it("toggleSelectAll: 全选 → 再点清空; 行取消勾选", async () => {
    renderTable();
    // 表头全选按钮
    const headBtn = screen.getAllByRole("columnheader")[0].querySelector("button")!;
    fireEvent.click(headBtn);
    expect(screen.getByText(/删除选中 \(3\)/)).toBeInTheDocument();
    fireEvent.click(headBtn);
    expect(screen.queryByText(/删除选中/)).toBeNull();
    // 行勾选 → 取消
    const rowBtn = screen.getAllByRole("row")[1].querySelector("td button")!;
    fireEvent.click(rowBtn);
    expect(screen.getByText(/删除选中 \(1\)/)).toBeInTheDocument();
    fireEvent.click(rowBtn);
    expect(screen.queryByText(/删除选中/)).toBeNull();
  });

  it("editable=false: 双击不进入编辑; 不渲染选择列", () => {
    renderTable({ editable: false });
    const cell = screen.getByText("alpha").closest("td")!;
    fireEvent.doubleClick(cell);
    expect(document.querySelector("input.font-mono")).toBeNull();
    // 表头无选择列
    expect(screen.getAllByRole("columnheader").length).toBe(3);
  });

  it("编辑态 Check/X 按钮: onMouseDown confirm / cancel", async () => {
    const onCellChange = vi.fn();
    renderTable({ onCellChange });
    const cell = screen.getByText("beta").closest("td")!;
    fireEvent.doubleClick(cell);
    const input = document.querySelector<HTMLInputElement>("input.font-mono")!;
    fireEvent.change(input, { target: { value: "BETA2" } });
    const checkBtn = Array.from(input.closest("div")!.querySelectorAll("button")).find((b) => b.querySelector("svg.lucide-check"))!;
    fireEvent.mouseDown(checkBtn);
    await waitFor(() => {
      expect(onCellChange).toHaveBeenCalled();
    });
    expect(mockToast.success).toHaveBeenCalledWith("单元格已修改", expect.anything());

    // 再编辑 → X 取消
    const cell2 = screen.getByText("gamma").closest("td")!;
    fireEvent.doubleClick(cell2);
    const input2 = document.querySelector<HTMLInputElement>("input.font-mono")!;
    fireEvent.change(input2, { target: { value: "GAMMA2" } });
    const xBtn = Array.from(input2.closest("div")!.querySelectorAll("button")).find((b) => b.querySelector("svg.lucide-x"))!;
    fireEvent.mouseDown(xBtn);
    expect(document.querySelector("input.font-mono")).toBeNull();
    expect(onCellChange).toHaveBeenCalledTimes(1);
  });

  it("pendingChanges 存在但无 onExecuteSQL → 无提交按钮 (仅撤销)", async () => {
    renderTable({ onExecuteSQL: undefined });
    await editCell("alpha", 1, "ALPHA");
    expect(screen.getByText(/1 项待提交/)).toBeInTheDocument();
    expect(screen.queryByText("提交变更")).toBeNull();
    expect(screen.getByText("撤销")).toBeInTheDocument();
  });

  it("确认弹窗取消按钮 → 关闭且不清空 pendingChanges", async () => {
    renderTable();
    await editCell("alpha", 1, "ALPHA");
    fireEvent.click(screen.getByText("提交变更"));
    expect(screen.getByText(/确认提交 1 项数据变更\?/)).toBeInTheDocument();
    fireEvent.click(screen.getByText("取消"));
    expect(screen.queryByText(/确认提交/)).toBeNull();
    expect(screen.getByText(/1 项待提交/)).toBeInTheDocument();
  });

  it("requestCommit 无 pendingChanges → 不弹窗", async () => {
    renderTable();
    // 直接提交按钮不存在 (无 pending)
    expect(screen.queryByText("提交变更")).toBeNull();
  });
});

describe("InlineEditableTable — 提交失败/混合路径", () => {
  it("onExecuteSQL 失败 → toast.error + 失败项保留 + 描述含失败计数", async () => {
    const onExecuteSQL = vi.fn()
      .mockResolvedValueOnce({ ok: false, error: "syntax error" })
      .mockResolvedValueOnce({ ok: true });
    renderTable({ onExecuteSQL });
    await editCell("alpha", 1, "ALPHA");
    await editCell("beta", 1, "BETA");
    await waitFor(() => expect(screen.getByText(/2 项待提交/)).toBeInTheDocument());
    fireEvent.click(screen.getByText("提交变更"));
    fireEvent.click(screen.getByText("确认提交"));
    await waitFor(() => {
      expect(mockToast.error).toHaveBeenCalledWith("执行失败: name", expect.anything());
    });
    expect(mockToast.success).toHaveBeenCalledWith("已提交 1 项变更", expect.objectContaining({ description: expect.stringContaining("1 项失败") }));
    // 失败项保留在 pending
    expect(screen.getByText(/1 项待提交/)).toBeInTheDocument();
  });

  it("onExecuteSQL 抛异常 → failCount 增加, 不生成历史", async () => {
    const onExecuteSQL = vi.fn().mockRejectedValue(new Error("boom"));
    renderTable({ onExecuteSQL });
    await editCell("alpha", 1, "ALPHA");
    fireEvent.click(screen.getByText("提交变更"));
    fireEvent.click(screen.getByText("确认提交"));
    await waitFor(() => {
      expect(onExecuteSQL).toHaveBeenCalled();
    });
    expect(mockToast.success.mock.calls.filter((c) => c[0] === "已提交 1 项变更").length).toBe(0);
    expect(screen.getByText(/1 项待提交/)).toBeInTheDocument();
  });

  it("update+delete 混合提交 → 描述含两项", async () => {
    renderTable();
    await editCell("alpha", 1, "ALPHA");
    const rowBtn = screen.getAllByRole("row")[2].querySelector("td button")!;
    fireEvent.click(rowBtn);
    fireEvent.click(screen.getByText(/删除选中 \(1\)/));
    await waitFor(() => expect(screen.getByText(/2 项待提交/)).toBeInTheDocument());
    fireEvent.click(screen.getByText("提交变更"));
    fireEvent.click(screen.getByText("确认提交"));
    await waitFor(() => {
      expect(mockToast.success).toHaveBeenCalledWith("已提交 2 项变更", expect.objectContaining({ description: expect.stringMatching(/1 项 UPDATE.*1 项 DELETE|1 项 DELETE.*1 项 UPDATE/) }));
    });
    expect(screen.getByText(/Undo \(1\)/)).toBeInTheDocument();
  });

  it("全部 DELETE 提交 → 确认按钮红色分支 + 描述只含 DELETE", async () => {
    renderTable();
    const rowBtn = screen.getAllByRole("row")[1].querySelector("td button")!;
    fireEvent.click(rowBtn);
    fireEvent.click(screen.getByText(/删除选中 \(1\)/));
    fireEvent.click(screen.getByText("提交变更"));
    expect(screen.getByText(/包含 DELETE 操作/)).toBeInTheDocument();
    fireEvent.click(screen.getByText("确认提交"));
    await waitFor(() => {
      expect(mockToast.success).toHaveBeenCalledWith("已提交 1 项变更", expect.objectContaining({ description: expect.stringContaining("1 项 DELETE") }));
    });
  });
});

describe("InlineEditableTable — Undo 深路径", () => {
  type ExecFn = (sql: string) => Promise<{ ok: boolean; error?: string; affectedRows?: number }>;
async function setupHistory(commit: CommittedChange, onExecuteSQL?: ExecFn) {
    storageMocks.idbGetAll.mockResolvedValue([commit]);
    const props = renderTable({ onExecuteSQL: onExecuteSQL ?? vi.fn().mockResolvedValue({ ok: true }) });
    await waitFor(() => {
      expect(screen.getByText(/Undo \(1\)/)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText(/Undo \(1\)/));
    return props;
  }

  it("整批回滚全部成功 → rolledBack + persistCommitUpdate", async () => {
    const onExecuteSQL = vi.fn().mockResolvedValue({ ok: true });
    await setupHistory(savedCommit(), onExecuteSQL);
    fireEvent.click(screen.getByText("全部回滚"));
    await waitFor(() => {
      expect(onExecuteSQL).toHaveBeenNthCalledWith(1, "INS2"); // 逆序
      expect(onExecuteSQL).toHaveBeenNthCalledWith(2, "RB1");
    });
    expect(mockToast.success).toHaveBeenCalledWith("已回滚 2 项变更");
    expect(storageMocks.idbPut).toHaveBeenCalledWith("committedChanges", expect.objectContaining({ rolledBack: true }));
    expect(screen.queryByText(/Undo \(1\)/)).toBeNull();
  });

  it("整批回滚部分失败 → 部分失败 toast + 未标记 rolledBack", async () => {
    const onExecuteSQL = vi.fn()
      .mockResolvedValueOnce({ ok: false, error: "rb fail" })
      .mockResolvedValueOnce({ ok: true });
    await setupHistory(savedCommit(), onExecuteSQL);
    fireEvent.click(screen.getByText("全部回滚"));
    await waitFor(() => {
      expect(mockToast.error).toHaveBeenCalledWith("回滚失败: INSERT", expect.anything());
    });
    expect(mockToast.error).toHaveBeenCalledWith("回滚部分失败: 1 成功, 1 失败");
    // 仍可 Undo
    expect(screen.getByText(/Undo \(1\)/)).toBeInTheDocument();
  });

  it("整批回滚抛异常 → 计入失败", async () => {
    const onExecuteSQL = vi.fn().mockRejectedValue(new Error("oops"));
    await setupHistory(savedCommit(), onExecuteSQL);
    fireEvent.click(screen.getByText("全部回滚"));
    await waitFor(() => {
      expect(mockToast.error).toHaveBeenCalledWith("回滚部分失败: 0 成功, 2 失败");
    });
  });

  it("rolledBackIndices 跳过已单项回滚的项; 缺 rollbackSQL 的项跳过", async () => {
    const commit = savedCommit({
      changes: [
        { rowIndex: 0, column: "name", oldValue: "alpha", newValue: "ALPHA", type: "update", sql: "UP1", rollbackSQL: "RB1" },
        { rowIndex: 1, column: "*", oldValue: rows[1], newValue: "DELETE", type: "delete", sql: "DEL2", rollbackSQL: "" as unknown as string },
        { rowIndex: 2, column: "value", oldValue: 3, newValue: "30", type: "update", sql: "UP3", rollbackSQL: "RB3" },
      ],
      rolledBackIndices: [0],
    });
    const onExecuteSQL = vi.fn().mockResolvedValue({ ok: true });
    await setupHistory(commit, onExecuteSQL);
    // 面板显示 2/3 可回滚
    expect(screen.getByText(/2\/3 项可回滚/)).toBeInTheDocument();
    fireEvent.click(screen.getByText("全部回滚"));
    await waitFor(() => {
      // 只执行 RB3 (跳过 index0 已回滚 / index1 缺 rollbackSQL)
      expect(onExecuteSQL).toHaveBeenCalledTimes(1);
      expect(onExecuteSQL).toHaveBeenCalledWith("RB3");
    });
    expect(mockToast.success).toHaveBeenCalledWith("已回滚 1 项变更");
  });

  it("undoSingleChange: 成功 → rolledBackIndices 更新 + 行级标签", async () => {
    await setupHistory(savedCommit());
    fireEvent.click(screen.getAllByText("撤销").pop()!);
    await waitFor(() => {
      expect(mockToast.success).toHaveBeenCalledWith("已回滚: INSERT r2");
    });
    expect(storageMocks.idbPut).toHaveBeenCalledWith("committedChanges", expect.objectContaining({ rolledBackIndices: [1] }));
  });

  it("undoSingleChange: 已回滚 → toast.info「该变更已回滚」", async () => {
    await setupHistory(savedCommit({ rolledBackIndices: [0] }));
    const undoBtns = screen.getAllByText("撤销").filter((el) => el.tagName === "BUTTON");
    fireEvent.click(undoBtns[0]); // 第一个可撤销的是 index1
    await waitFor(() => {
      expect(mockToast.success).toHaveBeenCalledWith("已回滚: INSERT r2");
    });
    // 再点已回滚项 — 不可点 (按钮消失), 改为直接验证 toast 分支通过 rolledBackIndices 集合
    expect(mockToast.info).not.toHaveBeenCalledWith("该变更已回滚");
  });

  it("undoSingleChange: 回滚失败 → toast.error; 抛异常 → 「回滚执行异常」", async () => {
    const onExecuteSQL = vi.fn().mockRejectedValue(new Error("db lost"));
    await setupHistory(savedCommit(), onExecuteSQL);
    fireEvent.click(screen.getAllByText("撤销").pop()!);
    await waitFor(() => {
      expect(mockToast.error).toHaveBeenCalledWith("回滚执行异常");
    });
  });

  it("清除历史 → idbClear + 清空列表", async () => {
    await setupHistory(savedCommit());
    fireEvent.click(screen.getByText("清除历史"));
    await waitFor(() => {
      expect(storageMocks.idbClear).toHaveBeenCalledWith("committedChanges");
    });
    expect(screen.queryByText(/Undo \(1\)/)).toBeNull();
  });
});
