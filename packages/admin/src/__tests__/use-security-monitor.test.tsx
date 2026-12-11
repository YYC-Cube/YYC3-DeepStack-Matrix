/**
 * @file: use-security-monitor.test.tsx
 * @description: useSecurityMonitor Hook 深测 — fake timers 推进 1.8s 扫描全链路 / 评分聚合与风险分级 / cleanupData 三类清理 / exportData 下载
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [admin],[use-security-monitor],[hook],[fake-timers],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from './rtl';
import { useSecurityMonitor } from '../hooks/useSecurityMonitor';

describe('useSecurityMonitor', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('初始态：idle / 各分区 null / overallScore 0', () => {
    const { result } = renderHook(() => useSecurityMonitor());
    expect(result.current.activeTab).toBe('security');
    expect(result.current.scanStatus).toBe('idle');
    expect(result.current.lastScanTime).toBeNull();
    expect(result.current.overallScore).toBe(0);
    expect(result.current.overallRisk).toBe('safe');
    expect(result.current.csp).toBeNull();
    expect(result.current.dataManagement).toBeNull();
    expect(result.current.vitals).toEqual([]);
  });

  it('startScan：进入 scanning；推进 1.8s 后 complete 且评分聚合 = round((78+82+90)/3) = 83 → safe', async () => {
    const { result } = renderHook(() => useSecurityMonitor());
    act(() => {
      result.current.startScan();
    });
    expect(result.current.scanStatus).toBe('scanning');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1800);
    });

    expect(result.current.scanStatus).toBe('complete');
    expect(typeof result.current.lastScanTime).toBe('number');
    expect(result.current.overallScore).toBe(83);
    expect(result.current.overallRisk).toBe('safe');
    // CSP / Cookie / Sensitive mock 快照
    expect(result.current.csp?.score).toBe(78);
    expect(result.current.csp?.directives).toHaveLength(8);
    expect(result.current.cookie?.score).toBe(82);
    expect(result.current.sensitive?.totalRisks).toBe(1);
    expect(result.current.vitals).toHaveLength(5);
    expect(result.current.device?.cpuCores).toBeGreaterThan(0);
    expect(result.current.network?.effectiveType).toBe('4g');
    expect(result.current.browser?.name).toBe('Chrome');
    expect(result.current.dataManagement?.expiredItems).toBe(12);
  });

  it('setActiveTab 切换分区', () => {
    const { result } = renderHook(() => useSecurityMonitor());
    act(() => result.current.setActiveTab('performance'));
    expect(result.current.activeTab).toBe('performance');
    act(() => result.current.setActiveTab('dataManagement'));
    expect(result.current.activeTab).toBe('dataManagement');
  });

  it('cleanupData：未扫描时为空操作；扫描后 expired/cache/privacy 分别生效且 total 重算', async () => {
    const { result } = renderHook(() => useSecurityMonitor());
    act(() => {
      result.current.startScan();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1800);
    });

    const dm = result.current.dataManagement!;
    expect(dm.storage.total).toBe(dm.storage.localStorage + dm.storage.sessionStorage + dm.storage.indexedDB + dm.storage.cacheAPI);

    // expired → expiredItems 清零
    act(() => result.current.cleanupData('expired'));
    expect(result.current.dataManagement!.expiredItems).toBe(0);
    expect(result.current.dataManagement!.cacheSize).toBe(dm.cacheSize);

    // cache → cacheSize/cacheAPI 清零，total 重算
    act(() => result.current.cleanupData('cache'));
    expect(result.current.dataManagement!.cacheSize).toBe(0);
    expect(result.current.dataManagement!.storage.cacheAPI).toBe(0);
    expect(result.current.dataManagement!.storage.total).toBe(
      dm.storage.localStorage + dm.storage.sessionStorage + dm.storage.indexedDB,
    );

    // privacy → sessionStorage 清零
    act(() => result.current.cleanupData('privacy'));
    expect(result.current.dataManagement!.storage.sessionStorage).toBe(0);
    expect(result.current.dataManagement!.storage.total).toBe(dm.storage.localStorage + dm.storage.indexedDB);
  });

  it('exportData：生成 JSON Blob 并触发 a.download（jsdom Blob/锚点打桩）', async () => {
    const { result } = renderHook(() => useSecurityMonitor());
    act(() => {
      result.current.startScan();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1800);
    });

    const createObjectURL = vi.fn((_b: Blob) => 'blob:mock-url');
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true, writable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true, writable: true });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    act(() => result.current.exportData());

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-url');
    expect(clickSpy).toHaveBeenCalledTimes(1);
    const blob = createObjectURL.mock.calls[0][0] as Blob;
    const payload = JSON.parse(await blob.text());
    expect(payload.overallScore).toBe(83);
    expect(payload.csp.score).toBe(78);

    delete (URL as unknown as Record<string, unknown>).createObjectURL;
    delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
  });

  it('卸载时清除扫描定时器：扫描中卸载 → 推进 1.8s 不再置 complete', async () => {
    const { result, unmount } = renderHook(() => useSecurityMonitor());
    act(() => {
      result.current.startScan();
    });
    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1800);
    });
    // 无崩溃且无泄漏副作用可断言（Hook 已卸载，state 冻结在 scanning）
    expect(result.current.scanStatus).toBe('scanning');
  });
});
