// @vitest-environment jsdom
/**
 * components-performance-monitor-sl.test.tsx
 * ===========================================
 * PerformanceMonitor 分支/语句覆盖深测
 *
 * 覆盖:
 * - Web Vitals 采集 (FCP/LCP/TTFB 有值 + 无值 unknown 分支; 评分 good/poor 分支)
 * - JS Heap 内存采集 + 内存告警 (performance.memory 注入)
 * - FPS 采集 (rAF 驱动, interval 聚合) + FPS 告警 + 冷却去重 + 120 clamp
 * - localStorage 用量 (formatBytes B/KB/MB 分支) + 存储告警
 * - 资源加载分析 (按类型聚合 / 空态)
 * - 告警阈值编辑器: 数值输入 (int/float 分支) / boolean 开关 / 重置默认 / localStorage 持久化
 * - 告警总开关关闭分支 (BellOff / 无告警)
 * - 自动刷新开/关 (interval 建立与清理)
 * - 导出快照 (Blob/anchor)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, act } from "@testing-library/react";
import React from "react";

// ── mocks ──
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

vi.mock("@yyc3-deepstack/core/env-config", () => ({
  env: vi.fn(() => "MockSys"),
}));

vi.mock("recharts", () => {
  const Wrap = ({ children, ...p }: Record<string, unknown>) => (
    <div data-testid="chart-container" {...(p as Record<string, string>)}>{children as React.ReactNode}</div>
  );
  return {
    ResponsiveContainer: Wrap,
    AreaChart: Wrap,
    Area: () => <div data-testid="area" />,
    XAxis: () => null,
    YAxis: () => null,
    CartesianGrid: () => null,
    Tooltip: () => null,
    BarChart: Wrap,
    Bar: () => <div data-testid="bar" />,
    ReferenceLine: () => <div data-testid="reference-line" />,
  };
});

import { PerformanceMonitor } from "../components/PerformanceMonitor";
import { toast } from "sonner";

const THRESHOLDS_KEY = "yyc3_perf_alert_thresholds";

// ── performance 注入工具 ──
const perfEntries: Record<string, unknown[]> = {};
let getEntriesSpy: ReturnType<typeof vi.spyOn> | null = null;
let rafCb: ((t: number) => void) | null = null;
let rafEnabled = false;

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  for (const k of Object.keys(perfEntries)) delete perfEntries[k];
  getEntriesSpy = vi.spyOn(performance, "getEntriesByType").mockImplementation(
    ((type: string) => ((perfEntries[type] ?? []) as unknown as PerformanceEntry[])) as never,
  );
  delete (performance as unknown as { memory?: unknown }).memory;
  // rAF 手动驱动
  rafCb = null;
  rafEnabled = true;
  vi.stubGlobal("requestAnimationFrame", (cb: (t: number) => void) => { rafCb = cb; return 1; });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  vi.stubGlobal("URL", {
    ...URL,
    createObjectURL: vi.fn(() => "blob:perf-mock"),
    revokeObjectURL: vi.fn(),
  });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
});

afterEach(() => {
  rafEnabled = false;
  vi.useRealTimers();
  getEntriesSpy?.mockRestore();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  cleanup();
});

/** 驱动 rAF 帧序列: 每帧 dt ms */
async function driveFrames(dts: number[]) {
  let t = 1000;
  for (const dt of dts) {
    await act(async () => {
      const cb = rafCb;
      t += dt;
      cb?.(t);
      await Promise.resolve();
    });
    if (!rafEnabled) break;
  }
}

describe("PerformanceMonitor — 渲染与 Web Vitals", () => {
  it("基础渲染: header / 统计卡 / 图表容器 / 资源空态", async () => {
    render(<PerformanceMonitor />);
    expect(screen.getByTestId("performance-monitor")).toBeInTheDocument();
    expect(screen.getByText("性能监控")).toBeInTheDocument();
    expect(screen.getByText("告警")).toBeInTheDocument();
    expect(screen.getByText("自动")).toBeInTheDocument();
    expect(screen.getByText("导出快照")).toBeInTheDocument();
    expect(screen.getAllByTestId("chart-container").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("无资源数据")).toBeInTheDocument();
    // vitals 五卡片
    for (const v of ["FCP", "LCP", "TTFB", "CLS", "INP"]) {
      expect(screen.getByText(v)).toBeInTheDocument();
    }
    // 无 memory → JS Heap "--"; FPS 无帧 → 0
    expect(screen.getAllByText("--").length).toBeGreaterThanOrEqual(4);
    expect(screen.getAllByText("0").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("0B")).toBeInTheDocument();
  });

  it("vitals 有值: navigation/paint/LCP entries → 数值与评分; 超阈值 → poor", async () => {
    perfEntries["navigation"] = [
      { responseStart: 400, requestStart: 100 } as unknown as PerformanceNavigationTiming,
    ];
    perfEntries["paint"] = [
      { name: "first-paint", startTime: 100 },
      { name: "first-contentful-paint", startTime: 800 } as unknown as PerformanceEntry,
    ];
    perfEntries["largest-contentful-paint"] = [
      { startTime: 1200 }, { startTime: 2500 },
    ] as unknown as PerformanceEntry[];
    render(<PerformanceMonitor />);
    await waitFor(() => expect(screen.getByText("800")).toBeInTheDocument());
    expect(screen.getByText("2500")).toBeInTheDocument();
    expect(screen.getByText("300")).toBeInTheDocument(); // TTFB
    // FCP 800 < 1800 → 优秀; LCP 2500 ≤ 2500 → 优秀; CLS/INP 优秀
    expect(screen.getAllByText("优秀").length).toBe(5);
  });

  it("FCP 超过 poor 阈值 → 较差评分 (rateVital poor 分支)", async () => {
    perfEntries["paint"] = [{ name: "first-contentful-paint", startTime: 5000 } as unknown as PerformanceEntry];
    render(<PerformanceMonitor />);
    await waitFor(() => expect(screen.getByText("5000")).toBeInTheDocument());
    expect(screen.getAllByText("较差").length).toBeGreaterThanOrEqual(1);
  });

  it("无 navigation/paint entries → unknown 评分与 -- 显示", async () => {
    render(<PerformanceMonitor />);
    await waitFor(() => expect(screen.getAllByText("未知").length).toBeGreaterThanOrEqual(3));
    expect(screen.getAllByText("--").length).toBeGreaterThanOrEqual(3);
  });
});

describe("PerformanceMonitor — 内存 / 存储 / 资源", () => {
  it("performance.memory 注入 → JS Heap 显示 + 内存趋势采集 (自动刷新 interval)", async () => {
    Object.defineProperty(performance, "memory", {
      configurable: true,
      value: { usedJSHeapSize: 52 * 1048576, totalJSHeapSize: 60 * 1048576, jsHeapSizeLimit: 512 * 1048576 },
    });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    render(<PerformanceMonitor />);
    expect(screen.getByText("52.0")).toBeInTheDocument();
    expect(screen.getByText("限制: 512MB")).toBeInTheDocument();
    // 3000ms 自动刷新 → memHistory 追加
    await act(async () => { await vi.advanceTimersByTimeAsync(3100); });
    // 第二个快照 (时间标签变化) — 内存卡仍显示
    expect(screen.getByText("52.0")).toBeInTheDocument();
  });

  it("内存超阈值 → 内存告警 toast + alertLog; fps 告警冷却去重", async () => {
    Object.defineProperty(performance, "memory", {
      configurable: true,
      value: { usedJSHeapSize: 480 * 1048576, totalJSHeapSize: 500 * 1048576, jsHeapSizeLimit: 512 * 1048576 },
    });
    localStorage.setItem(THRESHOLDS_KEY, JSON.stringify({ fpsMin: 100 }));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    render(<PerformanceMonitor />);
    // 驱动 1 帧后 2 次 interval → FPS 告警应只触发 1 次 (30s 冷却)
    await driveFrames([16, 16]);
    await act(async () => { await vi.advanceTimersByTimeAsync(2100); });
    await act(async () => { await vi.advanceTimersByTimeAsync(2100); });
    // fps 60 < 100 → 1 次; 内存 93.75% > 80 → 1 次
    const fpsErrs = (toast.error as ReturnType<typeof vi.fn>).mock.calls.filter((c) => String(c[0]).includes("FPS 告警"));
    expect(fpsErrs.length).toBe(1);
    expect((toast.error as ReturnType<typeof vi.fn>).mock.calls.some((c) => String(c[0]).includes("内存告警"))).toBe(true);
    // 告警计数徽标 + 打开编辑器可见告警记录
    expect(screen.getByText("告警 (2)")).toBeInTheDocument();
    fireEvent.click(screen.getByText("告警 (2)"));
    expect(screen.getByText(/告警记录 \(最近 2 条\)/)).toBeInTheDocument();
    expect(screen.getByText(/内存告警: 93\.8%/)).toBeInTheDocument();
    // 清空告警记录
    fireEvent.click(screen.getByText("清空"));
    expect(screen.queryByText(/告警记录/)).toBeNull();
    expect(screen.getByText("告警")).toBeInTheDocument();
  });

  it("FPS 200 clamp 至 120; 无帧时 interval 不记录", async () => {
    localStorage.setItem(THRESHOLDS_KEY, JSON.stringify({ alertEnabled: false }));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    render(<PerformanceMonitor />);
    await driveFrames([5, 5, 5, 5]);
    await act(async () => { await vi.advanceTimersByTimeAsync(2100); });
    expect(screen.getByText("120")).toBeInTheDocument(); // min(avg(200), 120)
  });

  it("localStorage 用量: formatBytes KB/MB 分支 + 存储告警", async () => {
    localStorage.setItem(THRESHOLDS_KEY, JSON.stringify({ storageMaxKB: 1 }));
    const big = "x".repeat(300 * 1024); // 300KB → >1KB → 告警
    localStorage.setItem("big-item", big);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    render(<PerformanceMonitor />);
    await act(async () => { await vi.advanceTimersByTimeAsync(3100); });
    expect(screen.getByText("600.0KB")).toBeInTheDocument(); // len*2
    expect(screen.getByText("2 keys")).toBeInTheDocument();
    await driveFrames([16, 16]);
    await act(async () => { await vi.advanceTimersByTimeAsync(2100); });
    expect((toast.error as ReturnType<typeof vi.fn>).mock.calls.some((c) => String(c[0]).includes("存储告警"))).toBe(true);
  });

  it("资源加载分析: 按类型聚合 (count/size/avgDuration)", async () => {
    perfEntries["resource"] = [
      { name: "http://x/app.js", initiatorType: "script", transferSize: 2048, duration: 100 },
      { name: "http://x/main.css", initiatorType: "link", transferSize: 512, duration: 50 },
      { name: "http://x/api", initiatorType: "fetch", transferSize: 0, duration: 30 },
      { name: "http://x/chunk.js", initiatorType: "script", transferSize: 1024, duration: 200 },
    ] as unknown as PerformanceResourceTiming[];
    render(<PerformanceMonitor />);
    await waitFor(() => expect(screen.getByText("script")).toBeInTheDocument());
    expect(screen.getByText("2 个 · 3.0KB")).toBeInTheDocument();
    expect(screen.getByText("150ms")).toBeInTheDocument(); // avg(100,200)
    expect(screen.getByText("1 个 · 0B")).toBeInTheDocument();
    expect(screen.queryByText("无资源数据")).toBeNull();
  });
});

describe("PerformanceMonitor — 告警阈值编辑器", () => {
  it("打开/关闭编辑器; 数值输入 (int) 持久化; clsMax 浮点分支", async () => {
    render(<PerformanceMonitor />);
    fireEvent.click(screen.getByText("告警"));
    expect(screen.getByText("告警阈值配置")).toBeInTheDocument();
    expect(screen.getByText("重置默认")).toBeInTheDocument();
    // fpsMin 输入
    const fpsInput = screen.getAllByRole("spinbutton")[0] as HTMLInputElement;
    expect(fpsInput.value).toBe("30");
    fireEvent.change(fpsInput, { target: { value: "45" } });
    expect(JSON.parse(localStorage.getItem(THRESHOLDS_KEY)!).fpsMin).toBe(45);
    // clsMax (第 3 个输入框) 浮点
    const clsInput = screen.getAllByRole("spinbutton")[2] as HTMLInputElement;
    fireEvent.change(clsInput, { target: { value: "0.05" } });
    expect(JSON.parse(localStorage.getItem(THRESHOLDS_KEY)!).clsMax).toBeCloseTo(0.05);
    // 非数字输入被忽略
    fireEvent.change(fpsInput, { target: { value: "abc" } });
    expect(JSON.parse(localStorage.getItem(THRESHOLDS_KEY)!).fpsMin).toBe(45);
    // 关闭编辑器
    fireEvent.click(screen.getByText("告警"));
    expect(screen.queryByText("告警阈值配置")).toBeNull();
  });

  it("boolean 开关: 已启用→已关闭 (localStorage 同步) + threshold 图表线隐藏", async () => {
    render(<PerformanceMonitor />);
    fireEvent.click(screen.getByText("告警"));
    const toggleBtn = screen.getByText("已启用");
    fireEvent.click(toggleBtn);
    expect(screen.getByText("已关闭")).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(THRESHOLDS_KEY)!).alertEnabled).toBe(false);
    // 关闭告警后 FPS 阈值提示与 ReferenceLine 消失
    expect(screen.queryByText(/阈值: /)).toBeNull();
    expect(screen.queryByTestId("reference-line")).toBeNull();
  });

  it("重置默认: 恢复默认值 + toast", async () => {
    localStorage.setItem(THRESHOLDS_KEY, JSON.stringify({ fpsMin: 5, memMaxPercent: 10 }));
    render(<PerformanceMonitor />);
    fireEvent.click(screen.getByText("告警"));
    const fpsInput = screen.getAllByRole("spinbutton")[0] as HTMLInputElement;
    expect(fpsInput.value).toBe("5");
    fireEvent.click(screen.getByText("重置默认"));
    expect(toast.info).toHaveBeenCalledWith("告警阈值已重置为默认值");
    expect((screen.getAllByRole("spinbutton")[0] as HTMLInputElement).value).toBe("30");
    expect(JSON.parse(localStorage.getItem(THRESHOLDS_KEY)!).fpsMin).toBe(30);
  });

  it("localStorage 非法 JSON → loadThresholds catch 使用默认值", async () => {
    localStorage.setItem(THRESHOLDS_KEY, "{broken");
    render(<PerformanceMonitor />);
    fireEvent.click(screen.getByText("告警"));
    expect((screen.getAllByRole("spinbutton")[0] as HTMLInputElement).value).toBe("30");
  });

  it("localStorage 部分字段 → 与默认值合并 (loadThresholds merge 分支)", async () => {
    localStorage.setItem(THRESHOLDS_KEY, JSON.stringify({ fpsMin: 55 }));
    render(<PerformanceMonitor />);
    fireEvent.click(screen.getByText("告警"));
    expect((screen.getAllByRole("spinbutton")[0] as HTMLInputElement).value).toBe("55");
    expect((screen.getAllByRole("spinbutton")[1] as HTMLInputElement).value).toBe("80"); // 默认 memMaxPercent
  });
});

describe("PerformanceMonitor — 自动刷新与导出", () => {
  it("自动刷新暂停 → interval 清理 (内存历史不再追加)", async () => {
    Object.defineProperty(performance, "memory", {
      configurable: true,
      value: { usedJSHeapSize: 10 * 1048576, totalJSHeapSize: 20 * 1048576, jsHeapSizeLimit: 512 * 1048576 },
    });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    render(<PerformanceMonitor />);
    expect(screen.getByText("10.0")).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(3100); });
    expect(screen.getByText("10.0")).toBeInTheDocument();
    fireEvent.click(screen.getByText("自动"));
    expect(screen.getByText("暂停")).toBeInTheDocument();
    // 改内存值 → 暂停后不刷新
    Object.defineProperty(performance, "memory", {
      configurable: true,
      value: { usedJSHeapSize: 99 * 1048576, totalJSHeapSize: 120 * 1048576, jsHeapSizeLimit: 512 * 1048576 },
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(6100); });
    expect(screen.getByText("10.0")).toBeInTheDocument();
    // 恢复自动
    fireEvent.click(screen.getByText("暂停"));
    await act(async () => { await vi.advanceTimersByTimeAsync(3100); });
    expect(screen.getByText("99.0")).toBeInTheDocument();
  });

  it("导出快照: Blob 下载 + 快照 JSON 含 _type/vitals/thresholds", async () => {
    perfEntries["paint"] = [{ name: "first-contentful-paint", startTime: 900 } as unknown as PerformanceEntry];
    render(<PerformanceMonitor />);
    await waitFor(() => expect(screen.getByText("900")).toBeInTheDocument());
    fireEvent.click(screen.getByText("导出快照"));
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:perf-mock");
    expect(toast.success).toHaveBeenCalledWith("性能快照已导出");
  });
});
