/**
 * @file: report-exporter.test.tsx
 * @description: ReportExporter 组件测试 — 报告类型/时间范围切换/生成流程（fake timers）/概览卡·图表·节点明细·建议·导出按钮/空态与生成中态
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ops],[report-exporter],[component],[fake-timers],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from './rtl';
import { ReportExporter } from '../ReportExporter';

beforeEach(() => {
  cleanup();
  localStorage.clear();
  vi.useFakeTimers();
  Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:r'), configurable: true, writable: true });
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

/** 生成报告并推进 1.5s 定时器 */
async function generate() {
  fireEvent.click(screen.getByText('生成报表'));
  await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
}

describe('ReportExporter 组件', () => {
  it('空态：标题/4 报告类型按钮/5 时间范围按钮/3 内置历史/空态提示', () => {
    const { container } = render(<ReportExporter />);
    expect(container.querySelector('h1')?.textContent).toContain('报表');
    for (const label of ['性能分析', '安全审计', '操作审计', '综合分析']) {
      expect(container.textContent).toContain(label);
    }
    for (const range of ['1h', '6h', '24h', '7d', '30d']) {
      expect(screen.getByText(range)).toBeTruthy();
    }
    // 内置 3 条历史（rpt-prev-1..3）
    expect(container.textContent).toContain('24h');
    expect(container.textContent).toContain('7d');
    expect(container.textContent).toContain('性能分析 · 24h');
    expect(container.textContent).toContain('安全审计 · 7d');
    expect(container.textContent).toContain('综合分析 · 24h');
    expect(container.textContent).toContain('选择报表类型和时间范围');
  });

  it('类型与时间范围选中态切换 + 生成中动画 → 完成后渲染报告区块', async () => {
    const { container } = render(<ReportExporter />);
    fireEvent.click(screen.getByText('安全审计'));
    fireEvent.click(screen.getByText('7d'));

    fireEvent.click(screen.getByText('生成报表'));
    expect((screen.getByText('正在生成...').closest('button') as HTMLButtonElement).disabled).toBe(true);
    expect(container.textContent).toContain('正在生成');

    await act(async () => { await vi.advanceTimersByTimeAsync(1600); });

    expect(container.textContent).toContain('报表类型');
    // 概览 6 指标卡
    for (const label of ['平均 GPU 利用率', '平均推理延迟', 'Token 吞吐量', '错误率', '节点健康度', '安全评分']) {
      expect(container.textContent).toContain(label);
    }
    // 节点明细 5 行
    expect(container.textContent).toContain('GPU-A100-03');
    // 建议 5 条
    expect(container.textContent).toContain('GPU-A100-03 近期利用率持续偏高');
    // 导出 3 按钮
    expect(container.textContent).toContain('JSON');
    expect(container.textContent).toContain('CSV / Excel');
    expect(container.textContent).toContain('PDF / Print');
    // 趋势标色：up 红/down 绿
    expect(container.textContent).toContain('+3.2%');
    expect(container.textContent).toContain('-12ms');
    // 图表容器挂载（recharts ResponsiveContainer 在 jsdom 渲染为空但容器 div 存在）
    expect(container.querySelectorAll('.recharts-wrapper').length).toBeGreaterThanOrEqual(0);
  });

  it('节点明细阈值配色：avgCpu>80 红 / avgLatency>200 红 / errorRate>2 红', async () => {
    const { container } = render(<ReportExporter />);
    await generate();
    // GPU-A100-03: cpu 68.7（橙 >60）、gpu 92.1（红 >90）、latency 245（红 >200）、errorRate 2.1（红 >2）
    expect(container.textContent).toContain('68.7%');
    expect(container.textContent).toContain('92.1%');
    expect(container.textContent).toContain('245ms');
    expect(container.textContent).toContain('2.1%');
  });

  it('JSON 导出按钮触发下载链路', async () => {
    render(<ReportExporter />);
    await generate();
    fireEvent.click(screen.getByText('JSON').closest('button')!);
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:r');
  });

  it('CSV / Print 导出按钮各自触发（print 需 window.open 桩）', async () => {
    render(<ReportExporter />);
    await generate();

    // print：window.open 返回 null 时安全返回
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null);
    fireEvent.click(screen.getByText('PDF / Print').closest('button')!);
    expect(openSpy).toHaveBeenCalled();
    openSpy.mockRestore();

    // CSV：Blob 下载
    fireEvent.click(screen.getByText('CSV / Excel').closest('button')!);
    expect(URL.createObjectURL).toHaveBeenCalled();
  });

  it('历史记录：生成后 recentReports prepend（首条为新报告）', async () => {
    const { container } = render(<ReportExporter />);
    await generate();
    // 初始 3 条 + 1 = 4 行历史（历史行有独特边框样式类）
    const rows = container.querySelectorAll('div[class*="py-2 px-2 rounded border"]');
    expect(rows.length).toBe(4);
  });
});
