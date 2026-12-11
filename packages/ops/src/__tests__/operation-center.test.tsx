/**
 * @file: operation-center.test.tsx
 * @description: OperationCenter 集成测 — 真实 hook + i18n 默认上下文裸渲染：分类切换/快捷操作执行/模板创建运行删除/日志流（fake timers）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ops],[operation-center],[integration],[fake-timers],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from './rtl';
import { toast } from 'sonner';
import { OperationCenter } from '../OperationCenter';

beforeEach(() => {
  cleanup();
  localStorage.clear();
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('OperationCenter 集成', () => {
  it('默认渲染：标题/5 分类 Tab/12 快捷操作/3 模板/日志流', () => {
    const { container } = render(<OperationCenter />);
    expect(container.querySelector('h2')?.textContent).toBeTruthy();
    expect(screen.getByTestId('operation-category')).toBeTruthy();
    for (const key of ['all', 'node', 'model', 'task', 'system', 'custom']) {
      expect(screen.getByTestId(`category-${key}`)).toBeTruthy();
    }
    expect(screen.getByTestId('quick-action-grid').querySelectorAll('button')).toHaveLength(12);
    expect(screen.getByTestId('operation-template').textContent).toContain('(3)');
    expect(screen.getByTestId('operation-log-stream').textContent).toContain('(12)');
    // 快捷操作卡片计数
    expect(container.textContent).toContain('(12)');
  });

  it('分类切换过滤快捷操作（node → 3 项），再次点全部恢复', () => {
    render(<OperationCenter />);
    fireEvent.click(screen.getByTestId('category-node'));
    expect(screen.getByTestId('quick-action-grid').querySelectorAll('button')).toHaveLength(3);
    fireEvent.click(screen.getByTestId('category-all'));
    expect(screen.getByTestId('quick-action-grid').querySelectorAll('button')).toHaveLength(12);
  });

  it('执行快捷操作：按钮进入 running（禁用）→ 推进后成功 toast + 日志 +1', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const successSpy = vi.spyOn(toast, 'success');
    render(<OperationCenter />);

    const qa1 = screen.getByTestId('action-qa1');
    fireEvent.click(qa1);
    // running 态：disabled
    expect((screen.getByTestId('action-qa1') as HTMLButtonElement).disabled).toBe(true);

    await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
    expect(successSpy).toHaveBeenCalledWith('重启节点 执行成功');
    expect(screen.getByTestId('operation-log-stream').textContent).toContain('(13)');
    expect(screen.getByTestId('operation-log-stream').textContent).toContain('重启节点');
    // 3s 后状态回 pending
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect((screen.getByTestId('action-qa1') as HTMLButtonElement).disabled).toBe(false);
  });

  it('危险操作二次确认后才执行', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    render(<OperationCenter />);
    fireEvent.click(screen.getByTestId('action-qa6')); // 批量重启（dangerous）
    expect(screen.getByTestId('action-qa6').textContent).toContain('确认 批量重启？');
    fireEvent.click(screen.getByTestId('action-qa6'));
    expect((screen.getByTestId('action-qa6') as HTMLButtonElement).disabled).toBe(true);
  });

  it('模板创建 → 列表 +1 → 运行产出 2 条步骤日志 → 删除 -1', async () => {
    const infoSpy = vi.spyOn(toast, 'info');
    render(<OperationCenter />);

    // 创建
    fireEvent.click(screen.getByTestId('add-template-btn'));
    fireEvent.change(screen.getByTestId('template-name-input'), { target: { value: '集成巡检' } });
    const stepsArea = screen.getByPlaceholderText(/步骤（每行一个）/);
    fireEvent.change(stepsArea, { target: { value: '第一步\n第二步' } });
    fireEvent.click(screen.getByTestId('create-template-btn'));
    expect(screen.getByTestId('operation-template').textContent).toContain('(4)');
    expect(screen.getByText('集成巡检')).toBeTruthy();

    // 运行（2 步 × 800ms）：最新创建的模板在列表尾部
    const runButtons = screen.getAllByTitle('执行模板');
    fireEvent.click(runButtons[runButtons.length - 1]);
    await act(async () => { await vi.advanceTimersByTimeAsync(1800); });
    expect(infoSpy).toHaveBeenCalledWith('正在执行模板：集成巡检', { description: '共 2 步' });
    expect(screen.getByTestId('operation-log-stream').textContent).toContain('[集成巡检] 第一步');

    // 删除
    const delButtons = screen.getAllByTitle('删除模板');
    fireEvent.click(delButtons[delButtons.length - 1]);
    expect(screen.getByTestId('operation-template').textContent).toContain('(3)');
  });

  it('日志流：切换 search 模式输入关键词过滤', async () => {
    render(<OperationCenter />);
    fireEvent.click(screen.getByTestId('log-filter-search'));
    const input = screen.getByTestId('log-search-input');
    fireEvent.change(input, { target: { value: 'dev_li' } });
    // dev_li 的日志（2 条 mock 数据 + 标题行）
    await act(async () => {});
    const stream = screen.getByTestId('operation-log-stream');
    expect(stream.textContent).toContain('(2)');
    expect(stream.textContent).toContain('更新 DeepSeek-V3 参数');
  });
});
