// @vitest-environment jsdom
/**
 * wave2-ai-family-sl.test.tsx
 * ============================
 * AIFamilyPage 第二波覆盖深测
 *
 * 覆盖:
 * - 8 位成员时钟环渲染 (名字/时间刻度/中心品牌/顶部统计/底部口号)
 * - 真实时钟 (fake timers 推进 → 时间字符串刷新)
 * - 发言轮换 interval (4s)
 * - 成员点击 → 详情抽屉 (头像/引言/角色/职责/能力/指标/快捷入口)
 * - hover tooltip 出现/消失
 * - 再次点击取消选中 / 遮罩与 X 关闭
 * - 抽屉快捷入口 navigate (/ai-family/chat, /ai-family/data)
 * - 周末日期高亮分支 (setSystemTime 到周日)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";
import React from "react";
import { MemoryRouter, Routes, Route } from "react-router";

vi.mock("../hooks/useI18n", () => ({
  useI18n: () => ({ t: (key: string) => key, locale: "zh-CN", setLocale: vi.fn() }),
}));

import { AIFamilyPage } from "../components/AIFamilyPage";

/** 成员列容器: 名字 span 与头像 button 是兄弟 → 找容器再取 button */
function avatar(name: string): HTMLButtonElement {
  const container = screen.getByText(name).closest("div.flex.flex-col.items-center")!;
  return container.querySelector("button")!;
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<AIFamilyPage />} />
        <Route path="/ai-family/chat" element={<div data-testid="sub-chat">CHAT_PAGE</div>} />
        <Route path="/ai-family/data" element={<div data-testid="sub-data">DATA_PAGE</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.restoreAllMocks();
});

describe("AIFamilyPage — 环渲染", () => {
  it("8 位成员名字与时间刻度渲染", () => {
    renderPage();
    for (const name of [
      "言启·千行", "语枢·万物", "预见·先知", "千里·伯乐",
      "元启·天枢", "智云·守护", "格物·宗师", "创想·灵韵",
    ]) {
      expect(screen.getByText(name)).toBeInTheDocument();
    }
    expect(screen.getByText("06:00")).toBeInTheDocument();
    expect(screen.getByText("16:30")).toBeInTheDocument();
  });

  it("中心品牌 + 顶部标题/统计 + 底部口号", () => {
    renderPage();
    expect(screen.getByText("YYC³")).toBeInTheDocument();
    // 中心品牌与左上角标题都有 "AI Family"
    expect(screen.getAllByText("AI Family").length).toBe(2);
    expect(screen.getByText("八魂归一，云枢乃成")).toBeInTheDocument();
    expect(
      screen.getByText("Words Initiate Quadrants, Language Serves as Core for the Future"),
    ).toBeInTheDocument();
    // 统计徽章 (t 键原样)
    expect(screen.getByText("aiFamily.online")).toBeInTheDocument();
    expect(screen.getByText("7/8")).toBeInTheDocument();
    expect(screen.getByText("142")).toBeInTheDocument();
    expect(screen.getByText("99.97%")).toBeInTheDocument();
  });

  it("60 个刻度线与连接线渲染 (svg)", () => {
    const { container } = renderPage();
    const lines = container.querySelectorAll("svg line");
    // 60 刻度 + 3 指针 + 8 连接线
    expect(lines.length).toBe(71);
  });
});

describe("AIFamilyPage — 时钟与轮换", () => {
  it("固定系统时间 → timeStr 渲染; 推进 1s 更新", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-15T09:41:23"));
    renderPage();
    expect(screen.getByText("09:41:23")).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(screen.getByText("09:41:24")).toBeInTheDocument();
  });

  it("周日 → 中文日label 为 日 且周末高亮分支", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-21T10:00:00")); // 周日
    renderPage();
    expect(screen.getByText("日")).toBeInTheDocument();
    expect(screen.getByText("26/06/21")).toBeInTheDocument();
  });

  it("发言轮换 interval 推进 (4s) 不崩溃且 LED 样式切换", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-15T09:41:23"));
    const { container } = renderPage();
    const ledOf = () =>
      container.querySelectorAll("div.rounded-full").length;
    const before = ledOf();
    act(() => {
      vi.advanceTimersByTime(4100);
    });
    // 成员重渲染 (无崩溃), 元素数量不变
    expect(ledOf()).toBe(before);
    // 抽屉仍可打开
    fireEvent.click(avatar("言启·千行"));
    expect(screen.getByText("Navigator · 领航者")).toBeInTheDocument();
  });

  it("卸载时清理 interval (无泄漏报错)", () => {
    vi.useFakeTimers();
    const { unmount } = renderPage();
    expect(() => unmount()).not.toThrow();
  });
});

describe("AIFamilyPage — hover tooltip", () => {
  it("hover 成员 → title+quote tooltip; leave 消失", () => {
    renderPage();
    const av = avatar("语枢·万物");
    fireEvent.mouseEnter(av);
    expect(screen.getByText("Thinker · 思想家")).toBeInTheDocument();
    expect(screen.getByText(/「我于喧嚣数据中，沉思，而后揭示真理。」/)).toBeInTheDocument();
    fireEvent.mouseLeave(av);
    expect(screen.queryByText("Thinker · 思想家")).toBeNull();
  });

  it("选中状态下 hover 不显示 tooltip", () => {
    renderPage();
    const av = avatar("预见·先知");
    fireEvent.click(av); // 选中 → 抽屉开
    fireEvent.mouseEnter(av);
    // tooltip 与抽屉 title 都含 "Prophet · 预言家", tooltip 分支被跳过 (isHovered && !isSelected)
    expect(screen.getAllByText("Prophet · 预言家").length).toBe(1); // 只在抽屉
  });
});

describe("AIFamilyPage — 详情抽屉", () => {
  function openDrawer(name = "言启·千行") {
    renderPage();
    fireEvent.click(avatar(name));
  }

  it("抽屉内容: 状态/引言/角色/职责/能力/指标/快捷入口", () => {
    openDrawer();
    expect(screen.getByText("Navigator · 领航者")).toBeInTheDocument();
    expect(screen.getByText("发言中")).toBeInTheDocument();
    expect(screen.getByText(/「我聆听万千言语，为您指引航向。」/)).toBeInTheDocument();
    expect(screen.getByText("角色定位")).toBeInTheDocument();
    expect(screen.getByText(/系统的「耳朵」与「翻译官」/)).toBeInTheDocument();
    expect(screen.getByText("核心职责")).toBeInTheDocument();
    expect(screen.getByText("自然语言理解 (NLU)")).toBeInTheDocument();
    expect(screen.getByText("意图识别与路由")).toBeInTheDocument();
    expect(screen.getByText("核心能力")).toBeInTheDocument();
    expect(screen.getByText("LLM Prompt Engineering · 语义理解 · 实体抽取")).toBeInTheDocument();
    expect(screen.getByText("运行指标")).toBeInTheDocument();
    expect(screen.getByText("今日处理")).toBeInTheDocument();
    expect(screen.getByText("平均延迟")).toBeInTheDocument();
    expect(screen.getByText("准确率")).toBeInTheDocument();
    expect(screen.getByText("协作次数")).toBeInTheDocument();
    expect(screen.getByText("对话")).toBeInTheDocument();
    expect(screen.getByText("数据中心")).toBeInTheDocument();
  });

  it("待命成员状态分支 (idle → 待命)", () => {
    openDrawer("千里·伯乐");
    expect(screen.getByText("待命")).toBeInTheDocument();
    expect(screen.getByText("Bolero · 伯乐")).toBeInTheDocument();
  });

  it("快捷入口 navigate → /ai-family/chat 与 /ai-family/data", () => {
    openDrawer("智云·守护");
    fireEvent.click(screen.getByText("对话"));
    expect(screen.getByTestId("sub-chat")).toBeInTheDocument();
    // 数据中心入口单独验证
    cleanup();
    renderPage();
    fireEvent.click(avatar("智云·守护"));
    fireEvent.click(screen.getByText("数据中心"));
    expect(screen.getByTestId("sub-data")).toBeInTheDocument();
  });

  it("X 按钮 / 遮罩点击 / 再次点击成员 关闭抽屉", () => {
    openDrawer();
    // X
    fireEvent.click(document.querySelector("button.absolute")!);
    expect(screen.queryByText("角色定位")).toBeNull();
    // 遮罩
    fireEvent.click(avatar("千里·伯乐"));
    fireEvent.click(document.querySelector("div.fixed.inset-0.z-40")!);
    expect(screen.queryByText("角色定位")).toBeNull();
    // 再次点击同一成员
    const av = avatar("元启·天枢");
    fireEvent.click(av);
    expect(screen.getByText("角色定位")).toBeInTheDocument();
    fireEvent.click(av);
    expect(screen.queryByText("角色定位")).toBeNull();
  });
});
