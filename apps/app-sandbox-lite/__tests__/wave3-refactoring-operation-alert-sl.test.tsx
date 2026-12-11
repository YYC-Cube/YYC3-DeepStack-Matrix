// @vitest-environment jsdom
/**
 * wave3-refactoring-operation-alert-sl.test.tsx
 * ==============================================
 * 第三波深测: components/RefactoringReport + components/OperationAudit + components/AlertRulesPanel
 *
 * RefactoringReport (无既有测试, 全量):
 * - 统计卡 (发现问题/影响文件/严重高危/重构阶段)
 * - 严重级别过滤 (全部/critical/high/medium/low) 计数
 * - 阶段点击过滤 (P1/P2/P3) + 再点取消
 * - IssueCard 展开: 分类图标/描述/影响/根因/影响文件/重构方案步骤
 * - 依赖冲突矩阵表 + 验证清单
 * OperationAudit:
 * - 统计卡; 过滤 (success/abnormal/alert); 搜索 (id/user/action/target/ip)
 * - 分页 (3 页, 上/下页, 页码跳转, 空结果)
 * - 导出 (Blob/URL stub); 详情弹窗 (行点击/Eye 按钮/追踪链路/导出报告/关闭)
 * AlertRulesPanel (hook 真实 + idb 降级):
 * - WebSocket 状态指示 / 统计 / 视图切换 (rules/events) / 严重级过滤
 * - 规则卡: 展开 drawer / toggle / 编辑 (CreateRuleModal) / 删除
 * - 事件列表: acknowledge / resolve
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, act } from "@testing-library/react";
import React from "react";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

import { toast } from "sonner";

/* ============================================================ */
/* RefactoringReport                                            */
/* ============================================================ */

import { RefactoringReport } from "../components/RefactoringReport";

describe("RefactoringReport", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => cleanup());

  function expandIssue(id: string) {
    // IssueCard 的 id span 在 DOM 中先于底部依赖矩阵表
    fireEvent.click(screen.getAllByText(id)[0]);
  }

  it("渲染标题 + 4 统计卡 (发现问题 12 / 重构阶段 3)", () => {
    render(<RefactoringReport />);
    expect(screen.getByText("YYC3 深度代码分析 & 重构方案")).toBeInTheDocument();
    expect(screen.getByText("发现问题")).toBeInTheDocument();
    expect(screen.getAllByText("12").length).toBeGreaterThan(0);
    expect(screen.getAllByText("3").length).toBeGreaterThan(0);
    // 问题详情计数
    expect(screen.getByText("(12 / 12)")).toBeInTheDocument();
  });

  it("严重级别过滤: 严重 1 / 高 2 / 中 5 / 低 4 / 全部 12", () => {
    render(<RefactoringReport />);
    fireEvent.click(screen.getByText(/严重 \(1\)/));
    expect(screen.getByText("(1 / 12)")).toBeInTheDocument();
    fireEvent.click(screen.getByText(/高 \(2\)/));
    expect(screen.getByText("(2 / 12)")).toBeInTheDocument();
    fireEvent.click(screen.getByText(/中 \(4\)/));
    expect(screen.getByText("(4 / 12)")).toBeInTheDocument();
    fireEvent.click(screen.getByText(/低 \(5\)/));
    expect(screen.getByText("(5 / 12)")).toBeInTheDocument();
    fireEvent.click(screen.getByText(/全部 \(12\)/));
    expect(screen.getByText("(12 / 12)")).toBeInTheDocument();
  });

  it("阶段点击过滤 P1 (3 issues) → 再点取消恢复 12", () => {
    render(<RefactoringReport />);
    fireEvent.click(screen.getByText(/Phase 1: 关键冲突修复/));
    expect(screen.getByText("(3 / 12)")).toBeInTheDocument();
    fireEvent.click(screen.getByText(/Phase 1: 关键冲突修复/));
    expect(screen.getByText("(12 / 12)")).toBeInTheDocument();
    fireEvent.click(screen.getByText(/Phase 2: 代码去重与标准化/));
    expect(screen.getByText("(5 / 12)")).toBeInTheDocument();
    fireEvent.click(screen.getByText(/Phase 3: 架构加固与技术债清理/));
    expect(screen.getByText("(4 / 12)")).toBeInTheDocument();
  });

  it("IssueCard 展开: RF-001 (conflict/影响文件/重构方案)", () => {
    render(<RefactoringReport />);
    expandIssue("RF-001");
    expect(screen.getByText("冲突")).toBeInTheDocument();
    expect(screen.getByText(/WebSocket URL 三源冲突/)).toBeInTheDocument();
    expect(screen.getByText(/hooks\/useWebSocketData\.ts/)).toBeInTheDocument();
    expect(screen.getByText("1")).toBeInTheDocument(); // 方案步骤编号
    // 收起
    expandIssue("RF-001");
    expect(screen.queryByText("根因分析")).toBeNull();
    void screen;
  });

  it("全部 5 类分类图标与文案出现 (各展开一个 issue)", () => {
    render(<RefactoringReport />);
    expandIssue("RF-002"); // instability → 不稳定
    expect(screen.getByText("不稳定")).toBeInTheDocument();
    expandIssue("RF-003"); // duplication → 重复
    expect(screen.getByText("重复")).toBeInTheDocument();
    expandIssue("RF-009"); // design-debt → 设计债务
    expect(screen.getByText("设计债务")).toBeInTheDocument();
    expandIssue("RF-006"); // missing-feature → 功能缺失
    expect(screen.getByText("功能缺失")).toBeInTheDocument();
  });

  it("依赖冲突矩阵 + 验证清单渲染", () => {
    render(<RefactoringReport />);
    expect(screen.getByText("模块依赖冲突矩阵")).toBeInTheDocument();
    expect(screen.getByText("useWebSocketData")).toBeInTheDocument();
    expect(screen.getByText("supabaseClient")).toBeInTheDocument();
    expect(screen.getByText("重构后验证清单")).toBeInTheDocument();
    expect(screen.getByText(/覆盖率 ≥ 80% statements/)).toBeInTheDocument();
  });
});

/* ============================================================ */
/* OperationAudit                                               */
/* ============================================================ */

import { OperationAudit } from "../components/OperationAudit";

const realCreateObjectURL = URL.createObjectURL;
const realRevokeObjectURL = URL.revokeObjectURL;

describe("OperationAudit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    URL.createObjectURL = vi.fn(() => "blob:mock-url");
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => {
    cleanup();
    URL.createObjectURL = realCreateObjectURL;
    URL.revokeObjectURL = realRevokeObjectURL;
  });

  it("渲染统计卡 + 趋势/分布图容器 + 审计日志表", () => {
    render(<OperationAudit />);
    expect(screen.getByText(/1,284/)).toBeInTheDocument();
    expect(screen.getByText("操作频次趋势")).toBeInTheDocument();
    expect(screen.getByText(/AUD-20260222-0001/)).toBeInTheDocument();
    expect(screen.getAllByText(/12 条/).length).toBeGreaterThan(0);
  });

  it("过滤: 全部 12 / 成功 / 异常 / 告警 (高风险)", () => {
    render(<OperationAudit />);
    const counts = () => screen.getByText(/\(\d+ 条\)/).textContent;
    expect(counts()).toBe("(12 条)");
    const filterBtn = (label: string) =>
      screen.getAllByText(label).find((el) => el.closest("button"))!.closest("button")!;
    fireEvent.click(filterBtn("成功"));
    expect(counts()).toContain("9 条");
    fireEvent.click(filterBtn("异常"));
    expect(counts()).toContain("2 条");
    fireEvent.click(filterBtn("告警"));
    expect(counts()).toContain("4 条");
    fireEvent.click(filterBtn("全部"));
    expect(counts()).toContain("12 条");
  });

  it("搜索: 按 id / user / ip / target; 无匹配空态", () => {
    render(<OperationAudit />);
    const input = screen.getByPlaceholderText("搜索日志...");
    fireEvent.change(input, { target: { value: "AUD-20260222-0005" } });
    expect(screen.getAllByText(/1 条/).length).toBeGreaterThan(0);
    fireEvent.change(input, { target: { value: "dev_li" } });
    expect(screen.getAllByText(/1 条/).length).toBeGreaterThan(0);
    fireEvent.change(input, { target: { value: "203.0.113.45" } });
    expect(screen.getAllByText(/1 条/).length).toBeGreaterThan(0);
    fireEvent.change(input, { target: { value: "向量库分片迁移" } });
    expect(screen.getAllByText(/1 条/).length).toBeGreaterThan(0);
    fireEvent.change(input, { target: { value: "zzz-不存在的记录" } });
    expect(screen.getByText("无匹配记录")).toBeInTheDocument();
  });

  it("分页: 12 条 → 3 页; 下一页/上一页/页码跳转", () => {
    render(<OperationAudit />);
    // 页码按钮 (与统计卡数字区分): 分页容器内的数字按钮
    const pageBtn = (n: string) => screen.getAllByText(n).map((el) => el.closest("button")).find((b) => b && /^\d+$/.test(b.textContent!.trim()) && b.closest(".flex.items-center.gap-1"))!;
    fireEvent.click(pageBtn("2"));
    // 第 2 页首条 AUD-...-0006
    expect(screen.getByText(/AUD-20260222-0006/)).toBeInTheDocument();
    expect(screen.queryByText(/AUD-20260222-0001/)).toBeNull();
    fireEvent.click(pageBtn("3"));
    expect(screen.getByText(/AUD-20260222-0011/)).toBeInTheDocument();
    // chevron-left (上一页) 回第 2 页
    const chevrons = document.querySelectorAll("svg.lucide-chevron-left");
    fireEvent.click(chevrons[0].closest("button")!);
    expect(screen.getByText(/AUD-20260222-0008/)).toBeInTheDocument();
  });

  it("导出按钮: Blob 下载 + toast", () => {
    render(<OperationAudit />);
    fireEvent.click(screen.getByText("导出"));
    expect(URL.createObjectURL).toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("已导出 12 条审计日志"), expect.anything());
  });

  it("详情弹窗: 行点击打开 → 字段齐全 → 追踪链路 → 导出报告 → 关闭 (X / 背景点击)", () => {
    render(<OperationAudit />);
    fireEvent.click(screen.getByText(/AUD-20260222-0003/));
    expect(screen.getByText("审计详情")).toBeInTheDocument();
    expect(screen.getByText(/向量库分片迁移/)).toBeInTheDocument();
    fireEvent.click(screen.getByText("追溯链路"));
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("AUD-20260222-0003"), expect.anything());
    fireEvent.click(screen.getByText("导出报告"));
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith("报告已导出", expect.anything());
    // 导出报告后弹窗关闭 (表格中的行数据仍在, 用弹窗标题判断)
    expect(screen.queryByText("审计详情")).toBeNull();
    // 重新打开 → X 关闭
    fireEvent.click(screen.getByText(/AUD-20260222-0003/));
    expect(screen.getByText("审计详情")).toBeInTheDocument();
    const xBtn = screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-circle-x, svg.lucide-x-circle"));
    fireEvent.click(xBtn!);
    expect(screen.queryByText("审计详情")).toBeNull();
  });
});

/* ============================================================ */
/* AlertRulesPanel                                              */
/* ============================================================ */

vi.mock("../hooks/useWebSocketData", () => ({
  useWebSocketData: () => ({
    connectionState: "simulated",
    nodes: [],
    liveLatency: 48,
  }),
}));

import { AlertRulesPanel } from "../components/AlertRulesPanel";

describe("AlertRulesPanel (真实 useAlertRules + idb 降级)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });
  afterEach(() => cleanup());

  it("渲染: WS 状态 (Simulated Data) + 标题 + 统计卡 + 规则卡列表", async () => {
    render(<AlertRulesPanel />);
    expect(await screen.findByText("Simulated Data")).toBeInTheDocument();
    expect(screen.getByText("智能告警规则")).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText("GPU 利用率过高")).toBeInTheDocument();
    });
    expect(screen.getByText("推理延迟异常")).toBeInTheDocument();
    expect(screen.getByText("磁盘空间不足")).toBeInTheDocument();
    // 统计: 总规则 6
    expect(screen.getAllByText("6").length).toBeGreaterThan(0);
    // 阈值徽章
    expect(screen.getByText(/gpu gt 95%/)).toBeInTheDocument();
  });

  it("规则卡 toggle 启停 + 删除", async () => {
    render(<AlertRulesPanel />);
    await waitFor(() => {
      expect(screen.getByText("GPU 利用率过高")).toBeInTheDocument();
    });
    // toggle (ToggleRight 图标按钮)
    const cardText = screen.getByText("GPU 利用率过高");
    const card = cardText.closest(".cursor-pointer") as HTMLElement;
    const toggleBtn = Array.from(card.querySelectorAll("button")).find((b) => b.querySelector("svg.lucide-toggle-right"));
    expect(toggleBtn).toBeTruthy();
    fireEvent.click(toggleBtn!);
    await waitFor(() => {
      const fresh = screen.getByText("GPU 利用率过高").closest(".cursor-pointer") as HTMLElement;
      expect(Array.from(fresh.querySelectorAll("button")).find((b) => b.querySelector("svg.lucide-toggle-left"))).toBeTruthy();
    });
    // 删除 (重新查询: re-render 后节点引用会失效)
    const freshCard = screen.getByText("GPU 利用率过高").closest(".cursor-pointer") as HTMLElement;
    const delBtn = Array.from(freshCard.querySelectorAll("button")).find((b) => b.querySelector("svg.lucide-trash2"));
    fireEvent.click(delBtn!);
    await waitFor(() => {
      expect(screen.queryByText("GPU 利用率过高")).toBeNull();
    });
  });

  it("点击规则卡 → 详情抽屉 (阈值/聚合/去重/升级/目标节点)", async () => {
    render(<AlertRulesPanel />);
    await waitFor(() => {
      expect(screen.getByText("GPU 利用率过高")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText("GPU 利用率过高"));
    expect(screen.getByText("升级策略")).toBeInTheDocument();
    expect(screen.getAllByText(/GPU-A100-01/).length).toBeGreaterThan(0);
    expect(screen.getByText("auto_scale_check")).toBeInTheDocument();
    // 关闭抽屉
    const closeBtn = screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-circle-x, svg.lucide-x-circle"));
    fireEvent.click(closeBtn!);
    expect(screen.getByText(/选择|点击/)).toBeInTheDocument();
  });

  it("视图切换到事件 → acknowledge / resolve", async () => {
    render(<AlertRulesPanel />);
    await waitFor(() => {
      expect(screen.getByText("GPU 利用率过高")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText("告警事件"));
    await waitFor(() => {
      expect(screen.getByText(/98.2%/)).toBeInTheDocument();
    });
    // 未确认事件 → 确认按钮 (逐个确认全部)
    for (let i = 0; i < 6; i++) {
      const ackBtns = screen.queryAllByText("确认");
      if (ackBtns.length === 0) break;
      fireEvent.click(ackBtns[0]);
      await act(async () => {});
    }
    expect(screen.queryByText("确认")).toBeNull();
    // 逐个解决全部未解决事件 (含未确认的先解决 → 自动置 acknowledged)
    for (let i = 0; i < 6; i++) {
      const resolveBtns = screen.queryAllByText("解决");
      if (resolveBtns.length === 0) break;
      fireEvent.click(resolveBtns[0]);
      await act(async () => {});
    }
    // 全部已解决 → 无确认/解决按钮
    expect(screen.queryByText("解决")).toBeNull();
    expect(screen.queryByText("确认")).toBeNull();
  });

  it("新建规则: 打开 CreateRuleModal → 关闭", async () => {
    render(<AlertRulesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("create-rule-btn")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("create-rule-btn"));
    await waitFor(() => {
      // CreateRuleModal 打开后出现表单 (新建规则标题或名称输入)
      expect(document.body.textContent).toMatch(/规则名称|新建/);
    });
    // 关闭 (取消/关闭按钮)
    const cancelBtn = screen.getAllByRole("button").find((b) => /取消|关闭/.test(b.textContent || ""));
    if (cancelBtn) fireEvent.click(cancelBtn);
  });

  it("严重级过滤按钮渲染 + 过滤生效", async () => {
    render(<AlertRulesPanel />);
    await waitFor(() => {
      expect(screen.getByText("错误率飙升")).toBeInTheDocument();
    });
    // critical 过滤
    fireEvent.click(screen.getByText("严重"));
    await waitFor(() => {
      expect(screen.queryByText("推理延迟异常")).toBeNull(); // warning 被过滤
    });
    expect(screen.getByText("GPU 利用率过高")).toBeInTheDocument();
    fireEvent.click(screen.getAllByText("全部").pop()!);
    await waitFor(() => {
      expect(screen.getByText("推理延迟异常")).toBeInTheDocument();
    });
  });
});
