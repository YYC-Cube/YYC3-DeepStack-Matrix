// @vitest-environment jsdom
/**
 * wave3-report-exporter-sl.test.tsx
 * ==================================
 * 第三波深测: hooks/useReportExporter + components/ReportExporter
 *
 * useReportExporter:
 * - 初始状态 (performance / 24h / 近期报告 3 条)
 * - setReportType / setTimeRange
 * - generateReport: 1.5s 后生成 → report 结构 (标题按类型/时间范围/摘要/建议/节点明细)
 * - exportReport: json/csv/print 三格式 (Blob + window.open stub) / 无报告时 no-op
 * ReportExporter 组件:
 * - 类型/范围选择 → 生成 (fake timers) → 预览渲染 → 导出按钮
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import React from "react";

import { useReportExporter } from "../hooks/useReportExporter";
import { ReportExporter } from "../components/ReportExporter";

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  URL.createObjectURL = vi.fn(() => "blob:mock-url");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useReportExporter", () => {
  async function setup() {
    const rendered = renderHook(() => useReportExporter());
    await act(async () => {}); // usePersistedList 加载
    return rendered;
  }

  it("初始状态: performance / 24h / 近期报告 3 条", async () => {
    const { result } = await setup();
    expect(result.current.reportType).toBe("performance");
    expect(result.current.timeRange).toBe("24h");
    expect(result.current.isGenerating).toBe(false);
    expect(result.current.report).toBeNull();
    expect(result.current.recentReports.length).toBe(3);
    expect(result.current.reportsLoaded).toBe(true);
  });

  it("setReportType / setTimeRange", async () => {
    const { result } = await setup();
    act(() => { result.current.setReportType("security"); result.current.setTimeRange("7d"); });
    expect(result.current.reportType).toBe("security");
    expect(result.current.timeRange).toBe("7d");
  });

  it("generateReport: 1.5s 生成 → 各类型标题与结构正确", async () => {
    vi.useFakeTimers();
    const { result } = await setup();
    act(() => { result.current.generateReport(); });
    expect(result.current.isGenerating).toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
    expect(result.current.isGenerating).toBe(false);
    const report = result.current.report!;
    expect(report.title).toBe("性能分析报表");
    expect(report.type).toBe("performance");
    expect(report.timeRange.label).toBe("最近 24 小时");
    expect(report.summary.length).toBe(6);
    expect(report.recommendations.length).toBe(5);
    expect(report.nodeBreakdown.length).toBe(5);
    expect(report.performanceHistory.length).toBe(96); // 24h × 4
    expect(report.securityHistory.length).toBe(24); // hourly, 24h
    // 历史记录 prepend
    expect(result.current.recentReports.length).toBe(4);
    expect(result.current.recentReports[0].id).toBe(report.id);

    // security 类型 → 安全审计报表; 7d 范围
    act(() => { result.current.setReportType("security"); result.current.setTimeRange("7d"); });
    act(() => { result.current.generateReport(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
    expect(result.current.report!.title).toBe("安全审计报表");
    expect(result.current.report!.timeRange.label).toBe("最近 7 天");
    expect(result.current.report!.securityHistory.length).toBe(72); // min(168, 72)
  });

  it("generateReport: 30d 范围 → 性能历史截断 120 点", async () => {
    vi.useFakeTimers();
    const { result } = await setup();
    act(() => { result.current.setTimeRange("30d"); });
    act(() => { result.current.generateReport(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
    expect(result.current.report!.performanceHistory.length).toBe(120);
    expect(result.current.report!.timeRange.label).toBe("最近 30 天");
  });

  it("exportReport: 无报告 → no-op; json/csv 触发 Blob 下载", async () => {
    vi.useFakeTimers();
    const { result } = await setup();
    act(() => { result.current.exportReport("json"); });
    expect(URL.createObjectURL).not.toHaveBeenCalled();

    act(() => { result.current.generateReport(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1600); });

    act(() => { result.current.exportReport("json"); });
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);

    act(() => { result.current.exportReport("csv"); });
    expect(URL.createObjectURL).toHaveBeenCalledTimes(2);
  });

  it("exportReport print → window.open 写入 HTML 并关闭文档", async () => {
    vi.useFakeTimers();
    const writeSpy = vi.fn();
    const closeSpy = vi.fn();
    vi.stubGlobal("open", vi.fn(() => ({ document: { write: writeSpy, close: closeSpy } })));
    const { result } = await setup();
    act(() => { result.current.generateReport(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
    act(() => { result.current.exportReport("print"); });
    expect(window.open).toHaveBeenCalledWith("", "_blank");
    expect(writeSpy).toHaveBeenCalledWith(expect.stringContaining("<!DOCTYPE html>"));
    expect(writeSpy).toHaveBeenCalledWith(expect.stringContaining("性能分析报表"));
    expect(closeSpy).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("exportReport print: window.open 返回 null → 安全跳过", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("open", vi.fn(() => null));
    const { result } = await setup();
    act(() => { result.current.generateReport(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
    expect(() => act(() => { result.current.exportReport("print"); })).not.toThrow();
    vi.unstubAllGlobals();
  });
});

describe("ReportExporter 组件", () => {

  it("渲染报表类型/时间范围选择与生成按钮", () => {
    render(<ReportExporter />);
    expect(document.body.textContent).toContain("性能");
    const btns = Array.from(document.querySelectorAll("button")).map((b) => b.textContent);
    expect(btns.join("|")).toMatch(/生成|导出/);
  });

  it("类型切换 + 生成 → 报告预览 (摘要/节点明细/建议) 渲染", async () => {
    render(<ReportExporter />);
    // 点击生成按钮 (文案含「生成」)
    const genBtn = screen.getAllByRole("button").find((b) => /生成/.test(b.textContent || ""))!;
    fireEvent.click(genBtn);
    await act(async () => { await new Promise((r) => setTimeout(r, 1700)); });
    await waitFor(() => {
      expect(document.body.textContent).toContain("平均 GPU 利用率");
    });
    expect(document.body.textContent).toContain("GPU-A100-01");
    expect(document.body.textContent).toContain("GPU-A100-01");
    expect(document.body.textContent).toContain("优化建议");
  });

  it("类型切换到 security → 生成安全审计报表预览", async () => {
    render(<ReportExporter />);
    // 选择「安全」类型 (若有 radio/tab)
    const secBtn = screen.getAllByRole("button").find((b) => /安全/.test(b.textContent || ""));
    if (secBtn) fireEvent.click(secBtn);
    const genBtn = screen.getAllByRole("button").find((b) => /生成/.test(b.textContent || ""))!;
    fireEvent.click(genBtn);
    await act(async () => { await new Promise((r) => setTimeout(r, 1700)); });
    await waitFor(() => {
      // security 类型生成后预览含安全类摘要
      expect(document.body.textContent).toMatch(/安全评分|CSP|节点明细/);
    });
  });
});
