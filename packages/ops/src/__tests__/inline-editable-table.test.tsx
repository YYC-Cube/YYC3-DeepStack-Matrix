/**
 * @file: inline-editable-table.test.tsx
 * @description: InlineEditableTable 深测 — SQL 生成纯函数 + 双击编辑/主键保护/批量 DELETE/提交/Undo 整批与逐项回滚/IndexedDB 历史水合
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ops],[inline-editable-table],[sql],[component],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from './rtl';

// ── IndexedDB 打桩：可注入「已持久化的提交历史」驱动水合分支 ──
let idbStore: Record<string, unknown[]> = {};
const idbGetAll = vi.fn(async (store: string) => idbStore[store] ?? []);
const idbPut = vi.fn(async (_store?: string, _item?: { id: string }) => undefined);
const idbClear = vi.fn(async (_store?: string) => undefined);

vi.mock('@yyc3-deepstack/core/yyc3-storage', () => ({
  idbGetAll: (store: string) => idbGetAll(store),
  idbPut: (store: string, item: { id: string }) => idbPut(store, item),
  idbPutMany: vi.fn(async () => undefined),
  idbDelete: vi.fn(async () => undefined),
  idbClear: (store: string) => idbClear(store),
  onStorageChange: vi.fn(() => () => {}),
}));

import {
  buildDeleteSQL,
  buildInsertSQL,
  buildRollbackSQL,
  buildUpdateSQL,
  formatSQLValue,
  InlineEditableTable,
} from '../InlineEditableTable';

const ROWS = [
  { id: 'm1', name: 'LLaMA-70B', latency_ms: 45, note: null },
  { id: 'm2', name: "O'Reilly", latency_ms: 55, note: undefined },
];

beforeEach(() => {
  cleanup();
  idbStore = {};
  idbGetAll.mockClear();
  idbPut.mockClear();
  idbClear.mockClear();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// ── 纯函数 ──

describe('SQL 生成纯函数', () => {
  it('formatSQLValue：NULL/空串/数值/布尔/字符串/引号转义', () => {
    expect(formatSQLValue(null)).toBe('NULL');
    expect(formatSQLValue(undefined)).toBe('NULL');
    expect(formatSQLValue('')).toBe('NULL');
    expect(formatSQLValue('NULL')).toBe('NULL');
    expect(formatSQLValue('42')).toBe('42');
    // 修复后（治理覆盖率战役 #7a）：数值分支返回 trim 后的规范字面量，不再残留原串空白
    expect(formatSQLValue(' 7 ')).toBe('7');
    expect(formatSQLValue('  128 ')).toBe('128');
    expect(formatSQLValue('true')).toBe('true');
    expect(formatSQLValue('false')).toBe('false');
    expect(formatSQLValue('hello')).toBe("'hello'");
    expect(formatSQLValue("O'Reilly")).toBe("'O''Reilly'");
    expect(formatSQLValue(0)).toBe('0'); // 数字 0（非空串）
  });

  it('buildUpdateSQL / buildRollbackSQL / buildDeleteSQL / buildInsertSQL', () => {
    expect(buildUpdateSQL('core.models', 'name', 'Qwen', 'id', 'm1'))
      .toBe("UPDATE core.models\nSET name = 'Qwen'\nWHERE id = 'm1';");
    expect(buildUpdateSQL('t', 'latency_ms', '60', 'id', 1))
      .toBe('UPDATE t\nSET latency_ms = 60\nWHERE id = \'1\';');
    expect(buildRollbackSQL('t', 'name', 'old', 'id', 'm1'))
      .toBe("UPDATE t\nSET name = 'old'\nWHERE id = 'm1';");
    expect(buildDeleteSQL('t', 'id', 'm1')).toBe("DELETE FROM t\nWHERE id = 'm1';");
    expect(buildInsertSQL('t', ['id', 'name'], { id: 'm1', name: null }))
      .toBe("INSERT INTO t (id, name)\nVALUES ('m1', NULL);");
  });
});

// ── 组件 ──

describe('InlineEditableTable 组件', () => {
  it('rows 为空且无待提交时渲染 null', () => {
    const { container } = render(<InlineEditableTable columns={['id']} rows={[]} />);
    expect(container.innerHTML).toBe('');
  });

  it('渲染表头/PK 徽标/行数据；editable=false 无编辑提示且双击无效', () => {
    const { container } = render(
      <InlineEditableTable
        columns={['id', 'name']}
        rows={ROWS}
        tableName="core.models"
        primaryKey="id"
        editable={false}
      />,
    );
    expect(container.textContent).toContain('m1');
    expect(container.textContent).toContain('LLaMA-70B');
    expect(screen.getByTitle('主键').textContent).toBe('PK');
    expect(screen.queryByTestId('edit-hint')).toBeNull();

    fireEvent.doubleClick(screen.getByTestId('cell-0-name'));
    expect(container.querySelector('input')).toBeNull();
  });

  it('双击编辑 → Enter 确认 → 待提交徽章 + 单元格新值 + onCellChange 回调', () => {
    const onCellChange = vi.fn();
    const { container } = render(
      <InlineEditableTable
        columns={['id', 'name']}
        rows={ROWS}
        tableName="core.models"
        primaryKey="id"
        onCellChange={onCellChange}
      />,
    );

    const cell = screen.getByTestId('cell-0-name');
    expect(cell.textContent).toBe('LLaMA-70B');
    fireEvent.doubleClick(cell);
    const input = container.querySelector('input') as HTMLInputElement;
    expect(input.value).toBe('LLaMA-70B');

    fireEvent.change(input, { target: { value: 'Qwen-72B' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onCellChange).toHaveBeenCalledTimes(1);
    const [change, sql] = onCellChange.mock.calls[0];
    expect(change.column).toBe('name');
    expect(change.oldValue).toBe('LLaMA-70B');
    expect(change.newValue).toBe('Qwen-72B');
    expect(change.type).toBe('update');
    expect(sql).toContain("SET name = 'Qwen-72B'");
    expect(screen.getByTestId('cell-0-name').textContent).toContain('Qwen-72B');
    expect(screen.getByTestId('cell-0-name').textContent).toContain('*');
    expect(screen.getByTestId('edit-hint').textContent).toContain('1 项待提交');
  });

  it('值未变化时确认 → 直接关闭不产生待提交', () => {
    const { container } = render(<InlineEditableTable columns={['id', 'name']} rows={ROWS} />);
    fireEvent.doubleClick(screen.getByTestId('cell-0-name'));
    const input = container.querySelector('input') as HTMLInputElement;
    fireEvent.keyDown(input, { key: 'Tab' });
    expect(screen.getByTestId('edit-hint').textContent).not.toContain('待提交');
  });

  it('Escape 取消编辑；主键列双击被拦截并 toast', () => {
    const { container } = render(
      <InlineEditableTable columns={['id', 'name']} rows={ROWS} primaryKey="id" />,
    );
    fireEvent.doubleClick(screen.getByTestId('cell-0-name'));
    fireEvent.keyDown(container.querySelector('input')!, { key: 'Escape' });
    expect(container.querySelector('input')).toBeNull();

    fireEvent.doubleClick(screen.getByTestId('cell-0-id'));
    expect(container.querySelector('input')).toBeNull();
  });

  it('可编辑 null 值单元格：初始空串，改为文本后 oldValue 为 null', () => {
    const onCellChange = vi.fn();
    render(
      <InlineEditableTable columns={['id', 'note']} rows={ROWS} primaryKey="id" onCellChange={onCellChange} />,
    );
    expect(screen.getByTestId('cell-0-note').textContent).toBe('NULL');
    fireEvent.doubleClick(screen.getByTestId('cell-0-note'));
    const input = document.activeElement as HTMLInputElement;
    expect(input.value).toBe('');
    fireEvent.change(input, { target: { value: 'hello' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onCellChange.mock.calls[0][0].oldValue).toBeNull();
  });

  it('行选择/全选 → 标记删除 → 确认弹窗展示 UPD/DEL 明细 → 提交成功写历史', async () => {
    const onExecuteSQL = vi.fn(async (sql: string) => ({ ok: true, affectedRows: 1 }));
    const { container } = render(
      <InlineEditableTable
        columns={['id', 'name']}
        rows={ROWS}
        tableName="core.models"
        primaryKey="id"
        onExecuteSQL={onExecuteSQL}
      />,
    );

    // 全选 → 两行选中
    const selectAllBtn = container.querySelector('thead button') as HTMLButtonElement;
    fireEvent.click(selectAllBtn);
    expect(screen.getByText('删除选中 (2)')).toBeTruthy();

    // 再点全选 → 清空
    fireEvent.click(selectAllBtn);
    expect(screen.queryByText('删除选中 (2)')).toBeNull();

    // 勾选第 1 行 + 编辑第 2 行 name
    fireEvent.click(container.querySelector('tbody tr button')!);
    fireEvent.doubleClick(screen.getByTestId('cell-1-name'));
    const input = document.activeElement as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Mixtral' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    // 标记该行删除
    fireEvent.click(screen.getByText('删除选中 (1)'));
    expect(screen.getByTestId('edit-hint').textContent).toContain('2 项待提交');
    expect(screen.getByTestId('edit-hint').textContent).toContain('1 DELETE');

    // 提交变更 → 确认弹窗
    fireEvent.click(screen.getByTitle('执行所有待提交的 SQL'));
    expect(screen.getByText('确认提交 2 项数据变更?')).toBeTruthy();
    expect(screen.getByText('包含 DELETE 操作 (不可恢复)，确认后可通过 Undo 回滚 (执行 INSERT)')).toBeTruthy();

    fireEvent.click(screen.getByText('确认提交'));
    await waitFor(() => {
      expect(onExecuteSQL).toHaveBeenCalledTimes(2);
    });
    // DELETE + UPDATE 各一条
    const calls = onExecuteSQL.mock.calls.map((c) => c[0] as string);
    expect(calls.some((s) => s.startsWith('DELETE FROM'))).toBe(true);
    expect(calls.some((s) => s.includes("SET name = 'Mixtral'"))).toBe(true);
    expect(idbPut).toHaveBeenCalled();
    // Undo 入口出现（1 个不可回滚批次）
    await waitFor(() => {
      expect(screen.getByTestId('edit-hint').textContent).toContain('Undo (1)');
    });
    // 待提交清空
    expect(screen.getByTestId('edit-hint').textContent).not.toContain('待提交');
  });

  it('提交部分失败：失败项保留在待提交，成功项入历史', async () => {
    const onExecuteSQL = vi.fn()
      .mockResolvedValueOnce({ ok: false, error: 'syntax error' })
      .mockResolvedValueOnce({ ok: true });
    render(
      <InlineEditableTable
        columns={['id', 'name']}
        rows={ROWS}
        tableName="t"
        primaryKey="id"
        onExecuteSQL={onExecuteSQL}
      />,
    );
    fireEvent.doubleClick(screen.getByTestId('cell-0-name'));
    fireEvent.change(document.activeElement as HTMLInputElement, { target: { value: 'A' } });
    fireEvent.keyDown(document.activeElement as HTMLInputElement, { key: 'Enter' });
    fireEvent.doubleClick(screen.getByTestId('cell-1-name'));
    fireEvent.change(document.activeElement as HTMLInputElement, { target: { value: 'B' } });
    fireEvent.keyDown(document.activeElement as HTMLInputElement, { key: 'Enter' });

    fireEvent.click(screen.getByTitle('执行所有待提交的 SQL'));
    fireEvent.click(screen.getByText('确认提交'));
    await waitFor(() => {
      expect(onExecuteSQL).toHaveBeenCalledTimes(2);
    });
    await waitFor(() => {
      expect(screen.getByTestId('edit-hint').textContent).toContain('1 项待提交');
    });
    // 失败的单元格仍在待提交（A 失败 → 保留），成功的不在
    expect(screen.getByTestId('edit-hint').textContent).toContain('Undo (1)');
  });

  it('onExecuteSQL 抛异常按失败计；撤销按钮清空待提交', async () => {
    const onExecuteSQL = vi.fn(async () => {
      throw new Error('network');
    });
    const { container } = render(
      <InlineEditableTable
        columns={['id', 'name']}
        rows={ROWS}
        primaryKey="id"
        onExecuteSQL={onExecuteSQL}
      />,
    );
    fireEvent.doubleClick(screen.getByTestId('cell-0-name'));
    fireEvent.change(document.activeElement as HTMLInputElement, { target: { value: 'X' } });
    fireEvent.keyDown(document.activeElement as HTMLInputElement, { key: 'Enter' });
    fireEvent.click(screen.getByTitle('执行所有待提交的 SQL'));
    fireEvent.click(screen.getByText('确认提交'));
    await waitFor(() => {
      expect(onExecuteSQL).toHaveBeenCalled();
    });
    // 失败 → 保留待提交
    await waitFor(() => {
      expect(screen.getByTestId('edit-hint').textContent).toContain('1 项待提交');
    });
    // 撤销
    fireEvent.click(screen.getByText('撤销'));
    expect(screen.getByTestId('edit-hint').textContent).not.toContain('待提交');
  });

  it('Undo 整批回滚：逆序执行 rollbackSQL，历史标记已回滚', async () => {
    const onExecuteSQL = vi.fn(async (sql: string) => {
      if (sql.includes('SET name')) { return { ok: true }; }
      return { ok: false, error: 'blocked' };
    });
    render(
      <InlineEditableTable
        columns={['id', 'name']}
        rows={ROWS}
        tableName="t"
        primaryKey="id"
        onExecuteSQL={onExecuteSQL}
      />,
    );
    // 提交两个 UPDATE
    for (const cell of ['cell-0-name', 'cell-1-name']) {
      fireEvent.doubleClick(screen.getByTestId(cell));
      fireEvent.change(document.activeElement as HTMLInputElement, { target: { value: `V-${cell}` } });
      fireEvent.keyDown(document.activeElement as HTMLInputElement, { key: 'Enter' });
    }
    fireEvent.click(screen.getByTitle('执行所有待提交的 SQL'));
    fireEvent.click(screen.getByText('确认提交'));
    await waitFor(() => {
      expect(screen.getByTestId('edit-hint').textContent).toContain('Undo (1)');
    });

    // 展开 Undo 面板
    fireEvent.click(screen.getByText('Undo (1)'));
    expect(screen.getByText('已提交变更 (可整批或逐项回滚, IndexedDB 持久化)')).toBeTruthy();
    expect(document.body.textContent).toContain('2/2 项可回滚');
    expect(screen.getByText('(2 UPD)')).toBeTruthy();

    // 整批回滚
    fireEvent.click(screen.getByTitle('整批回滚所有未撤销的变更'));
    await waitFor(() => {
      expect(onExecuteSQL).toHaveBeenCalledTimes(4);
    });
    // 回滚按逆序（最后一条先回滚），且携带「旧值」
    expect(onExecuteSQL.mock.calls[2][0]).toContain("O''Reilly'");
    expect(onExecuteSQL.mock.calls[3][0]).toContain('LLaMA-70B');
    // 已回滚批次从 undoable 列表消失
    await waitFor(() => {
      expect(screen.queryByText('Undo (1)')).toBeNull();
    });
  });

  it('Undo 逐项回滚：rolledBackIndices 累计；重复撤销被拦截', async () => {
    const onExecuteSQL = vi.fn(async () => ({ ok: true }));
    render(
      <InlineEditableTable
        columns={['id', 'name']}
        rows={ROWS}
        tableName="t"
        primaryKey="id"
        onExecuteSQL={onExecuteSQL}
      />,
    );
    for (const cell of ['cell-0-name', 'cell-1-name']) {
      fireEvent.doubleClick(screen.getByTestId(cell));
      fireEvent.change(document.activeElement as HTMLInputElement, { target: { value: `N-${cell}` } });
      fireEvent.keyDown(document.activeElement as HTMLInputElement, { key: 'Enter' });
    }
    fireEvent.click(screen.getByTitle('执行所有待提交的 SQL'));
    fireEvent.click(screen.getByText('确认提交'));
    await waitFor(() => {
      expect(screen.getByTestId('edit-hint').textContent).toContain('Undo (1)');
    });
    fireEvent.click(screen.getByText('Undo (1)'));

    // 逐项撤销第 0 项
    const undoButtons = screen.getAllByTitle(/^回滚此项:/);
    expect(undoButtons).toHaveLength(2);
    fireEvent.click(undoButtons[0]);
    await waitFor(() => {
      expect(onExecuteSQL).toHaveBeenCalledTimes(3);
    });
    await waitFor(() => {
      expect(document.body.textContent).toContain('1/2 项可回滚');
    });
    expect(document.body.textContent).toContain('(1 UPD)');
    expect(screen.getByText('已撤销')).toBeTruthy();

    // 第 1 项也撤销 → 全部回滚 rolledBack=true
    fireEvent.click(screen.getAllByTitle(/^回滚此项:/)[0]);
    await waitFor(() => {
      expect(screen.queryByText('Undo (1)')).toBeNull();
    });
    // idbPut 记录持久化更新
    expect(idbPut).toHaveBeenCalledTimes(3); // 1 次提交 + 2 次更新
  });

  it('清除 Undo 历史 → idbClear + 面板关闭', async () => {
    const onExecuteSQL = vi.fn(async () => ({ ok: true }));
    render(
      <InlineEditableTable
        columns={['id', 'name']}
        rows={ROWS}
        tableName="t"
        primaryKey="id"
        onExecuteSQL={onExecuteSQL}
      />,
    );
    fireEvent.doubleClick(screen.getByTestId('cell-0-name'));
    fireEvent.change(document.activeElement as HTMLInputElement, { target: { value: 'Z' } });
    fireEvent.keyDown(document.activeElement as HTMLInputElement, { key: 'Enter' });
    fireEvent.click(screen.getByTitle('执行所有待提交的 SQL'));
    fireEvent.click(screen.getByText('确认提交'));
    await waitFor(() => {
      expect(screen.getByTestId('edit-hint').textContent).toContain('Undo (1)');
    });
    fireEvent.click(screen.getByText('Undo (1)'));
    fireEvent.click(screen.getByText('清除历史'));
    await waitFor(() => {
      expect(idbClear).toHaveBeenCalledWith('committedChanges');
    });
    expect(screen.queryByText(/已提交变更/)).toBeNull();
  });

  it('IndexedDB 水合：仅保留同表名历史，按时间降序、上限 20 条', async () => {
    const now = Date.now();
    // 22 条同表 + 5 条异表 → 水合后应为 20 条（同表裁剪至 20）
    idbStore.committedChanges = Array.from({ length: 27 }, (_, i) => ({
      id: `c-${i}`,
      tableName: i < 22 ? 't' : 'other',
      changes: [{
        rowIndex: 0, column: 'name', oldValue: 'a', newValue: 'b',
        type: 'update', sql: 'UPDATE t SET name = b', rollbackSQL: 'UPDATE t SET name = a',
      }],
      committedAt: now - i * 1000,
      rolledBack: false,
    }));

    render(
      <InlineEditableTable columns={['id']} rows={[{ id: 'r1' }]} tableName="t" primaryKey="id" />,
    );
    await waitFor(() => {
      expect(idbGetAll).toHaveBeenCalledWith('committedChanges');
    });
    // 水合完成 → Undo 入口出现（22 条裁剪到 20）
    const undoBtn = await screen.findByText('Undo (20)');
    fireEvent.click(undoBtn);
    expect(screen.getByText('已提交变更 (可整批或逐项回滚, IndexedDB 持久化)')).toBeTruthy();
    // 每个批次 1 条未回滚变更（批次行含时间戳 → 用全文计数）
    expect((document.body.textContent.match(/1\/1 项可回滚/g) ?? []).length).toBe(20);
  });

  it('已提交历史的 rolledBack 记录不进入 undoable 计数', async () => {
    idbStore.committedChanges = [
      {
        id: 'c-done',
        tableName: 't',
        changes: [],
        committedAt: Date.now(),
        rolledBack: true,
      },
    ];
    render(<InlineEditableTable columns={['id']} rows={[{ id: 'r1' }]} tableName="t" />);
    await act(async () => {});
    expect(screen.getByTestId('edit-hint').textContent).not.toContain('Undo');
  });
});
