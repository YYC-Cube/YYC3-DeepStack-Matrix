/**
 * @file: node-detail-modal.test.tsx
 * @description: NodeDetailModal 组件深测 — 统计格/状态徽标/日志面板互斥/重启二次确认（fake timers 2s）/移除二次确认/遮罩关闭
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [monitor],[node-detail-modal],[component],[fake-timers],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { act, cleanup, fireEvent, render, screen } from './rtl';
import { NodeDetailModal } from '../NodeDetailModal';
import type { NodeData } from '@yyc3-deepstack/core/types';

const NODE: NodeData = {
  id: 'GPU-A100-03', status: 'warning', gpu: 98, mem: 94, temp: 82, model: 'DeepSeek-V3', tasks: 89,
};

const baseProps = () => ({
  node: NODE,
  onClose: vi.fn(),
  onNodeRemoved: vi.fn(),
});

// recharts ResponsiveContainer 依赖 ResizeObserver
if (typeof globalThis.ResizeObserver === 'undefined') {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
}

describe('NodeDetailModal', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(toast, 'success').mockImplementation(() => undefined as never);
    cleanup();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('头部：节点 id/状态徽标（warning → 预警）/当前模型；统计格四项', () => {
    const { container } = render(<NodeDetailModal {...baseProps()} />);
    expect(container.querySelector('h2')?.textContent).toBe('GPU-A100-03');
    expect(container.textContent).toContain('预警');
    expect(container.textContent).toContain('DeepSeek-V3');
    expect(container.textContent).toContain('98%');
    expect(container.textContent).toContain('94%');
    expect(container.textContent).toContain('82°C');
    expect(container.textContent).toContain('89');
    // 温度 > 75 → 红色
    expect(container.textContent).toContain('历史负载趋势');
  });

  it('状态分支：active → 运行中；inactive → 离线', () => {
    const first = render(
      <NodeDetailModal {...baseProps()} node={{ ...NODE, id: 'GPU-OK', status: 'active', temp: 60 }} />,
    );
    expect(first.container.textContent).toContain('运行中');
    expect(first.container.textContent).toContain('60°C');
    first.unmount();
    cleanup();
    const second = render(
      <NodeDetailModal {...baseProps()} node={{ ...NODE, id: 'GPU-OFF', status: 'inactive', temp: 40 }} />,
    );
    expect(second.container.textContent).toContain('离线');
    second.unmount();
  });

  it('查看日志：日志面板展开（6 条 mock 日志）→ 再点收起', () => {
    const { container } = render(<NodeDetailModal {...baseProps()} />);
    expect(screen.queryByTestId('log-panel')).toBeNull();
    fireEvent.click(screen.getByTestId('view-logs-btn'));
    expect(screen.getByTestId('log-panel')).toBeTruthy();
    expect(container.textContent).toContain('节点日志 - GPU-A100-03');
    expect(container.textContent).toContain('推理任务 #12847 完成，耗时 1.2s');
    expect(container.textContent).toContain('GPU 温度升高至 72°C');
    expect(container.textContent).toContain('KV-Cache 命中率 94.2%');
    fireEvent.click(screen.getByTestId('view-logs-btn'));
    expect(screen.queryByTestId('log-panel')).toBeNull();
  });

  it('操作互斥：打开重启确认后点查看日志 → 仅日志面板保留', () => {
    render(<NodeDetailModal {...baseProps()} />);
    fireEvent.click(screen.getByTestId('restart-node-btn'));
    expect(screen.getByTestId('restart-confirm')).toBeTruthy();
    fireEvent.click(screen.getByTestId('view-logs-btn'));
    expect(screen.queryByTestId('restart-confirm')).toBeNull();
    expect(screen.getByTestId('log-panel')).toBeTruthy();
    // 再点移除 → 日志同样关闭，移除确认出现
    fireEvent.click(screen.getByTestId('remove-node-btn'));
    expect(screen.queryByTestId('log-panel')).toBeNull();
    expect(screen.getByTestId('remove-confirm')).toBeTruthy();
  });

  it('重启链路（fake timers）：确认 → toast + 重启中徽标 → 2s 后恢复', () => {
    vi.useFakeTimers();
    const { container } = render(<NodeDetailModal {...baseProps()} />);
    fireEvent.click(screen.getByTestId('restart-node-btn'));
    expect(container.textContent).toContain('确认重启节点 GPU-A100-03？');
    expect(container.textContent).toContain('重启将中断当前 89 个推理任务');
    fireEvent.click(screen.getByTestId('restart-confirm-btn'));
    expect(toast.success).toHaveBeenCalledWith('节点 GPU-A100-03 重启指令已发送', expect.objectContaining({ description: '预计 30 秒内完成重启' }));
    // 重启中：按钮禁用 + 徽标
    expect((screen.getByTestId('restart-node-btn') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId('remove-node-btn') as HTMLButtonElement).disabled).toBe(true);
    expect(container.textContent).toContain('重启中...');
    // 取消按钮已随 confirm 消失
    expect(screen.queryByTestId('restart-cancel-btn')).toBeNull();

    act(() => { vi.advanceTimersByTime(2000); });
    expect((screen.getByTestId('restart-node-btn') as HTMLButtonElement).disabled).toBe(false);
    expect(container.textContent).not.toContain('重启中...');
    expect(toast.success).toHaveBeenCalledWith('节点 GPU-A100-03 重启完成', expect.objectContaining({ description: '节点已恢复在线' }));
  });

  it('重启取消：取消按钮关闭确认框，不触发重启', () => {
    const { container } = render(<NodeDetailModal {...baseProps()} />);
    fireEvent.click(screen.getByTestId('restart-node-btn'));
    fireEvent.click(screen.getByTestId('restart-cancel-btn'));
    expect(screen.queryByTestId('restart-confirm')).toBeNull();
    expect(container.textContent).not.toContain('重启中...');
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('移除链路：确认 → onNodeRemoved(nodeId) + onClose + toast', () => {
    const props = baseProps();
    render(<NodeDetailModal {...props} />);
    fireEvent.click(screen.getByTestId('remove-node-btn'));
    expect(screen.getByText('确认移除节点 GPU-A100-03？')).toBeTruthy();
    fireEvent.click(screen.getByTestId('remove-confirm-btn'));
    expect(props.onNodeRemoved).toHaveBeenCalledWith('GPU-A100-03');
    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith('节点 GPU-A100-03 已从集群移除', expect.objectContaining({ description: '相关任务已迁移到其他节点' }));
  });

  it('移除取消：取消按钮关闭确认框，无回调', () => {
    const props = baseProps();
    render(<NodeDetailModal {...props} />);
    fireEvent.click(screen.getByTestId('remove-node-btn'));
    fireEvent.click(screen.getByTestId('remove-cancel-btn'));
    expect(screen.queryByTestId('remove-confirm')).toBeNull();
    expect(props.onNodeRemoved).not.toHaveBeenCalled();
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it('遮罩与 X 按钮 → onClose；弹窗主体点击不关闭', () => {
    const props = baseProps();
    const { container } = render(<NodeDetailModal {...props} />);
    fireEvent.click(container.querySelector('div.fixed > div.absolute') as Element);
    expect(props.onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(container.querySelector('div.fixed') as Element);
    expect(props.onClose).toHaveBeenCalledTimes(2);
    // 主体（stopPropagation）
    fireEvent.click(container.querySelector('h2') as Element);
    expect(props.onClose).toHaveBeenCalledTimes(2);
    // X 按钮（modal 内 DOM 顺序的第一个 button，位于 header 右侧）
    const xBtn = container.querySelector('button') as HTMLButtonElement;
    fireEvent.click(xBtn);
    expect(props.onClose).toHaveBeenCalledTimes(3);
  });
});

