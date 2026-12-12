// @vitest-environment jsdom
/**
 * wave3-ai-chat-knowledge-sl.test.tsx
 * ====================================
 * 第三波深测: local-knowledge-base / useCopyFeedback / AIChatPanel
 *
 * local-knowledge-base:
 * - searchKnowledge: 空查询 / 分词 / 标题+摘要+关键词打分 / 中文整句模糊 / 截断 5 条 / 排序
 * - formatSearchResultForAI: 带 path / 不带 path
 * useCopyFeedback:
 * - clipboard.writeText 成功 / 拒绝降级 legacyCopy / 无 clipboard 降级
 * - 2s 后 copiedId 自动清除; 卸载清理定时器
 * AIChatPanel:
 * - 初始 mock 历史 (system/user/assistant) + 副本按钮
 * - 快速动作 6 个 prompt → generateEnhancedResponse 全部关键词分支
 * - 有/无已配置模型两条路径 (sendMessage resolve/reject / setTimeout 模拟回复)
 * - 本地知识库命中 → 回复带「本地知识库参考」
 * - Enter 发送 / Shift+Enter 不发送 / 空输入禁用 / 附件菜单开合 / 点击外部关闭
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, cleanup, waitFor } from "@testing-library/react";
import React from "react";

import {
  searchKnowledge,
  formatSearchResultForAI,
} from "../lib/local-knowledge-base";
import { useCopyFeedback } from "../hooks/useCopyFeedback";
import { AIChatPanel } from "../components/ide/AIChatPanel";

/* ── AIChatPanel 依赖 mock ── */
const sdkState = vi.hoisted(() => ({
  sendMessage: vi.fn(),
}));

vi.mock("../hooks/useI18n", () => ({
  useI18n: () => ({ t: (key: string) => key, locale: "zh-CN", setLocale: vi.fn() }),
}));

vi.mock("../hooks/useModelProvider", () => ({
  useModelProvider: () => ({
    configuredModels: mockState.models,
  }),
}));

vi.mock("../hooks/useBigModelSDK", () => ({
  useBigModelSDK: () => ({
    sendMessage: sdkState.sendMessage,
  }),
}));

const mockState = vi.hoisted(() => ({
  models: [] as Array<Record<string, unknown>>,
}));

// 回归 (原 defect): AIChatPanel 的模块级 generateMessageId 计数器曾从 1 起, 与
// MOCK_CHAT_HISTORY 的固定 id (msg-1/msg-2/msg-3) 冲突 → 会话前 3 条发送的消息
// React key 重复 (console "Encountered two children with the same key")。
// 修复后新消息 id 为 `msg-<Date.now()>-<n>`, 不再与历史 id 冲突。
// 此处 mock 历史还原真实 id (msg-1..3), 以便下面的 duplicate-key 回归真实生效。
vi.mock("../components/ide/ide-mock-data", () => ({
  MOCK_CHAT_HISTORY: [
    { id: "msg-1", role: "system", content: "YYC3 AI 编程助手已就绪。支持自然语言编程、代码生成、错误诊断。", timestamp: "10:00:00" },
    { id: "msg-2", role: "user", content: "帮我创建一个新的 React 组件，用于显示 GPU 节点状态卡片", timestamp: "10:05:23" },
    { id: "msg-3", role: "assistant", content: "好的，我为你生成了 `NodeStatusCard` 组件，该组件使用了项目的 GlassCard 和赛博朋克主题样式。", timestamp: "10:05:25" },
  ],
}));

let writeTextSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mockState.models = [];
  // clipboard 可写成功 (setup.ts 已注入 navigator.clipboard 对象, 直接 spy 其方法)
  writeTextSpy = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
  // jsdom 未实现 execCommand → 先补桩再 spy
  if (!document.execCommand) {
    Object.defineProperty(document, "execCommand", { value: vi.fn(), configurable: true, writable: true });
  }
  vi.spyOn(document, "execCommand").mockReturnValue(true);
});

afterEach(() => {
  cleanup();
  // 防御性兜底 (回归已修复: legacyCopy 现以 finally 保证 removeChild,
  // 正常不应再有残留; 保留兜底避免个别用例失败时相互污染)。
  document.body.querySelectorAll(":scope > textarea").forEach((n) => n.remove());
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/* ============================================================ */

describe("local-knowledge-base — searchKnowledge", () => {
  it("空查询 / 纯空白 → []", () => {
    expect(searchKnowledge("")).toEqual([]);
    expect(searchKnowledge("   ")).toEqual([]);
  });

  it("标题命中 40 分 + 关键词命中 15 分", () => {
    const hits = searchKnowledge("架构");
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].article.title).toContain("架构概览");
    expect(hits[0].score).toBeGreaterThanOrEqual(40);
  });

  it("英文关键词 (case-insensitive)", () => {
    const hits = searchKnowledge("supabase");
    expect(hits.some((h) => h.article.id === "kb-004")).toBe(true);
  });

  it("摘要命中 20 分 (仅摘要含 token)", () => {
    // kb-002 摘要含 "createrouter"/"iframe"; 用摘要独有词
    const hits = searchKnowledge("静态导入保证可靠启动");
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].article.id).toBe("kb-002");
  });

  it("多 token 累加打分并按分数排序", () => {
    const hits = searchKnowledge("ide 面板 布局");
    expect(hits[0].article.id).toBe("kb-006");
    const scores = hits.map((h) => h.score);
    expect([...scores].sort((a, b) => b - a)).toEqual(scores);
  });

  it("结果最多 5 条", () => {
    // 宽泛词命中多篇
    const hits = searchKnowledge("配置 存储 路由 认证 国际化");
    expect(hits.length).toBeLessThanOrEqual(5);
  });

  it("无关查询 → []", () => {
    expect(searchKnowledge("xyzzyqwerty")).toEqual([]);
  });
});

describe("local-knowledge-base — formatSearchResultForAI", () => {
  it("带 path 附加路径", () => {
    const hits = searchKnowledge("架构");
    const formatted = formatSearchResultForAI(hits);
    expect(formatted).toContain("1. **");
    expect(formatted).toContain("(docs/DEVELOPER-HANDOFF.ts)");
  });

  it("无 path 结果不附加路径", () => {
    const formatted = formatSearchResultForAI([
      { article: { id: "x", title: "T", summary: "S" }, score: 10 },
    ]);
    expect(formatted).toBe("1. **T** — S");
  });
});

/* ============================================================ */

describe("useCopyFeedback", () => {
  function Harness({ id }: { id: string }) {
    const [copied, copy] = useCopyFeedback<string>();
    return (
      <div>
        <button onClick={() => copy("hello", id)}>copy</button>
        <span data-testid="copied">{copied === null ? "none" : copied}</span>
      </div>
    );
  }

  it("复制成功 → copiedId 置位, 2s 后自动清除", async () => {
    vi.useFakeTimers();
    const { getByTestId } = render(<Harness id="m1" />);
    expect(getByTestId("copied").textContent).toBe("none");
    fireEvent.click(screen.getByText("copy"));
    expect(getByTestId("copied").textContent).toBe("m1");
    expect(writeTextSpy).toHaveBeenCalledWith("hello");

    await act(async () => { await vi.advanceTimersByTimeAsync(2100); });
    expect(getByTestId("copied").textContent).toBe("none");
  });

  it("连续复制重置定时器", async () => {
    vi.useFakeTimers();
    const { getByTestId } = render(<Harness id="m1" />);
    fireEvent.click(screen.getByText("copy"));
    await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
    fireEvent.click(screen.getByText("copy"));
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(getByTestId("copied").textContent).toBe("m1"); // 未过期
    await act(async () => { await vi.advanceTimersByTimeAsync(1100); });
    expect(getByTestId("copied").textContent).toBe("none");
  });

  it("clipboard.writeText 拒绝 → 降级 execCommand legacyCopy", async () => {
    vi.useFakeTimers();
    writeTextSpy.mockRejectedValue(new Error("denied"));
    render(<Harness id="m2" />);
    fireEvent.click(screen.getByText("copy"));
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(document.execCommand).toHaveBeenCalledWith("copy");
  });

  it("无 clipboard.writeText API → 直接 legacyCopy", () => {
    vi.useFakeTimers();
    // setup 注入的 clipboard 是普通对象 → 将 writeText 置为非函数以走 else 分支
    const orig = Object.getOwnPropertyDescriptor(navigator.clipboard, "writeText");
    Object.defineProperty(navigator.clipboard, "writeText", { value: undefined, configurable: true, writable: true });
    try {
      render(<Harness id="m3" />);
      fireEvent.click(screen.getByText("copy"));
      expect(document.execCommand).toHaveBeenCalledWith("copy");
    } finally {
      if (orig) Object.defineProperty(navigator.clipboard, "writeText", orig);
    }
  });

  it("卸载时清理定时器 (不泄漏)", async () => {
    vi.useFakeTimers();
    const { unmount } = render(<Harness id="m4" />);
    fireEvent.click(screen.getByText("copy"));
    unmount();
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    // 无异常即通过 (setTimeout 被清理)
  });

  // 回归 (原 defect): legacyCopy 曾无 finally, execCommand 抛错时 removeChild 不执行,
  // 失败复制的 textarea 残留在 body 顶层。修复后 finally 保证清理。
  it("legacyCopy 内部异常静默忽略 (finally 清理, textarea 不残留 body)", async () => {
    vi.useFakeTimers();
    writeTextSpy.mockRejectedValue(new Error("denied"));
    (document.execCommand as ReturnType<typeof vi.fn>).mockImplementation(() => { throw new Error("boom"); });
    render(<Harness id="m5" />);
    fireEvent.click(screen.getByText("copy"));
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    // 静默: 不抛错
    expect(document.body.querySelectorAll(":scope > textarea")).toHaveLength(0);
  });
});

/* ============================================================ */

describe("AIChatPanel — 渲染", () => {
  it("渲染 mock 历史 3 条 (system/user/assistant)", () => {
    render(<AIChatPanel />);
    expect(screen.getByText(/YYC3 AI 编程助手已就绪/)).toBeInTheDocument();
    expect(screen.getByText(/帮我创建一个新的 React 组件/)).toBeInTheDocument();
    expect(screen.getByText(/NodeStatusCard/)).toBeInTheDocument();
    // assistant 消息带 Copy 按钮
    expect(screen.getByTitle("Copy")).toBeInTheDocument();
  });

  it("6 个快速动作按钮渲染 (i18n mock → labelKey 原样)", () => {
    render(<AIChatPanel />);
    for (const key of ["ide.explain", "ide.fixBug", "ide.optimize", "ide.test", "ide.refactor", "ide.generate"]) {
      expect(screen.getByText(key)).toBeInTheDocument();
    }
  });

  it("附件菜单开合: 打开显示 5 项, 点击项关闭; 点击外部关闭", () => {
    render(<AIChatPanel />);
    const plusBtn = screen.getByTitle("附件");
    fireEvent.click(plusBtn);
    expect(screen.getByText("ide.uploadImage")).toBeInTheDocument();
    // 点击选项关闭
    fireEvent.click(screen.getByText("ide.uploadImage"));
    expect(screen.queryByText("ide.uploadImage")).toBeNull();

    fireEvent.click(plusBtn);
    // 点击 fixed 遮罩关闭
    const backdrop = document.querySelector("div.fixed.inset-0.z-40");
    expect(backdrop).not.toBeNull();
    fireEvent.click(backdrop!);
    expect(document.querySelector("div.fixed.inset-0.z-40")).toBeNull();
  });
});

describe("AIChatPanel — 发送 (无已配置模型: setTimeout 模拟路径)", () => {
  it("输入 + Enter 发送; 模拟延迟后生成回复 (默认分支)", async () => {
    vi.useFakeTimers();
    const { container } = render(<AIChatPanel />);
    const textarea = container.querySelector("textarea")!;
    await act(async () => {
      fireEvent.change(textarea, { target: { value: "帮我写一个 hello world 组件" } });
    });
    await act(async () => {
      fireEvent.keyDown(textarea, { key: "Enter" });
    });
    // 用户消息上屏, 输入清空, typing 指示
    expect(screen.getByText("帮我写一个 hello world 组件")).toBeInTheDocument();
    expect((textarea as HTMLTextAreaElement).value).toBe("");

    // 600-1400ms 随机延迟
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(screen.getByText(/收到！正在分析你的需求/)).toBeInTheDocument();
  });

  // 回归 (原 defect): generateMessageId 曾从 msg-1 起计数, 与 mock 历史 msg-1..3
  // 的 React key 冲突 → "Encountered two children with the same key" 告警。
  // 修复后新消息 id 为 msg-<Date.now()>-<n>, 连发 3 条也不冲突。
  it("连续发送 3 条 → 新消息 id 不与历史 msg-1..3 冲突 (无 duplicate-key 告警)", async () => {
    vi.useFakeTimers();
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      render(<AIChatPanel />);
      const textarea = document.querySelector("textarea")!;
      for (let i = 0; i < 3; i++) {
        await act(async () => {
          fireEvent.change(textarea, { target: { value: `冲突探测 ${i}` } });
        });
        await act(async () => {
          fireEvent.keyDown(textarea, { key: "Enter" });
        });
      }
      await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
      const dupKeyWarnings = consoleSpy.mock.calls.filter((args) =>
        args.some(
          (a) => typeof a === "string" && a.includes("Encountered two children with the same key"),
        ),
      );
      expect(dupKeyWarnings).toHaveLength(0);
      expect(screen.getByText("冲突探测 0")).toBeInTheDocument();
      expect(screen.getByText("冲突探测 2")).toBeInTheDocument();
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it("Shift+Enter 不发送; Enter 发送; 空输入 Enter 不发送", async () => {
    vi.useFakeTimers();
    render(<AIChatPanel />);
    const textarea = document.querySelector("textarea") as HTMLTextAreaElement;
    await act(async () => {
      fireEvent.change(textarea, { target: { value: "abc" } });
    });
    await act(async () => {
      fireEvent.keyDown(textarea, { key: "Enter", shiftKey: true });
    });
    expect((textarea as HTMLTextAreaElement).value).toBe("abc"); // 仍在输入框
    await act(async () => {
      fireEvent.keyDown(textarea, { key: "Enter" });
    });
    expect(screen.getByText("abc")).toBeInTheDocument(); // 已发送上屏
    expect(textarea.value).toBe("");
    // 空输入 Enter 不再发送 (handleSend 早退)
    const count = document.querySelectorAll("p").length;
    await act(async () => {
      fireEvent.keyDown(textarea, { key: "Enter" });
    });
    expect(document.querySelectorAll("p").length).toBe(count);
  });

  it("五类关键词 prompt 分别命中对应回复 (快速动作)", async () => {
    vi.useFakeTimers();
    render(<AIChatPanel />);
    const clickAction = async (prompt: string) => {
      fireEvent.click(screen.getByTitle(prompt));
      await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    };
    await clickAction("请解释这段代码的功能和逻辑");
    expect(screen.getByText(/React 函数组件/)).toBeInTheDocument();
    await clickAction("请找出并修复这段代码中的 bug");
    expect(screen.getByText(/2 个潜在问题/)).toBeInTheDocument();
    await clickAction("请优化这段代码的性能");
    expect(screen.getByText(/性能优化建议/)).toBeInTheDocument();
    await clickAction("请为这段代码生成单元测试");
    expect(screen.getByText(/Vitest 单元测试/)).toBeInTheDocument();
    await clickAction("请重构这段代码，改善可读性");
    expect(screen.getByText(/重构建议/)).toBeInTheDocument();
    // 每条快速动作都产生 user 消息
    expect(screen.getAllByText("请解释这段代码的功能和逻辑").length).toBeGreaterThan(0);
  });

  it("prompt 命中本地知识库 → 回复带「本地知识库参考」", async () => {
    vi.useFakeTimers();
    render(<AIChatPanel />);
    const textarea = document.querySelector("textarea")!;
    fireEvent.change(textarea, { target: { value: "介绍一下项目的路由配置" } });
    fireEvent.keyDown(textarea, { key: "Enter" });
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(screen.getByText(/本地知识库参考/)).toBeInTheDocument();
    expect(screen.getByText(/路由配置与 Figma 沙箱注意事项/)).toBeInTheDocument();
  });

  it("无匹配知识库的默认回复提示 kb search 指令", async () => {
    vi.useFakeTimers();
    render(<AIChatPanel />);
    const textarea = document.querySelector("textarea")!;
    fireEvent.change(textarea, { target: { value: "xyzzyzz 无关内容" } });
    fireEvent.keyDown(textarea, { key: "Enter" });
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(screen.getByText(/kb search/)).toBeInTheDocument();
  });

  it("发送按钮禁用逻辑: 空输入/typing 中禁用", async () => {
    vi.useFakeTimers();
    render(<AIChatPanel />);
    const sendBtn = screen.getByTitle("发送") as HTMLButtonElement;
    expect(sendBtn.disabled).toBe(true); // 空输入
    const textarea = document.querySelector("textarea")!;
    await act(async () => {
      fireEvent.change(textarea, { target: { value: "hello" } });
    });
    expect(sendBtn.disabled).toBe(false);
    await act(async () => {
      fireEvent.click(sendBtn);
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    expect(sendBtn.disabled).toBe(true); // typing 中
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(sendBtn.disabled).toBe(true); // 输入已被清空
  });
});

describe("AIChatPanel — 发送 (有已配置模型: SDK 路径)", () => {
  it("sendMessage 成功 → 使用 SDK 回复内容", async () => {
    mockState.models = [{ id: "m1", model: "GLM-4", providerId: "zhipu" }];
    sdkState.sendMessage.mockResolvedValue({ content: "**SDK 回复内容**" });
    render(<AIChatPanel />);
    const textarea = document.querySelector("textarea")!;
    await act(async () => {
      fireEvent.change(textarea, { target: { value: "你好" } });
      fireEvent.keyDown(textarea, { key: "Enter" });
    });
    await waitFor(() => {
      expect(screen.getByText("**SDK 回复内容**")).toBeInTheDocument();
    });
    expect(sdkState.sendMessage).toHaveBeenCalledWith(mockState.models[0], "你好");
    expect(screen.queryByText(/animate-pulse/)).toBeNull();
  });

  it("sendMessage 抛错 → 降级 generateEnhancedResponse", async () => {
    mockState.models = [{ id: "m1", model: "GLM-4", providerId: "zhipu" }];
    sdkState.sendMessage.mockRejectedValue(new Error("sdk down"));
    render(<AIChatPanel />);
    const textarea = document.querySelector("textarea")!;
    await act(async () => {
      fireEvent.change(textarea, { target: { value: "请优化这段代码的性能" } });
      fireEvent.keyDown(textarea, { key: "Enter" });
    });
    await waitFor(() => {
      expect(screen.getByText(/性能优化建议/)).toBeInTheDocument();
    });
  });

  it("assistant 消息 Copy 按钮 → 复制反馈 (writeText 调用)", async () => {
    mockState.models = [{ id: "m1", model: "GLM-4", providerId: "zhipu" }];
    sdkState.sendMessage.mockResolvedValue({ content: "复制我" });
    render(<AIChatPanel />);
    const textarea = document.querySelector("textarea")!;
    await act(async () => {
      fireEvent.change(textarea, { target: { value: "hi" } });
      fireEvent.keyDown(textarea, { key: "Enter" });
    });
    await waitFor(() => {
      expect(screen.getByText("复制我")).toBeInTheDocument();
    });
    const copyBtn = screen.getAllByTitle("Copy").pop()!;
    await act(async () => {
      fireEvent.click(copyBtn);
    });
    expect(writeTextSpy).toHaveBeenCalledWith("复制我");
  });
});
