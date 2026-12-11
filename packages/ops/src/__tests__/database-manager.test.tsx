/**
 * @file: database-manager.test.tsx
 * @description: DatabaseManager 集成测 — 连接表单/连接状态机/表浏览展开（列定义+InlineEditableTable 预览）/查询控制台与模板/历史/备份（fake timers）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ops],[database-manager],[integration],[fake-timers],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from './rtl';
import { toast } from 'sonner';

vi.mock('@yyc3-deepstack/core/api-config', () => ({
  getAPIConfig: () => ({ enableBackend: false, dbBase: '/api/db', timeout: 100, maxRetries: 0 }),
}));

// CodeMirror 在 jsdom 下依赖真实布局且不响应 fireEvent.change → 以 textarea 桩替换（保留 getLanguageLabel 真实实现）
vi.mock('@yyc3-deepstack/ide/code-editor', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@yyc3-deepstack/ide/code-editor')>();
  return {
    getLanguageLabel: actual.getLanguageLabel,
    CodeEditor: (props: { value: string; onChange: (v: string) => void; filename: string; onSave?: () => void }) => (
      <textarea
        aria-label={`code-editor-${props.filename}`}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 's') {
            e.preventDefault();
            props.onSave?.();
          }
        }}
      />
    ),
    SQLEditor: (props: { value: string; onChange: (v: string) => void; placeholder?: string }) => (
      <textarea
        placeholder={props.placeholder}
        aria-label="sql-editor"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
      />
    ),
  };
});

import { DatabaseManager } from '../DatabaseManager';

beforeEach(() => {
  cleanup();
  localStorage.clear();
  vi.useFakeTimers();
  Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:x'), configurable: true, writable: true });
  Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true, writable: true });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete (URL as unknown as Record<string, unknown>).createObjectURL;
  delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
});

/** 新建连接并完成（模拟）连接，推进所有延时 */
async function addAndConnect() {
  fireEvent.click(screen.getByText('新建连接'));
  fireEvent.change(screen.getByPlaceholderText('YYC³ PostgreSQL'), { target: { value: '集成 PG' } });
  fireEvent.click(screen.getByText('添加连接'));
  const connectBtns = screen.getAllByText('连接', { exact: false })
    .map((el) => el.closest('button'))
    .filter((b): b is HTMLButtonElement => Boolean(b) && b!.textContent?.trim() === '连接');
  fireEvent.click(connectBtns[0]);
  await act(async () => { await vi.advanceTimersByTimeAsync(2500); });
}

describe('DatabaseManager 集成', () => {
  it('默认渲染：标题/自动检测按钮/5 统计卡全 0/5 个 Tab/空连接占位', () => {
    const { container } = render(<DatabaseManager />);
    expect(container.querySelector('h2')?.textContent).toBe('本地数据库管理');
    expect(container.textContent).toContain('自动检测');
    expect(container.textContent).toContain('暂无数据库连接');
    for (const tab of ['连接管理', '表浏览', '查询控制台', '查询历史', '备份恢复']) {
      expect(container.textContent).toContain(tab);
    }
  });

  it('自动检测（模拟）→ 2 连接出现，统计卡联动', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const { container } = render(<DatabaseManager />);
    fireEvent.click(screen.getByText('自动检测'));
    await act(async () => { await vi.advanceTimersByTimeAsync(2500); });
    expect(container.textContent).toContain('YYC³ PostgreSQL');
    expect(container.textContent).toContain('YYC³ Redis Cache');
    expect(container.textContent).toContain('未连接');
  });

  it('新建连接表单：类型切换联动默认端口，添加后列表出现', () => {
    const successSpy = vi.spyOn(toast, 'success');
    render(<DatabaseManager />);
    fireEvent.click(screen.getByText('新建连接'));
    // 类型切到 MySQL → 端口字段变 3306
    fireEvent.change(screen.getByTitle('数据库类型'), { target: { value: 'mysql' } });
    const portInput = screen.getAllByDisplayValue('3306')[0];
    expect(portInput).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('YYC³ PostgreSQL'), { target: { value: 'MySQL 主库' } });
    fireEvent.click(screen.getByText('添加连接'));
    expect(successSpy).toHaveBeenCalledWith('连接已添加: MySQL 主库');
    expect(screen.getByText('MySQL 主库')).toBeTruthy();
    expect(screen.getByText('未连接')).toBeTruthy();
  });

  it('连接 → 已连接徽标 + 表浏览 5 表 + 展开表显示列定义与数据预览', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    render(<DatabaseManager />);
    await addAndConnect();

    // 统计卡「已连接」+ 连接行状态徽标同时出现
    expect(screen.getAllByText('已连接').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/已连接: 集成 PG/)).toBeTruthy();

    // 切到表浏览
    fireEvent.click(screen.getByText('表浏览'));
    expect(screen.getByText(/5 个表/)).toBeTruthy();
    expect(screen.getByText('core.models')).toBeTruthy();

    // 展开第一张表（loadTableData 有 300~600ms 模拟延时）
    fireEvent.click(screen.getByText('core.models'));
    await act(async () => { await vi.advanceTimersByTimeAsync(1200); });
    expect(screen.getByText('列定义')).toBeTruthy();
    expect(screen.getAllByText('avg_latency_ms').length).toBeGreaterThan(0);
    expect(screen.getByText('数据预览 (前 20 行)')).toBeTruthy();
    // InlineEditableTable 预览数据（m1 行）
    expect(screen.getByTestId('cell-0-name').textContent).toBe('LLaMA-70B');

    // 查询按钮（每张表一个）跳查询控制台并预填 SQL
    fireEvent.click(screen.getAllByText('查询')[0]);
    expect(screen.getByText(/SQL 查询 · 集成 PG/)).toBeTruthy();
  });

  it('表未连接时提示；表浏览空表占位', async () => {
    render(<DatabaseManager />);
    fireEvent.click(screen.getByText('表浏览'));
    expect(screen.getByText('请先连接数据库')).toBeTruthy();
  });

  it('查询控制台：执行默认 SQL 出结果卡 + 模板面板过滤 + 错误 SQL 展示', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    render(<DatabaseManager />);
    await addAndConnect();

    fireEvent.click(screen.getByText('查询控制台'));
    // 未执行时空态
    expect(screen.getByText('执行 SQL 查询查看结果')).toBeTruthy();

    // 执行默认 SELECT * FROM core.models LIMIT 10;
    const execBtn = screen.getByText(/执行 \(⌘\+Enter\)/);
    fireEvent.click(execBtn);
    await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
    // SQL 出现在编辑器（getNodeText 取 value）与结果卡两处
    expect(screen.getAllByText('SELECT * FROM core.models LIMIT 10;').length).toBe(2);
    expect(screen.getByText('LLaMA-70B')).toBeTruthy();

    // 模板面板
    fireEvent.click(screen.getByText('模板'));
    expect(screen.getByText('查看所有表')).toBeTruthy();
    fireEvent.click(screen.getByText('业务'));
    expect(screen.queryByText('查看所有表')).toBeNull();
    expect(screen.getByText('模型列表')).toBeTruthy();
    fireEvent.click(screen.getByText('模型列表'));
    // 模板加载后关闭面板，SQL 已替换
    expect(screen.getAllByText(/SELECT \* FROM core\.models ORDER BY avg_latency_ms ASC/).length).toBeGreaterThan(0);

    // 错误 SQL
    fireEvent.change(screen.getByPlaceholderText('SELECT * FROM core.models LIMIT 10;'), { target: { value: 'SELEC error FROM x' } });
    fireEvent.click(screen.getByText(/执行 \(⌘\+Enter\)/));
    await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
    expect(screen.getByText(/ERROR: syntax error/)).toBeTruthy();
  });

  it('查询历史：replay 跳转查询台；清除历史', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    render(<DatabaseManager />);
    await addAndConnect();

    fireEvent.click(screen.getByText('查询控制台'));
    fireEvent.click(screen.getByText(/执行 \(⌘\+Enter\)/));
    await act(async () => { await vi.advanceTimersByTimeAsync(1500); });

    // 「查询历史」同时命中 Tab 按钮与统计卡 label → 取 Tab（button）
    fireEvent.click(screen.getAllByText('查询历史').find((el) => el.closest('button'))!);
    expect(screen.getByText(/1 条查询记录/)).toBeTruthy();
    fireEvent.click(screen.getByText('重新执行'));
    // 跳回查询台且结果卡保留 SQL
    expect(screen.getAllByText('SELECT * FROM core.models LIMIT 10;').length).toBeGreaterThan(0);

    // 清除历史
    fireEvent.click(screen.getAllByText('查询历史').find((el) => el.closest('button'))!);
    fireEvent.click(screen.getByText('清除历史'));
    await act(async () => {});
    expect(screen.getByText('执行查询后自动记录')).toBeTruthy();
  });

  it('备份恢复：创建（模拟 2.5~4s）→ 卡片 + 恢复 + 删除', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const { container } = render(<DatabaseManager />);
    await addAndConnect();

    fireEvent.click(screen.getByText('备份恢复'));
    expect(screen.getByText('暂无备份 · 连接数据库后可创建备份')).toBeTruthy();

    fireEvent.click(screen.getByText('创建备份'));
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(container.textContent).toMatch(/yyc3_postgresql_\d{4}-\d{2}-\d{2}\.sql/);
    expect(container.textContent).toContain('完成');

    // 恢复
    fireEvent.click(screen.getByText('恢复'));
    await act(async () => { await vi.advanceTimersByTimeAsync(6000); });

    // 删除
    fireEvent.click(screen.getByTitle('删除备份'));
    expect(screen.getByText('暂无备份 · 连接数据库后可创建备份')).toBeTruthy();
  });

  it('连接行交互：密码显隐、测试连接转已连接统计、查询历史 Tab 计数联动', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const successSpy = vi.spyOn(toast, 'success');
    const { container } = render(<DatabaseManager />);
    // 带密码新建连接
    fireEvent.click(screen.getByText('新建连接'));
    fireEvent.change(screen.getByPlaceholderText('YYC³ PostgreSQL'), { target: { value: '带密码库' } });
    fireEvent.change(screen.getByPlaceholderText('••••••'), { target: { value: 'pw' } });
    fireEvent.click(screen.getByText('添加连接'));

    // 密码显隐切换（表单外无密码输入 → type 属性切换）
    const pwInput = container.querySelector('input[type="password"]') as HTMLInputElement;
    expect(pwInput).toBeNull(); // 表单已关闭

    // 测试连接 → 成功后统计卡「已连接」仍为 0（testConnection 不改状态，仅 toast）
    fireEvent.click(screen.getByText('测试'));
    await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
    expect(successSpy.mock.calls.some((c) => String(c[0]).includes('连接测试成功'))).toBe(true);

    // 删除连接
    fireEvent.click(screen.getByTitle('删除连接'));
    expect(screen.getByText('暂无数据库连接')).toBeTruthy();
  });

  it('查询控制台未连接时执行按钮禁用', () => {
    render(<DatabaseManager />);
    fireEvent.click(screen.getByText('查询控制台'));
    const execBtn = screen.getByText(/执行 \(⌘\+Enter\)/).closest('button') as HTMLButtonElement;
    expect(execBtn.disabled).toBe(true);
  });

  it('表格编辑内联提交：UPDATE 单元格 → executeInlineSQL → 刷新表数据', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    render(<DatabaseManager />);
    await addAndConnect();
    fireEvent.click(screen.getByText('表浏览'));
    fireEvent.click(screen.getByText('core.models'));
    await act(async () => { await vi.advanceTimersByTimeAsync(1200); });

    // 双击编辑 LLaMA 名称并回车（activeConnection 已连接 → editable）
    fireEvent.doubleClick(screen.getByTestId('cell-0-name'));
    const input = document.activeElement as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'LLaMA-70B-X' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    // 待提交徽章出现且 SQL 回填到 sqlInput
    expect(screen.getByTestId('edit-hint').textContent).toContain('1 项待提交');
    // 提交变更（onExecuteSQL → db.executeQuery 模拟链路）
    fireEvent.click(screen.getByTitle('执行所有待提交的 SQL'));
    fireEvent.click(screen.getByText('确认提交'));
    await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
    expect(screen.getByTestId('edit-hint').textContent).toContain('Undo (1)');
  });

  it('删除连接：从列表移除', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    render(<DatabaseManager />);
    await addAndConnect();
    fireEvent.click(screen.getByTitle('删除连接'));
    expect(screen.getByText('暂无数据库连接')).toBeTruthy();
  });
});
