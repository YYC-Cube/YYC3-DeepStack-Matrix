/**
 * @file: use-report-exporter.test.tsx
 * @description: useReportExporter hook 深测 — 报告生成（fake timers）/数据规模随时间范围/JSON·CSV·Print 三导出链路/历史 prepend
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ops],[use-report-exporter],[hook],[fake-timers],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from './rtl';
import { useReportExporter } from '../hooks/useReportExporter';

function probeHook<T>(useHook: () => T): { current: T } {
  const ref: { current: T } = { current: undefined as unknown as T };
  function Probe() {
    ref.current = useHook();
    return null;
  }
  render(<Probe />);
  return ref;
}

function stubDownload() {
  const createObjectURL = vi.fn(() => 'blob:mock-report');
  const revokeObjectURL = vi.fn();
  Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true, writable: true });
  Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true, writable: true });
  const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  return { createObjectURL, revokeObjectURL, clickSpy, restore: () => {
    delete (URL as unknown as Record<string, unknown>).createObjectURL;
    delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
    clickSpy.mockRestore();
  } };
}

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

describe('useReportExporter', () => {
  it('初始状态：performance/24h/空报告/3 条内置历史', async () => {
    const h = probeHook(useReportExporter);
    expect(h.current.reportType).toBe('performance');
    expect(h.current.timeRange).toBe('24h');
    expect(h.current.isGenerating).toBe(false);
    expect(h.current.report).toBeNull();
    expect(h.current.recentReports.map((r) => r.id)).toEqual(['rpt-prev-1', 'rpt-prev-2', 'rpt-prev-3']);
    await act(async () => {});
    expect(h.current.reportsLoaded).toBe(true);
  });

  it('generateReport：1.5s 后产出 24h 报告（96 性能点/24 安全点/6 摘要/5 建议/5 节点），历史 prepend', async () => {
    const h = probeHook(useReportExporter);
    act(() => { h.current.generateReport(); });
    expect(h.current.isGenerating).toBe(true);

    await act(async () => { await vi.advanceTimersByTimeAsync(1500); });

    const report = h.current.report!;
    expect(report.id).toMatch(/^rpt-/);
    expect(report.type).toBe('performance');
    expect(report.title).toBe('性能分析报表');
    expect(report.timeRange.label).toBe('最近 24 小时');
    expect(report.performanceHistory).toHaveLength(96); // 24h × 4, 上限 120
    expect(report.securityHistory).toHaveLength(24);
    expect(report.summary).toHaveLength(6);
    expect(report.recommendations).toHaveLength(5);
    expect(report.nodeBreakdown).toHaveLength(5);
    // 快照数值边界钳制
    expect(report.performanceHistory.every((p) => p.cpuUsage >= 10 && p.cpuUsage <= 95)).toBe(true);
    expect(report.performanceHistory.every((p) => p.gpuUsage >= 15 && p.gpuUsage <= 98)).toBe(true);
    expect(h.current.isGenerating).toBe(false);
    // 历史 prepend：新报告在最前
    expect(h.current.recentReports[0].id).toBe(report.id);
    expect(h.current.recentReports).toHaveLength(4);
  });

  it('类型与时间范围切换：security + 7d → 安全审计报表、120 点（168×4 裁剪到上限）', async () => {
    const h = probeHook(useReportExporter);
    act(() => {
      h.current.setReportType('security');
      h.current.setTimeRange('7d');
    });
    act(() => { h.current.generateReport(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1500); });

    expect(h.current.report!.title).toBe('安全审计报表');
    expect(h.current.report!.timeRange.label).toBe('最近 7 天');
    expect(h.current.report!.performanceHistory).toHaveLength(120); // min(672, 120)
    expect(h.current.report!.securityHistory).toHaveLength(72); // min(168, 72)
    expect(h.current.recentReports[0].type).toBe('security');
    expect(h.current.recentReports[0].range).toBe('7d');
  });

  it('未生成报告时 exportReport no-op', () => {
    const dl = stubDownload();
    const h = probeHook(useReportExporter);
    h.current.exportReport('json');
    expect(dl.createObjectURL).not.toHaveBeenCalled();
    dl.restore();
  });

  it('JSON 导出：Blob URL + 下载文件名 yyc3-performance-report-<date>.json', async () => {
    const dl = stubDownload();
    const h = probeHook(useReportExporter);
    act(() => { h.current.generateReport(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1500); });

    let createdAnchor: HTMLAnchorElement | null = null;
    const origCreate = document.createElement.bind(document);
    const createSpy = vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const el = origCreate(tag);
      if (tag === 'a') { createdAnchor = el as HTMLAnchorElement; }
      return el;
    });

    h.current.exportReport('json');
    expect(dl.createObjectURL).toHaveBeenCalledTimes(1);
    const today = new Date().toISOString().slice(0, 10);
    expect(createdAnchor!.download).toBe(`yyc3-performance-report-${today}.json`);
    expect(dl.clickSpy).toHaveBeenCalled();
    expect(dl.revokeObjectURL).toHaveBeenCalledWith('blob:mock-report');
    createSpy.mockRestore();
    dl.restore();
  });

  it('CSV 导出：UTF-8 BOM（EF BB BF）+ 表头 + 行数与性能点数一致', async () => {
    let capturedBlob: Blob | null = null;
    const createObjectURL = vi.fn((blob: Blob) => { capturedBlob = blob; return 'blob:csv'; });
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true, writable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true, writable: true });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const h = probeHook(useReportExporter);
    act(() => { h.current.generateReport(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
    h.current.exportReport('csv');

    // Blob.text() 会按规范剥掉 BOM → 校验原始字节 EF BB BF
    const bytes = new Uint8Array(await (capturedBlob as unknown as Blob).arrayBuffer());
    expect([bytes[0], bytes[1], bytes[2]]).toEqual([0xef, 0xbb, 0xbf]);
    const text = new TextDecoder().decode(bytes.slice(3));
    const lines = text.trim().split('\n');
    expect(lines[0]).toBe('Timestamp,CPU%,GPU%,Memory%,LatencyP50(ms),LatencyP99(ms),Throughput,ErrorRate%');
    expect(lines).toHaveLength(1 + 96);

    delete (URL as unknown as Record<string, unknown>).createObjectURL;
    delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
    clickSpy.mockRestore();
  });

  it('Print 导出：window.open 为 null 时安全返回；有窗口时写入 blob URL', async () => {
    const h = probeHook(useReportExporter);
    act(() => { h.current.generateReport(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1500); });

    // 分支 1：弹窗被拦截
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null);
    expect(() => h.current.exportReport('print')).not.toThrow();

    // 分支 2：正常窗口
    const fakeWin = { location: { href: '' } } as unknown as Window;
    openSpy.mockReturnValue(fakeWin);
    const createObjectURL = vi.fn(() => 'blob:print');
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true, writable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true, writable: true });

    h.current.exportReport('print');
    expect(fakeWin.location.href).toBe('blob:print');
    openSpy.mockRestore();
    delete (URL as unknown as Record<string, unknown>).createObjectURL;
    delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
  });
});
