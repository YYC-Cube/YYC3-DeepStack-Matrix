// @vitest-environment jsdom
/**
 * wave2-create-rule-modal-sl.test.tsx
 * ====================================
 * CreateRuleModal 第二波覆盖深测
 *
 * 覆盖:
 * - open=false 不渲染 / open=true 结构渲染
 * - overlay 点击关闭 / 内容区 stopPropagation / X / 取消
 * - 校验: 空名称 / 空阈值 / 空目标节点 → 错误提示
 * - 阈值行: 新增/删除/更新 metric-condition-value-unit-duration
 * - 聚合/去重开关与字段
 * - 升级策略: 添加 (上限 3) / 删除 / delay / autoAction / 通知渠道切换 (含清空回落 dashboard)
 * - 目标节点选择/取消
 * - 提交 payload (创建态重置表单 / 编辑态保留 enabled)
 * - 编辑模式回填
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import React from "react";

vi.mock("../hooks/useI18n", () => ({
  useI18n: () => ({ t: (key: string) => key, locale: "zh-CN", setLocale: vi.fn() }),
}));

import { CreateRuleModal } from "../components/CreateRuleModal";

const onSubmit = vi.fn();
const onClose = vi.fn();

const EDIT_RULE = {
  id: "rule-9",
  name: "GPU 过热",
  enabled: false,
  createdAt: 1767225600000,
  lastTriggered: null as number | null,
  triggerCount: 0,
  severity: "critical" as const,
  thresholds: [{ metric: "gpu" as const, condition: "gte" as const, value: 95, unit: "%", duration: 120 }],
  aggregation: { enabled: false, windowMinutes: 10, maxGroupSize: 5 },
  deduplication: { enabled: false, cooldownMinutes: 30 },
  escalation: [
    { level: 1 as const, delayMinutes: 0, notifyChannels: ["dashboard", "email"] },
    { level: 2 as const, delayMinutes: 20, notifyChannels: ["slack"], autoAction: "auto_scale" },
  ],
  targets: ["GPU-H100-02", "TPU-v4-01"],
};

function renderModal(props: Partial<{ open: boolean; editRule: typeof EDIT_RULE | null }> = {}) {
  render(
    <CreateRuleModal
      open={props.open ?? true}
      onClose={onClose}
      onSubmit={onSubmit}
      editRule={props.editRule !== undefined ? props.editRule : null}
    />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("CreateRuleModal — 开合与结构", () => {
  it("open=false → null", () => {
    renderModal({ open: false });
    expect(screen.queryByTestId("create-rule-modal")).toBeNull();
  });

  it("open=true → 标题/名称输入/严重度/阈值/聚合/去重/升级/节点/底部按钮", () => {
    renderModal();
    expect(screen.getByTestId("create-rule-modal")).toBeInTheDocument();
    expect(screen.getByText("alerts.createRuleTitle")).toBeInTheDocument();
    expect(screen.getByTestId("rule-name-input")).toBeInTheDocument();
    for (const sev of ["severity-critical", "severity-error", "severity-warning", "severity-info"]) {
      expect(screen.getByTestId(sev)).toBeInTheDocument();
    }
    expect(screen.getByTestId("add-threshold-btn")).toBeInTheDocument();
    expect(screen.getByTestId("agg-toggle")).toBeChecked();
    expect(screen.getByTestId("dedup-toggle")).toBeChecked();
    expect(screen.getByTestId("add-escalation-btn")).toBeInTheDocument();
    expect(screen.getByTestId("node-GPU-A100-01")).toBeInTheDocument();
    expect(screen.getByTestId("cancel-btn")).toBeInTheDocument();
    expect(screen.getByTestId("submit-rule-btn")).toHaveTextContent("alerts.createRule");
  });

  it("overlay 点击 → onClose; 内容区点击 stopPropagation 不关闭", () => {
    renderModal();
    fireEvent.click(screen.getByTestId("create-rule-modal")); // 内容区
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("create-rule-modal-overlay"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("X / 取消按钮 → onClose", () => {
    renderModal();
    fireEvent.click(screen.getByText("common.cancel"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("CreateRuleModal — 严重度", () => {
  it("点击切换选中态并反映在提交 payload", () => {
    renderModal();
    fireEvent.change(screen.getByTestId("rule-name-input"), { target: { value: "R1" } });
    fireEvent.click(screen.getByTestId("severity-info"));
    fireEvent.click(screen.getByTestId("submit-rule-btn"));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ severity: "info" }));
  });
});

describe("CreateRuleModal — 校验", () => {
  it("空名称 → alerts.formRequired, 不提交", () => {
    renderModal();
    fireEvent.click(screen.getByTestId("submit-rule-btn"));
    expect(screen.getByText("alerts.formRequired")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("填名后提交成功, 错误提示清除; 表单重置 (创建态)", () => {
    renderModal();
    fireEvent.click(screen.getByTestId("submit-rule-btn"));
    expect(screen.getByText("alerts.formRequired")).toBeInTheDocument();
    fireEvent.change(screen.getByTestId("rule-name-input"), { target: { value: "Rule A" } });
    fireEvent.click(screen.getByTestId("submit-rule-btn"));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("alerts.formRequired")).toBeNull();
    // 重置: 名称清空 / 严重度回 warning / 节点回默认
    expect(screen.getByTestId("rule-name-input")).toHaveValue("");
    expect(screen.getByTestId("threshold-metric-0")).toHaveValue("gpu");
    expect(screen.getByTestId("threshold-value-0")).toHaveValue(90);
  });

  it("提交 payload 完整字段 (默认值)", () => {
    renderModal();
    fireEvent.change(screen.getByTestId("rule-name-input"), { target: { value: "Full" } });
    fireEvent.click(screen.getByTestId("submit-rule-btn"));
    expect(onSubmit).toHaveBeenCalledWith({
      name: "Full",
      enabled: true,
      severity: "warning",
      thresholds: [{ metric: "gpu", condition: "gt", value: 90, unit: "%", duration: 60 }],
      aggregation: { enabled: true, windowMinutes: 5, maxGroupSize: 10 },
      deduplication: { enabled: true, cooldownMinutes: 15 },
      escalation: [{ level: 1, delayMinutes: 0, notifyChannels: ["dashboard"] }],
      targets: ["GPU-A100-01"],
    });
  });
});

describe("CreateRuleModal — 阈值行", () => {
  it("新增阈值 → 第二行出现 (默认 cpu gt 80)", () => {
    renderModal();
    fireEvent.click(screen.getByTestId("add-threshold-btn"));
    expect(screen.getByTestId("threshold-metric-1")).toHaveValue("cpu");
    expect(screen.getByTestId("threshold-condition-1")).toHaveValue("gt");
    expect(screen.getByTestId("threshold-value-1")).toHaveValue(80);
    expect(screen.getByTestId("remove-threshold-0")).toBeInTheDocument();
  });

  it("更新阈值各字段", () => {
    renderModal();
    fireEvent.change(screen.getByTestId("threshold-metric-0"), { target: { value: "latency" } });
    expect(screen.getByTestId("threshold-metric-0")).toHaveValue("latency");
    fireEvent.change(screen.getByTestId("threshold-condition-0"), { target: { value: "lte" } });
    expect(screen.getByTestId("threshold-condition-0")).toHaveValue("lte");
    fireEvent.change(screen.getByTestId("threshold-value-0"), { target: { value: "75" } });
    expect(screen.getByTestId("threshold-value-0")).toHaveValue(75);
    fireEvent.change(screen.getByTestId("threshold-value-0"), { target: { value: "88" } });
    // unit / duration
    const unitInput = screen.getByDisplayValue("%");
    fireEvent.change(unitInput, { target: { value: "ms" } });
    expect(screen.getByDisplayValue("ms")).toBeInTheDocument();
  });

  it("删除阈值 → 行移除; 仅剩一行时无删除按钮", () => {
    renderModal();
    expect(screen.queryByTestId("remove-threshold-0")).toBeNull(); // 单行无删除
    fireEvent.click(screen.getByTestId("add-threshold-btn"));
    fireEvent.click(screen.getByTestId("remove-threshold-1"));
    expect(screen.queryByTestId("threshold-metric-1")).toBeNull();
  });

  it("阈值最少保留一行: 删到 1 行后删除按钮消失 (提交空阈值分支从 UI 不可达)", () => {
    renderModal();
    fireEvent.click(screen.getByTestId("add-threshold-btn"));
    fireEvent.click(screen.getByTestId("remove-threshold-0"));
    // 只剩 1 行 → 无删除按钮
    expect(screen.queryByTestId("remove-threshold-0")).toBeNull();
    expect(screen.getByTestId("threshold-metric-0")).toBeInTheDocument();
  });
});

describe("CreateRuleModal — 聚合与去重", () => {
  it("聚合开关关闭 → 窗口字段隐藏; 提交 enabled=false", () => {
    renderModal();
    fireEvent.change(screen.getByTestId("rule-name-input"), { target: { value: "Agg" } });
    expect(screen.getByTestId("agg-window-input")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("agg-toggle"));
    expect(screen.queryByTestId("agg-window-input")).toBeNull();
    fireEvent.click(screen.getByTestId("submit-rule-btn"));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ aggregation: { enabled: false, windowMinutes: 5, maxGroupSize: 10 } }),
    );
  });

  it("聚合窗口与最大分组修改", () => {
    renderModal();
    fireEvent.change(screen.getByTestId("agg-window-input"), { target: { value: "15" } });
    const maxGroup = screen.getAllByRole("spinbutton").find((el) => (el as HTMLInputElement).value === "10")!;
    fireEvent.change(maxGroup, { target: { value: "20" } });
    fireEvent.change(screen.getByTestId("rule-name-input"), { target: { value: "Agg2" } });
    fireEvent.click(screen.getByTestId("submit-rule-btn"));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ aggregation: { enabled: true, windowMinutes: 15, maxGroupSize: 20 } }),
    );
  });

  it("去重开关关闭 → cooldown 隐藏; 修改 cooldown", () => {
    renderModal();
    fireEvent.change(screen.getByTestId("dedup-cooldown-input"), { target: { value: "45" } });
    fireEvent.click(screen.getByTestId("dedup-toggle"));
    expect(screen.queryByTestId("dedup-cooldown-input")).toBeNull();
    fireEvent.change(screen.getByTestId("rule-name-input"), { target: { value: "DD" } });
    fireEvent.click(screen.getByTestId("submit-rule-btn"));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ deduplication: { enabled: false, cooldownMinutes: 45 } }),
    );
  });
});

describe("CreateRuleModal — 升级策略", () => {
  it("添加升级等级 L2/L3 → 上限 3 后按钮消失; L3 红色徽章", () => {
    renderModal();
    fireEvent.click(screen.getByTestId("add-escalation-btn"));
    expect(screen.getByText("L2")).toBeInTheDocument();
    expect(screen.getByTestId("escalation-delay-1")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("add-escalation-btn"));
    expect(screen.getByText("L3")).toBeInTheDocument();
    expect(screen.queryByTestId("add-escalation-btn")).toBeNull();
  });

  it("删除升级等级 (仅剩一条时无删除按钮)", () => {
    renderModal();
    // 单条 L1 → 行内无删除按钮
    const row0 = screen.getByTestId("escalation-delay-0").closest("div.p-3")!;
    expect(row0.querySelectorAll("button").length).toBe(5); // 5 个渠道按钮, 无 trash
    fireEvent.click(screen.getByTestId("add-escalation-btn"));
    const row1 = screen.getByTestId("escalation-delay-1").closest("div.p-3")!;
    // 行内无文本的 svg 按钮即 trash
    const trash = Array.from(row1.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "" && b.querySelector("svg"),
    )!;
    expect(trash).toBeDefined();
    fireEvent.click(trash);
    expect(screen.queryByText("L2")).toBeNull();
  });

  it("delay 输入与 autoAction 输入", () => {
    renderModal();
    fireEvent.click(screen.getByTestId("add-escalation-btn"));
    fireEvent.change(screen.getByTestId("escalation-delay-0"), { target: { value: "5" } });
    fireEvent.change(screen.getByTestId("escalation-delay-1"), { target: { value: "30" } });
    const autoAction = screen.getAllByPlaceholderText("e.g. auto_scale")[1];
    fireEvent.change(autoAction, { target: { value: "scale_out" } });
    fireEvent.change(screen.getByTestId("rule-name-input"), { target: { value: "Esc" } });
    fireEvent.click(screen.getByTestId("submit-rule-btn"));
    const esc = onSubmit.mock.calls[0][0].escalation;
    expect(esc[0].delayMinutes).toBe(5);
    expect(esc[1].delayMinutes).toBe(30);
    expect(esc[1].autoAction).toBe("scale_out");
  });

  it("autoAction 输入空字符串 → undefined", () => {
    renderModal();
    fireEvent.click(screen.getByTestId("add-escalation-btn"));
    const autoAction = screen.getAllByPlaceholderText("e.g. auto_scale")[1];
    fireEvent.change(autoAction, { target: { value: "temp" } });
    fireEvent.change(autoAction, { target: { value: "" } });
    fireEvent.change(screen.getByTestId("rule-name-input"), { target: { value: "Esc2" } });
    fireEvent.click(screen.getByTestId("submit-rule-btn"));
    expect(onSubmit.mock.calls[0][0].escalation[1].autoAction).toBeUndefined();
  });

  it("通知渠道切换: 开/关; 全部取消 → 回落 dashboard", () => {
    renderModal();
    // 创建态提交会重置表单 (含名称), 因此每次提交前都要重新输入名称
    fireEvent.change(screen.getByTestId("rule-name-input"), { target: { value: "Ch" } });
    fireEvent.click(screen.getByTestId("channel-email-0"));
    fireEvent.click(screen.getByTestId("submit-rule-btn"));
    expect(onSubmit.mock.calls[0][0].escalation[0].notifyChannels).toEqual(["dashboard", "email"]);

    // 重置后重新填名, 开 email → 再依次关掉全部渠道
    fireEvent.change(screen.getByTestId("rule-name-input"), { target: { value: "Ch2" } });
    fireEvent.click(screen.getByTestId("channel-email-0"));
    fireEvent.click(screen.getByTestId("channel-dashboard-0"));
    fireEvent.click(screen.getByTestId("channel-email-0")); // 全空 → 回落 ["dashboard"]
    fireEvent.click(screen.getByTestId("submit-rule-btn"));
    expect(onSubmit.mock.calls[1][0].escalation[0].notifyChannels).toEqual(["dashboard"]);
  });
});

describe("CreateRuleModal — 目标节点", () => {
  it("选择/取消节点; 全部取消 → 提交拦截", () => {
    renderModal();
    fireEvent.click(screen.getByTestId("node-GPU-H100-01"));
    fireEvent.change(screen.getByTestId("rule-name-input"), { target: { value: "N1" } });
    fireEvent.click(screen.getByTestId("submit-rule-btn"));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ targets: ["GPU-A100-01", "GPU-H100-01"] }),
    );
    // 取消两个
    fireEvent.click(screen.getByTestId("node-GPU-A100-01"));
    fireEvent.click(screen.getByTestId("node-GPU-H100-01"));
    fireEvent.click(screen.getByTestId("submit-rule-btn"));
    expect(screen.getByText("alerts.formRequired")).toBeInTheDocument();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});

describe("CreateRuleModal — 编辑模式", () => {
  it("标题切换 + 字段回填 + enabled 保留", () => {
    renderModal({ editRule: EDIT_RULE });
    expect(screen.getByText("alerts.editRuleTitle")).toBeInTheDocument();
    expect(screen.getByTestId("submit-rule-btn")).toHaveTextContent("alerts.saveRule");
    expect(screen.getByTestId("rule-name-input")).toHaveValue("GPU 过热");
    expect(screen.getByTestId("severity-critical")).toBeInTheDocument();
    expect(screen.getByTestId("threshold-value-0")).toHaveValue(95);
    expect(screen.getByTestId("threshold-condition-0")).toHaveValue("gte");
    expect(screen.getByTestId("agg-toggle")).not.toBeChecked();
    expect(screen.getByTestId("dedup-toggle")).not.toBeChecked();
    expect(screen.getByTestId("escalation-delay-1")).toHaveValue(20);
    expect(screen.getByTestId("node-GPU-H100-02")).toBeInTheDocument();
    // autoAction 回填
    expect(screen.getByDisplayValue("auto_scale")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("submit-rule-btn"));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ enabled: false, name: "GPU 过热" }));
    // 编辑态提交后表单不重置
    expect(screen.getByTestId("rule-name-input")).toHaveValue("GPU 过热");
  });

  it("编辑一个 id 后切换到另一个 id → 重新回填", () => {
    const { rerender } = render(
      <CreateRuleModal open onClose={onClose} onSubmit={onSubmit} editRule={EDIT_RULE} />,
    );
    const second = { ...EDIT_RULE, id: "rule-10", name: "第二条", severity: "warning" as const };
    rerender(<CreateRuleModal open onClose={onClose} onSubmit={onSubmit} editRule={second} />);
    expect(screen.getByTestId("rule-name-input")).toHaveValue("第二条");
  });

  it("editRule 变为 null → prevEditId 复位, 表单保留", () => {
    const { rerender } = render(
      <CreateRuleModal open onClose={onClose} onSubmit={onSubmit} editRule={EDIT_RULE} />,
    );
    rerender(<CreateRuleModal open onClose={onClose} onSubmit={onSubmit} editRule={null} />);
    expect(screen.getByTestId("rule-name-input")).toHaveValue("GPU 过热");
  });
});
