/**
 * @file: performance-monitor.test.tsx
 * @description: PerformanceMonitor 组件深测 — performance API 打桩（navigation/paint/LCP/resource/memory）/Web Vitals 评级/UI-prefs 阈值编辑持久化/告警日志/导出快照
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [admin],[performance-monitor],[component],[fake-timers],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from './rtl';
import { PerformanceMonitor } from '../PerformanceMonitor';
import { useUIPrefsSlice } from '@yyc3-deepstack/store/ui-prefs-slice';

// ── recharts 打桩：jsdom 下 ResponsiveContainer 无布局，图表壳子即可（覆盖面积图/柱状图分支） ──
// 部分打桩：保留 recharts 实际导出（@yyc3-deepstack/ui barrel 的 chart.tsx 以命名空间消费全部导出），
// 仅替换四个图表壳组件避免 jsdom 布局依赖
vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>();
  const Shell = ({ children, 'data-testid': tid }: { children?: React.ReactNode; 'data-testid'?: string }) => (
    <div data-testid={tid}>{children}</div>
  );
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children?: React.ReactNode }) => <div data-testid="rc">{children}</div>,
    AreaChart: (props: Record<string, unknown>) => <Shell data-testid="area-chart">{props.children as React.ReactNode}</Shell>,
    BarChart: (props: Record<string, unknown>) => <Shell data-testid="bar-chart">{props.children as React.ReactNode}</Shell>,
  };
});

const { toastMock } = vi.hoisted(() => ({
  toastMock: { info: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('sonner', () => ({ toast: toastMock }));

// ── performance API 打桩（jsdom 无 navigation/paint/LCP/resource/memory）──
function installPerfStubs(opts?: { memoryUsed?: number; memoryLimit?: number }) {
  const nav = [{ responseStart: 120, requestStart: 20, startTime: 0 }];
  const paint = [{ name: 'first-contentful-paint', startTime: 1234 }];
  const lcp = [{ startTime: 2500 }];
  const resources = [
    { name: 'https://cdn.example.com/js/main.js', initiatorType: 'script', transferSize: 120000, duration: 200 },
    { name: 'https://cdn.example.com/css/app.css', initiatorType: 'link', transferSize: 30000, duration: 80 },
  ];
  vi.stubGlobal('performance', {
    ...(window.performance ?? {}),
    now: () => Date.now(),
    getEntriesByType: (type: string) => {
      if (type === 'navigation') { return nav as unknown as PerformanceNavigationTiming[]; }
      if (type === 'paint') { return paint as unknown as PerformanceEntry[]; }
      if (type === 'largest-contentful-paint') { return lcp as unknown as PerformanceEntry[]; }
      if (type === 'resource') { return resources as unknown as PerformanceResourceTiming[]; }
      return [];
    },
    memory: {
      usedJSHeapSize: opts?.memoryUsed ?? 100 * 1048576,
      totalJSHeapSize: 200 * 1048576,
      jsHeapSizeLimit: opts?.memoryLimit ?? 2048 * 1048576,
    },
  } as unknown as Performance);
}

beforeEach(() => {
  localStorage.clear();
  useUIPrefsSlice.setState({ perfAlertThresholds: undefined as unknown as never });
  cleanup();
  vi.clearAllMocks();
  vi.useFakeTimers();
  installPerfStubs();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('PerformanceMonitor', () => {
  it('挂载采集：Web Vitals 五卡（FCP 1234/优秀、CLS 0.020）+ 统计卡 + 资源数', () => {
    render(<PerformanceMonitor />);
    expect(screen.getByTestId('performance-monitor')).toBeTruthy();
    // Vitals 卡：名称 + 数值
    expect(screen.getByText('FCP')).toBeTruthy();
    expect(screen.getByText('1234')).toBeTruthy();
    expect(screen.getByText('2500')).toBeTruthy();
    // CLS toFixed(3)
    expect(screen.getByText('0.020')).toBeTruthy();
    expect(screen.getAllByText('优秀').length).toBe(5);
    // 统计卡：JS Heap 100.0 MB / 资源数 2
    expect(screen.getByText('100.0')).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();
    // 资源加载分析按类型分组（script 1 个 / link 1 个）
    expect(screen.getByText(/script/)).toBeTruthy();
    expect(screen.getByText(/link/)).toBeTruthy();
  });

  it('LCP 抛异常时降级 null（try/catch 分支）→ LCP 卡显示 --', () => {
    vi.stubGlobal('performance', {
      now: () => Date.now(),
      getEntriesByType: (type: string) => {
        if (type === 'navigation') { return [{ responseStart: 120, requestStart: 20 }]; }
        if (type === 'paint') { return [{ name: 'first-contentful-paint', startTime: 1234 }]; }
        if (type === 'largest-contentful-paint') { throw new Error('unsupported'); }
        if (type === 'resource') { return []; }
        return [];
      },
    } as unknown as Performance);
    render(<PerformanceMonitor />);
    // LCP -- 与 JS Heap --（jsdom performance.memory 打桩后仍给值？此桩无 memory → 双 --）
    expect(screen.getAllByText('--').length).toBeGreaterThanOrEqual(1);
  });

  it('自动刷新开关：自动 → 暂停（interval 停止）', async () => {
    render(<PerformanceMonitor />);
    fireEvent.click(screen.getByText('自动'));
    expect(screen.getByText('暂停')).toBeTruthy();
    // 推进 6s 无崩溃（interval 已清）
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000);
    });
    fireEvent.click(screen.getByText('暂停'));
    expect(screen.getByText('自动')).toBeTruthy();
  });

  it('阈值编辑器：打开 → 修改 FPS 阈值与存储阈值 → 写入 ui-prefs-slice；重置恢复默认', () => {
    render(<PerformanceMonitor />);
    // 头部「告警」按钮（按钮 textContent 以 告警 开头，避免命中副标题长文案）
    fireEvent.click(screen.getByText((c, el) => el?.tagName === 'BUTTON' && (el.textContent ?? '').startsWith('告警')));
    expect(screen.getByText('告警阈值配置')).toBeTruthy();
    // 默认 FPS 阈值 30
    const fpsInput = screen.getAllByDisplayValue('30')[0]; // fpsMin 与 alertCooldownSec 默认同为 30
    fireEvent.change(fpsInput, { target: { value: '25' } });
    expect(useUIPrefsSlice.getState().perfAlertThresholds.fpsMin).toBe(25);
    // 告警总开关 → 已关闭
    fireEvent.click(screen.getByText('已启用'));
    expect(useUIPrefsSlice.getState().perfAlertThresholds.alertEnabled).toBe(false);
    // 开关按钮态切换
    expect(screen.getByText('已关闭')).toBeTruthy();
    // 非法数值不写入（NaN 分支）
    const clsInput = screen.getByDisplayValue('0.1');
    fireEvent.change(clsInput, { target: { value: 'abc' } });
    expect(useUIPrefsSlice.getState().perfAlertThresholds.clsMax).toBe(0.1);
    // 重置默认
    fireEvent.click(screen.getByText('重置默认'));
    expect(useUIPrefsSlice.getState().perfAlertThresholds.fpsMin).toBe(30);
    expect(useUIPrefsSlice.getState().perfAlertThresholds.alertEnabled).toBe(true);
    expect(toastMock.info).toHaveBeenCalledWith('告警阈值已重置为默认值');
  });

  it('告警链路：把存储阈值调到 0 → 下一次 2s 采集触发存储告警 + 告警记录渲染 + 冷却去重', async () => {
    localStorage.setItem('warm-key', 'x'.repeat(6000)); // 12KB > 阈值
    render(<PerformanceMonitor />);
    fireEvent.click(screen.getByText((c, el) => el?.tagName === 'BUTTON' && (el.textContent ?? '').startsWith('告警')));
    // storageMaxKB 调到 0（立刻越限）
    fireEvent.change(screen.getByDisplayValue('4096'), { target: { value: '0' } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    expect(toastMock.error).toHaveBeenCalled();
    expect(screen.getByText(/存储告警/)).toBeTruthy();
    expect(screen.getByText(/告警记录/)).toBeTruthy();
    // 冷却（30s）内不再重复
    toastMock.error.mockClear();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });
    expect(toastMock.error).not.toHaveBeenCalled();
    // 清空记录按钮
    fireEvent.click(screen.getByText('清空'));
    expect(screen.queryByText(/告警记录/)).toBeNull();
  });

  it('导出快照：Blob 下载 + toast', async () => {
    const createObjectURL = vi.fn((_b: Blob) => 'blob:mock-perf');
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true, writable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true, writable: true });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    render(<PerformanceMonitor />);
    fireEvent.click(screen.getByText('导出快照'));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const blob = createObjectURL.mock.calls[0][0] as Blob;
    const payload = JSON.parse(await blob.text());
    expect(payload._type).toBe('performance-snapshot');
    expect(payload.vitals).toHaveLength(5);
    expect(payload.system).toBeTruthy();
    expect(toastMock.success).toHaveBeenCalledWith('性能快照已导出');

    delete (URL as unknown as Record<string, unknown>).createObjectURL;
    delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
    // waitFor import 仍被使用（保持 tree-shake 无告警）
    void waitFor;
  });
});
