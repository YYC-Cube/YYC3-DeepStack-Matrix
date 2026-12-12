/**
 * @file: local-file-manager.test.tsx
 * @description: LocalFileManager 集成测 — 三 Tab 切换/快捷操作占位提示/文件浏览导航/文件详情编辑器（脏态·保存）/日志查看器联动/报告生成（fake timers）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ops],[local-file-manager],[integration],[fake-timers],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from './rtl';
import { toast } from 'sonner';
import { useFSSlice } from '@yyc3-deepstack/store/fs-slice';
import { useLogSlice } from '@yyc3-deepstack/store/log-slice';

// CodeMirror 桩
vi.mock('@yyc3-deepstack/ide/code-editor', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@yyc3-deepstack/ide/code-editor')>();
  return {
    getLanguageLabel: actual.getLanguageLabel,
    CodeEditor: (props: { value: string; onChange: (v: string) => void; filename: string }) => (
      <textarea
        aria-label={`code-editor-${props.filename}`}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
      />
    ),
    SQLEditor: (props: { value: string; onChange: (v: string) => void }) => (
      <textarea aria-label="sql-editor" value={props.value} onChange={(e) => props.onChange(e.target.value)} />
    ),
  };
});

import { LocalFileManager } from '../LocalFileManager';

beforeEach(() => {
  cleanup();
  localStorage.clear();
  useFSSlice.setState({ fileTree: null, fileContents: {}, recentFiles: [] });
  useLogSlice.setState({
    logs: [
      { id: 'lg1', timestamp: 1700000000000, level: 'info', source: 'system', message: '推理任务完成 #12847' },
      { id: 'lg2', timestamp: 1700000001000, level: 'fatal', source: 'GPU-A100-01', message: 'GPU 驱动崩溃' },
    ],
  } as never);
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('LocalFileManager 集成', () => {
  it('默认渲染：标题/快捷操作三卡/文件 Tab（默认）与根目录 5 条目', () => {
    const { container } = render(<LocalFileManager />);
    expect(container.querySelector('h2')?.textContent).toBeTruthy();
    for (const id of ['quick-download', 'quick-backup', 'quick-clear']) {
      expect(screen.getByTestId(id)).toBeTruthy();
    }
    expect(screen.getByTestId('file-browser')).toBeTruthy();
    expect(screen.getByTestId('file-list').children.length).toBe(5); // logs/reports/backups/configs/cache
    expect(screen.getByTestId('file-d-logs').textContent).toContain('logs/');
  });

  it('快捷操作 toast 提示（演示占位）', async () => {
    const infoSpy = vi.spyOn(toast, 'info');
    render(<LocalFileManager />);
    fireEvent.click(screen.getByTestId('quick-download'));
    expect(infoSpy).toHaveBeenCalledWith('[演示] 日志导出占位：接入 Electron IPC 后生效');
    fireEvent.click(screen.getByTestId('quick-backup'));
    await act(async () => { await vi.advanceTimersByTimeAsync(900); });
    fireEvent.click(screen.getByTestId('quick-clear'));
    await act(async () => { await vi.advanceTimersByTimeAsync(900); });
    expect(infoSpy).toHaveBeenCalledWith('[演示] 备份占位：接入 Electron IPC 后生效');
    expect(infoSpy).toHaveBeenCalledWith('[演示] 缓存清理占位：接入 Electron IPC 后生效');
  });

  it('文件导航：进入 logs → 面包屑/返回上级；选中文件弹出详情卡', () => {
    const { container } = render(<LocalFileManager />);
    // 进入 logs 目录
    fireEvent.click(screen.getByTestId('file-d-logs'));
    expect(screen.getByTestId('file-d-logs-node')).toBeTruthy(); // node 子目录
    expect(screen.getByTestId('go-up-btn')).toBeTruthy();
    expect(screen.getByTestId('breadcrumb-1')?.textContent).toBe('logs');

    // 返回上级
    fireEvent.click(screen.getByTestId('go-up-btn'));
    expect(screen.queryByTestId('go-up-btn')).toBeNull();

    // 选中文件（reports/daily/2026-02-25.json）
    fireEvent.click(screen.getByTestId('file-d-reports'));
    fireEvent.click(screen.getByTestId('file-d-daily'));
    fireEvent.click(screen.getByTestId('file-f-r0225'));
    expect(screen.getByTestId('file-detail')).toBeTruthy();
    expect(screen.getByTestId('file-detail').textContent).toContain('2026-02-25.json');
    expect(screen.getByTestId('file-detail').textContent).toContain('Size:');
    // 关闭详情（onClose = 选中目录）
    fireEvent.click(screen.getByText('关闭', { exact: true }).closest('button')!);
    expect(screen.queryByTestId('file-detail')).toBeNull();
    void container;
  });

  it('文件详情编辑器：编辑内容 → 未保存 → 保存写入 zustand 并更新 size', async () => {
    const successSpy = vi.spyOn(toast, 'success');
    const { container } = render(<LocalFileManager />);
    fireEvent.click(screen.getByTestId('file-d-configs'));
    fireEvent.click(screen.getByTestId('file-f-cfg-patrol'));

    // 打开编辑器
    fireEvent.click(screen.getByText('编辑内容'));
    const editor = screen.getByLabelText('code-editor-patrol.json') as HTMLTextAreaElement;
    expect(editor.value).toContain('"system": "yyc3-matrix"');

    // 修改 → 未保存徽标
    fireEvent.change(editor, { target: { value: '{"patched":true}' } });
    expect(container.textContent).toContain('未保存');

    // 保存
    fireEvent.click(screen.getByText('保存'));
    expect(successSpy).toHaveBeenCalledWith('文件已保存');
    expect(useFSSlice.getState().fileContents['f-cfg-patrol']).toBe('{"patched":true}');
    const patched = useFSSlice.getState().fileTree!.find((n) => n.id === 'd-configs')!.children![0];
    expect(patched.size).toBe(16);

    // 关闭编辑
    fireEvent.click(screen.getByText('关闭编辑'));
    expect(screen.queryByLabelText('code-editor-patrol.json')).toBeNull();
  });

  it('日志 Tab：LogViewer 渲染统一日志，级别过滤联动列表', () => {
    render(<LocalFileManager />);
    fireEvent.click(screen.getByTestId('tab-logs'));
    expect(screen.getByTestId('log-viewer')).toBeTruthy();
    expect(screen.getByTestId('log-viewer').textContent).toContain('(2 条)');
    expect(screen.getByTestId('log-entry-lg2').textContent).toContain('FATAL');

    // 修复后（治理覆盖率战役 #4）：传入过滤后的 fs.logs，fatal 过滤仅剩 lg2
    fireEvent.click(screen.getByTestId('level-fatal'));
    expect(screen.getByTestId('log-viewer').textContent).toContain('(1 条)');
    expect(screen.queryByTestId('log-entry-lg1')).toBeNull();
    expect(screen.getByTestId('log-entry-lg2')).toBeTruthy();

    // 恢复「全部」→ 全量回归
    fireEvent.click(screen.getByTestId('level-all'));
    expect(screen.getByTestId('log-viewer').textContent).toContain('(2 条)');
    expect(screen.getByTestId('log-entry-lg1')).toBeTruthy();

    // 来源过滤同样联动：lg1 来源 system，lg2 来源 GPU-A100-01
    fireEvent.change(screen.getByTestId('source-filter'), { target: { value: 'GPU-A100-01' } });
    expect(screen.getByTestId('log-viewer').textContent).toContain('(1 条)');
    expect(screen.queryByTestId('log-entry-lg1')).toBeNull();
    expect(screen.getByTestId('log-entry-lg2')).toBeTruthy();

    // 搜索过滤联动（先还原来源过滤）
    fireEvent.change(screen.getByTestId('source-filter'), { target: { value: 'all' } });
    fireEvent.change(screen.getByTestId('log-search'), { target: { value: 'GPU 驱动崩溃' } });
    expect(screen.getByTestId('log-viewer').textContent).toContain('(1 条)');
    expect(screen.queryByTestId('log-entry-lg1')).toBeNull();
    expect(screen.getByTestId('log-entry-lg2')).toBeTruthy();

    // 无命中 → 空态
    fireEvent.change(screen.getByTestId('log-search'), { target: { value: '不存在的消息xyz' } });
    expect(screen.getByText('暂无匹配日志')).toBeTruthy();
  });

  it('报告 Tab：生成（fake timers）→ 已生成列表 + 预览', async () => {
    const successSpy = vi.spyOn(toast, 'success');
    render(<LocalFileManager />);
    fireEvent.click(screen.getByTestId('tab-reports'));
    expect(screen.getByTestId('report-generator')).toBeTruthy();

    fireEvent.click(screen.getByTestId('generate-btn'));
    expect(screen.getByTestId('generate-btn').textContent).toContain('生成中...');
    await act(async () => { await vi.advanceTimersByTimeAsync(3500); });

    expect(screen.getByTestId('report-list')).toBeTruthy();
    const today = new Date().toISOString().slice(0, 10);
    expect(screen.getByText(`yyc3-performance-${today}.json`)).toBeTruthy();
    expect(successSpy).toHaveBeenCalledWith('性能报告已生成');

    // 预览
    const previewBtn = document.querySelector('[data-testid^="preview-"]')!;
    fireEvent.click(previewBtn);
    expect(screen.getByTestId('report-preview').textContent).toContain('"type": "performance"');
  });
});
