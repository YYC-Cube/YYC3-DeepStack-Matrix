/**
 * @file: operation-audit.test.tsx
 * @description: OperationAudit 组件深测 — log→audit 映射（风险/状态分档）/汇总卡/筛选/搜索/分页（>5 页省略号）/详情弹窗/导出与报告下载
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [admin],[operation-audit],[component],[zustand],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from './rtl';
import { OperationAudit } from '../OperationAudit';
import { useLogSlice } from '@yyc3-deepstack/store/log-slice';

const { toastMock } = vi.hoisted(() => ({
  toastMock: { info: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('sonner', () => ({ toast: toastMock }));

const T0 = Date.parse('2026-12-01T08:00:00Z');

const LOG_SEED = [
  { id: 'log-1', timestamp: T0 + 1000, level: 'info' as const, source: 'GPU-A100-01', message: '推理任务完成' },
  { id: 'log-2', timestamp: T0 + 2000, level: 'warn' as const, source: 'GPU-A100-03', message: '温度接近阈值' },
  { id: 'log-3', timestamp: T0 + 3000, level: 'error' as const, source: 'GPU-H100-01', message: '推理超时' },
  { id: 'log-4', timestamp: T0 + 4000, level: 'info' as const, source: 'system', message: '巡查完成' },
  { id: 'log-5', timestamp: T0 + 5000, level: 'debug' as const, source: 'scheduler', message: '心跳 ack' },
  { id: 'log-6', timestamp: T0 + 6000, level: 'info' as const, source: 'GPU-A100-02', message: '批次完成' },
];

/** 造 N 条日志（分页 >5 页用） */
function makeLogs(n: number) {
  return Array.from({ length: n }, (_, i) => ({
    id: `log-b${String(i + 1).padStart(3, '0')}`,
    timestamp: T0 + i * 1000,
    level: 'info' as const,
    source: 'system',
    message: `批量日志 ${i + 1}`,
  }));
}

beforeEach(() => {
  localStorage.clear();
  useLogSlice.setState({ logs: LOG_SEED.map((l) => ({ ...l })) });
  cleanup();
  vi.clearAllMocks();
});

// Blob URL / 锚点下载（jsdom 缺省未实现）
function stubDownload() {
  const createObjectURL = vi.fn(() => 'blob:mock-audit');
  const revokeObjectURL = vi.fn();
  Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true, writable: true });
  Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true, writable: true });
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  return { createObjectURL, revokeObjectURL, click };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete (URL as unknown as Record<string, unknown>).createObjectURL;
  delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
});

describe('OperationAudit — 映射与汇总', () => {
  it('默认渲染：日志→审计映射（状态/风险/角色）+ 汇总卡数值', () => {
    const { container } = render(<OperationAudit />);
    // 汇总卡：异常事件 = warn+error = 2；安全事件（high risk）= error = 1；活跃用户 = 去重 source 数 = 5
    // （「异常事件」同文案也出现在 error 行的操作类型列 → 取第一个命中即汇总卡）
    const cardValue = (label: string) => (screen.getAllByText(label)[0].previousElementSibling as HTMLElement).textContent;
    expect(cardValue('异常事件')).toBe('2');
    expect(cardValue('安全事件')).toBe('1');
    expect(cardValue('活跃用户')).toBe('6');
    // 表行：角色映射（system→系统，其余→服务）
    expect(screen.getByText('系统')).toBeTruthy();
    expect(screen.getAllByText('服务').length).toBeGreaterThanOrEqual(4);
    // 风险徽标：warn→中, error→高, 其余→低
    expect(screen.getAllByText('低').length).toBe(3);
    expect(screen.getByText('中')).toBeTruthy();
    expect(screen.getByText('高')).toBeTruthy();
    // 操作类型映射
    expect(screen.getByText('告警事件')).toBeTruthy();
    // error 行操作类型与汇总卡同文案 → 至少存在 2 处
    expect(screen.getAllByText('异常事件').length).toBeGreaterThanOrEqual(2);
  });

  it('筛选按钮：成功/异常/告警三档过滤', () => {
    render(<OperationAudit />);
    // 计数徽标 JSX 为三段文本节点（"(" / n / " 条)"）→ 用 textContent 匹配器
    const countText = () => {
      const el = screen.getByText((_, e) => /^\(\d+ 条\)$/.test(e?.textContent ?? '') && e?.tagName === 'SPAN');
      return el.textContent!;
    };
    // 默认全部 6 条
    expect(countText()).toBe('(6 条)');
    fireEvent.click(screen.getByText('成功'));
    // info+debug = 4
    expect(countText()).toBe('(4 条)');
    fireEvent.click(screen.getByText('异常'));
    // warn+error = 2
    expect(countText()).toBe('(2 条)');
    fireEvent.click(screen.getByText('告警'));
    // risk high = 1
    expect(countText()).toBe('(1 条)');
    fireEvent.click(screen.getByText('全部'));
    expect(countText()).toBe('(6 条)');
  });

  it('搜索：id/用户/动作/目标/IP 命中；无结果显示无匹配记录', () => {
    render(<OperationAudit />);
    const input = screen.getByPlaceholderText('搜索日志...');
    fireEvent.change(input, { target: { value: 'GPU-A100-01' } });
    expect(screen.getByText('log-1')).toBeTruthy();
    fireEvent.change(input, { target: { value: '超时' } });
    expect(screen.getByText('log-3')).toBeTruthy();
    expect(screen.queryByText('log-1')).toBeNull();
    fireEvent.change(input, { target: { value: 'zzz' } });
    expect(screen.getByText('无匹配记录')).toBeTruthy();
    // 切换筛选时页码重置到 1（effect）
    fireEvent.change(input, { target: { value: '' } });
    expect(screen.queryByText('无匹配记录')).toBeNull();
  });

  it('行点击与详情按钮打开详情弹窗：真实 ISO 时间戳（2026-10-16 修复项）', () => {
    render(<OperationAudit />);
    fireEvent.click(screen.getByText('log-1'));
    expect(screen.getByText('审计详情')).toBeTruthy();
    // timestamp 为真实 ISO（T0+1000 → 2026-12-01T08:00:01.000Z）
    expect(screen.getByText('2026-12-01T08:00:01.000Z')).toBeTruthy();
    // IP 列（首页 5 行）+ 详情弹窗 1 处均为 localhost
    expect(screen.getAllByText('localhost').length).toBe(6);
    fireEvent.click(screen.getByTitle('关闭'));
    expect(screen.queryByText('审计详情')).toBeNull();

    // 详情按钮（不触发行冒泡）
    fireEvent.click(screen.getAllByTitle('查看详情')[0]);
    expect(screen.getByText('审计详情')).toBeTruthy();
    fireEvent.click(screen.getByTitle('关闭'));
  });
});

describe('OperationAudit — 分页', () => {
  beforeEach(() => {
    useLogSlice.setState({ logs: makeLogs(14) });
  });

  it('14 条 → 3 页：翻页/上一下一按钮禁用态/页码高亮', () => {
    render(<OperationAudit />);
    expect(screen.getByText(/共 14 条记录/)).toBeTruthy();
    // 第 1 页显示 log-b001..b005
    expect(screen.getByText('log-b001')).toBeTruthy();
    expect(screen.queryByText('log-b006')).toBeNull();
    // 上一页禁用
    expect(screen.getByTitle('上一页').hasAttribute('disabled')).toBe(true);

    fireEvent.click(screen.getByText('2'));
    expect(screen.getByText('log-b006')).toBeTruthy();
    expect(screen.queryByText('log-b005')).toBeNull();

    fireEvent.click(screen.getByTitle('下一页'));
    expect(screen.getByText('log-b011')).toBeTruthy();
    // 下一页禁用（第 3 页 / 共 3 页）
    expect(screen.getByTitle('下一页').hasAttribute('disabled')).toBe(true);

    fireEvent.click(screen.getByTitle('上一页'));
    expect(screen.getByText('log-b006')).toBeTruthy();
  });

  it('>5 页：省略号页码（string 按钮 disabled）+ 首尾页直达', () => {
    useLogSlice.setState({ logs: makeLogs(48) }); // 10 页
    render(<OperationAudit />);
    // 第 1 页：仅尾部省略号 1 个（currentPage > 3 才渲染头部省略号）
    let dots = screen.getAllByText('...');
    expect(dots.length).toBe(1);
    expect(dots[0].hasAttribute('disabled')).toBe(true);
    // 中间页：首尾省略号齐备
    fireEvent.click(screen.getByTitle('下一页'));
    fireEvent.click(screen.getByTitle('下一页'));
    fireEvent.click(screen.getByTitle('下一页'));
    fireEvent.click(screen.getByTitle('下一页'));
    dots = screen.getAllByText('...');
    expect(dots.length).toBe(2);
    // 末页直达
    fireEvent.click(screen.getByText('10'));
    expect(screen.getByText('log-b048')).toBeTruthy();
  });
});

describe('OperationAudit — 导出', () => {
  it('列表导出：Blob 下载数量 toast', () => {
    const stubs = stubDownload();
    render(<OperationAudit />);
    fireEvent.click(screen.getByText('导出'));
    expect(stubs.createObjectURL).toHaveBeenCalledTimes(1);
    expect(toastMock.success).toHaveBeenCalledWith('已导出 6 条审计日志', expect.anything());
  });

  it('详情报告导出：携带 fullTimestamp 并关闭弹窗', () => {
    const stubs = stubDownload();
    render(<OperationAudit />);
    fireEvent.click(screen.getByText('log-3'));
    fireEvent.click(screen.getByText('导出报告'));
    expect(stubs.createObjectURL).toHaveBeenCalledTimes(1);
    expect(toastMock.success).toHaveBeenCalledWith('报告已导出', expect.anything());
    return waitFor(() => {
      expect(screen.queryByText('审计详情')).toBeNull();
    });
  });

  it('追溯链路按钮：toast 带用户→动作→目标', () => {
    render(<OperationAudit />);
    fireEvent.click(screen.getByText('log-2'));
    fireEvent.click(screen.getByText('追溯链路'));
    expect(toastMock.success).toHaveBeenCalledWith(
      '追踪链路: log-2',
      expect.objectContaining({ description: 'GPU-A100-03 → 告警事件 → 温度接近阈值' }),
    );
  });
});
