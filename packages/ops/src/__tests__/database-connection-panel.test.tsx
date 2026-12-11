/**
 * @file: database-connection-panel.test.tsx
 * @description: DatabaseConnectionPanel 集成测 — 连接 CRUD/密码显隐/三步测试连接状态机/连接池配置钳制/SQL 快速测试安全拦截与历史（fake timers）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ops],[database-connection-panel],[integration],[fake-timers],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from './rtl';
import { toast } from 'sonner';
import { useDbConnSlice } from '@yyc3-deepstack/store/db-conn-slice';

// CodeMirror 桩（同 database-manager 测试）
vi.mock('@yyc3-deepstack/ide/code-editor', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@yyc3-deepstack/ide/code-editor')>();
  return {
    getLanguageLabel: actual.getLanguageLabel,
    CodeEditor: (props: { value: string; onChange: (v: string) => void; filename: string }) => (
      <textarea aria-label={`code-editor-${props.filename}`} value={props.value} onChange={(e) => props.onChange(e.target.value)} />
    ),
    SQLEditor: (props: { value: string; onChange: (v: string) => void; placeholder?: string }) => (
      <textarea placeholder={props.placeholder} aria-label="sql-editor" value={props.value} onChange={(e) => props.onChange(e.target.value)} />
    ),
  };
});

import { DatabaseConnectionPanel } from '../DatabaseConnectionPanel';

const resetSlice = () => {
  useDbConnSlice.setState({
    connections: [],
    poolConfig: {
      minConnections: 2, maxConnections: 10, idleTimeoutMs: 30000,
      acquireTimeoutMs: 5000, maxRetries: 3, healthCheckIntervalMs: 60000,
      enableAutoScale: true, enableHealthCheck: true,
    },
    sqlHistory: [],
  });
};

/** 添加一个连接（走新建表单） */
function addConn(name = '主数据库') {
  fireEvent.click(screen.getByTestId('db-new-connection-btn'));
  fireEvent.change(screen.getByPlaceholderText('主数据库'), { target: { value: name } });
  fireEvent.click(screen.getByText('创建连接'));
}

beforeEach(() => {
  cleanup();
  localStorage.clear();
  resetSlice();
  vi.useFakeTimers();
  vi.spyOn(Math, 'random').mockReturnValue(0.5); // 每步 1000ms；成功率 > 0.2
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

describe('DatabaseConnectionPanel 集成', () => {
  it('默认渲染：标题/4 工具按钮/空连接占位/环境名', () => {
    const { container } = render(<DatabaseConnectionPanel />);
    expect(container.querySelector('h2')?.textContent).toBe('数据库连接管理');
    expect(container.textContent).toContain('YYC³ Cloud Intelli-Matrix');
    for (const id of ['db-export-btn', 'db-import-btn', 'db-reset-btn', 'db-new-connection-btn']) {
      expect(screen.getByTestId(id)).toBeTruthy();
    }
    expect(screen.getByText('暂无数据库连接')).toBeTruthy();
    expect(container.textContent).toContain('连接池配置');
    expect(container.textContent).toContain('SQL 快速测试');
  });

  it('新建连接：类型切换联动端口，创建后卡片字段完整', () => {
    render(<DatabaseConnectionPanel />);
    fireEvent.click(screen.getByTestId('db-new-connection-btn'));
    // 默认 draft: postgresql / localhost / 5432
    expect(screen.getByDisplayValue('5432')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('数据库类型'), { target: { value: 'redis' } });
    expect(screen.getByDisplayValue('6379')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('端口'), { target: { value: '6380' } });
    fireEvent.change(screen.getByPlaceholderText('主数据库'), { target: { value: '缓存库' } });
    fireEvent.change(screen.getByLabelText('密码'), { target: { value: 'pw-123' } });
    fireEvent.click(screen.getByText('创建连接'));

    expect(screen.getByText('缓存库')).toBeTruthy();
    const card = screen.getByText('缓存库').closest('[class*="p-4"]')!;
    expect(card.textContent).toContain('6380');
    expect(card.textContent).toContain('••••••'); // 密码默认掩码
    expect(useDbConnSlice.getState().connections[0].password).toBe('pw-123');
  });

  it('密码显隐切换 + 编辑保存 + 删除', () => {
    render(<DatabaseConnectionPanel />);
    addConn();
    const card = screen.getByText('主数据库').closest('[class*="p-4"]')!;

    // 显隐
    fireEvent.click(card.querySelector('button.p-0\\.5')!);
    expect(card.textContent).toContain('(空)'); // 密码为空 → (空)

    // 编辑：改主机并保存
    fireEvent.click(screen.getByText('编辑'));
    fireEvent.change(screen.getByPlaceholderText('host'), { target: { value: '10.0.0.9' } });
    fireEvent.click(screen.getByText('保存'));
    expect(useDbConnSlice.getState().connections[0].host).toBe('10.0.0.9');
    expect(useDbConnSlice.getState().connections[0].status).toBe('disconnected'); // 保存后强制断开

    // 删除
    fireEvent.click(screen.getByText('删除'));
    expect(useDbConnSlice.getState().connections).toHaveLength(0);
    expect(screen.getByText('暂无数据库连接')).toBeTruthy();
  });

  it('导出按钮触发下载；重置按钮 toast 提示迁移', () => {
    const infoSpy = vi.spyOn(toast, 'info');
    render(<DatabaseConnectionPanel />);
    addConn();
    fireEvent.click(screen.getByTestId('db-export-btn'));
    expect(URL.createObjectURL).toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('db-reset-btn'));
    expect(infoSpy.mock.calls.some((c) => c[0] === '重置功能已迁移至统一Store')).toBe(true);
  });

  it('测试连接：三步 toast → 成功率 80% → 状态转 connected', async () => {
    const successSpy = vi.spyOn(toast, 'success');
    render(<DatabaseConnectionPanel />);
    addConn();

    fireEvent.click(screen.getByText('测试连接'));
    expect(useDbConnSlice.getState().connections[0].status).toBe('testing');
    // 三步 × 1000ms
    await act(async () => { await vi.advanceTimersByTimeAsync(3500); });
    expect(useDbConnSlice.getState().connections[0].status).toBe('connected');
    expect(successSpy.mock.calls.some((c) => c[0] === '连接测试成功')).toBe(true);
  });

  it('测试连接失败分支（random ≤ 0.2）→ error 状态', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const errorSpy = vi.spyOn(toast, 'error');
    render(<DatabaseConnectionPanel />);
    addConn();
    fireEvent.click(screen.getByText('测试连接'));
    await act(async () => { await vi.advanceTimersByTimeAsync(3500); });
    expect(useDbConnSlice.getState().connections[0].status).toBe('error');
    expect(errorSpy.mock.calls.some((c) => c[0] === '连接测试失败: 模拟超时')).toBe(true);
  });

  it('连接池配置：展开后数值钳制（min/max）、布尔开关、重置默认', () => {
    render(<DatabaseConnectionPanel />);
    fireEvent.click(screen.getByText('连接池配置').closest('div.cursor-pointer')!);
    // 展开后出现数值输入
    const minInput = screen.getByLabelText('最小连接数') as HTMLInputElement;
    expect(minInput.value).toBe('2');

    // 钳制：min 输入 -5 → 钳到 0；max 输入 9999 → 钳到 200
    fireEvent.change(minInput, { target: { value: '-5' } });
    expect(useDbConnSlice.getState().poolConfig.minConnections).toBe(0);
    fireEvent.change(screen.getByLabelText('最大连接数'), { target: { value: '9999' } });
    expect(useDbConnSlice.getState().poolConfig.maxConnections).toBe(200);
    // 非法输入回落 min
    fireEvent.change(screen.getByLabelText('空闲超时'), { target: { value: 'abc' } });
    expect(useDbConnSlice.getState().poolConfig.idleTimeoutMs).toBe(1000);

    // 开关
    fireEvent.click(screen.getByLabelText('自动伸缩'));
    expect(useDbConnSlice.getState().poolConfig.enableAutoScale).toBe(false);

    // 重置
    const infoSpy = vi.spyOn(toast, 'info');
    fireEvent.click(screen.getByText('重置默认'));
    expect(useDbConnSlice.getState().poolConfig.maxConnections).toBe(10);
    expect(infoSpy.mock.calls.some((c) => c[0] === '连接池配置已重置')).toBe(true);
  });

  it('SQL 快速测试：SELECT 结果表 / DROP 安全拦截 / INSERT 影响行 / 历史记录与回填清除', async () => {
    render(<DatabaseConnectionPanel />);
    addConn();
    fireEvent.click(screen.getByText('SQL 快速测试').closest('div.cursor-pointer')!);

    const editor = screen.getByLabelText('sql-editor') as HTMLTextAreaElement;
    expect(editor.value).toContain('SELECT * FROM nodes');

    // SELECT
    fireEvent.click(screen.getByText('执行'));
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(screen.getByText('3 行')).toBeTruthy();
    expect(screen.getByText('GPU-A100-01')).toBeTruthy();
    expect(useDbConnSlice.getState().sqlHistory).toHaveLength(1);

    // DROP → 安全拦截
    fireEvent.change(editor, { target: { value: 'DROP TABLE nodes;' } });
    fireEvent.click(screen.getByText('执行'));
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(screen.getByText('安全拦截: 危险操作 (DROP/DELETE/TRUNCATE) 已被阻止')).toBeTruthy();
    expect(useDbConnSlice.getState().sqlHistory).toHaveLength(2);

    // INSERT → affected_rows
    fireEvent.change(editor, { target: { value: 'INSERT INTO nodes VALUES (1);' } });
    fireEvent.click(screen.getByText('执行'));
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(screen.getByText('affected_rows')).toBeTruthy();

    // SHOW → 表清单
    fireEvent.change(editor, { target: { value: 'SHOW TABLES;' } });
    fireEvent.click(screen.getByText('执行'));
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(screen.getByText('table_name')).toBeTruthy();

    // 历史：4 条去重后...（历史是 [sql 去重]，4 次执行 4 条不同 SQL）
    expect(useDbConnSlice.getState().sqlHistory).toHaveLength(4);
    expect(screen.getByText('历史查询 (4)')).toBeTruthy();
    // 点击历史 → 回填编辑器
    fireEvent.click(screen.getAllByText('SHOW TABLES;')[0]);
    expect((screen.getByLabelText('sql-editor') as HTMLTextAreaElement).value).toBe('SHOW TABLES;');

    // 清除历史
    fireEvent.click(screen.getByText('清除'));
    expect(useDbConnSlice.getState().sqlHistory).toHaveLength(0);
  });

  it('无可用连接时下拉显示占位', () => {
    render(<DatabaseConnectionPanel />);
    fireEvent.click(screen.getByText('SQL 快速测试').closest('div.cursor-pointer')!);
    expect(screen.getByText('无可用连接')).toBeTruthy();
  });
});
