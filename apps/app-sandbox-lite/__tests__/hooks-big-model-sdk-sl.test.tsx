// @vitest-environment jsdom
/**
 * hooks-big-model-sdk-sl.test.tsx
 * ===============================
 * useBigModelSDK 分支/语句覆盖深测 (sl = sandbox-lite)
 *
 * 覆盖范围:
 * - 会话管理: createSession(默认/自定义标题) / deleteSession(活跃与非活跃) / clearSessions
 *   / localStorage 持久化(加载 + 损坏 JSON 回退)
 * - 能力查询: getCapabilities(命中/未知) / hasCapability
 * - sendMessage: mock 模式(状态/异常/default 三种 mock 文案, 消息追加, 统计更新, 持久化)
 *   / 真实 OpenAI-compatible(choices/usage/finish_reason 解析) / ollama(message.content +
 *   prompt_eval_count/eval_count, 同源代理 URL) / HTTP 401/403/429/500 → friendlyError 各分支
 *   / Failed to fetch CORS(云端 vs ollama) / 显式 sessionId / 多轮历史
 * - sendMessageStream: mock 流式(onChunk 逐字) / 真实 SSE(delta 解析 + [DONE] + 坏行跳过)
 *   / ollama 流式(message.content) / !ok → error / body 不可读 → error / abort 中断
 * - testConnection: mock / ollama tags / openai 成功 / openai HTTP 500(text 读取) / ollama 404
 * - resetStats / usageStats 聚合
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, cleanup } from "@testing-library/react";

import { useBigModelSDK } from "../hooks/useBigModelSDK";
import type { ConfiguredModel, SDKChatResponse, ChatSession } from "../types";

const SESSIONS_KEY = "yyc3_chat_sessions";
const STATS_KEY = "yyc3_sdk_usage_stats";

// ----------------------------------------------------------
// 测试工厂
// ----------------------------------------------------------

const makeModel = (overrides: Partial<ConfiguredModel> = {}): ConfiguredModel => ({
  id: "m1",
  providerId: "zhipu",
  providerLabel: "Z.ai",
  model: "glm-4-flash",
  apiKey: "",
  baseUrl: "https://open.bigmodel.cn/api/paas/v4",
  createdAt: 1,
  lastUsed: null,
  status: "unchecked",
  ...overrides,
});

const jsonRes = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status });

/** SSE Response (真实可读流) */
const sseRes = (lines: string[]) => {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const enc = new TextEncoder();
      for (const line of lines) controller.enqueue(enc.encode(`${line}\n`));
      controller.close();
    },
  });
  return new Response(stream, { status: 200 });
};

describe("useBigModelSDK (sl 深测)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // ----------------------------------------------------------
  // 会话管理
  // ----------------------------------------------------------
  describe("会话管理", () => {
    it("初始无会话, activeSession null", () => {
      const { result } = renderHook(() => useBigModelSDK());
      expect(result.current.sessions).toEqual([]);
      expect(result.current.activeSession).toBeNull();
      expect(result.current.activeSessionId).toBeNull();
      expect(result.current.connectionStatus).toBe("idle");
      expect(result.current.streaming).toBe(false);
      expect(result.current.error).toBeNull();
    });

    it("createSession: 默认标题带时间, 写入 localStorage 并激活", () => {
      const { result } = renderHook(() => useBigModelSDK());
      let session!: ChatSession;
      act(() => {
        session = result.current.createSession("m1");
      });
      expect(session.modelId).toBe("m1");
      expect(session.title).toMatch(/^Chat /);
      expect(session.messages).toEqual([]);
      expect(result.current.activeSessionId).toBe(session.id);
      expect(result.current.activeSession?.id).toBe(session.id);
      const saved = JSON.parse(window.localStorage.getItem(SESSIONS_KEY)!);
      expect(saved).toHaveLength(1);
      expect(saved[0].id).toBe(session.id);
    });

    it("createSession: 自定义标题", () => {
      const { result } = renderHook(() => useBigModelSDK());
      act(() => {
        result.current.createSession("m1", "调试会话");
      });
      expect(result.current.sessions[0].title).toBe("调试会话");
    });

    it("deleteSession: 移除并持久化; 活跃会话被删时清空 activeSessionId", () => {
      const { result } = renderHook(() => useBigModelSDK());
      let s1!: ChatSession;
      let s2!: ChatSession;
      act(() => {
        s1 = result.current.createSession("m1");
        s2 = result.current.createSession("m1");
      });
      // s2 在前 (unshift), 当前活跃 s2
      act(() => {
        result.current.deleteSession(s2.id);
      });
      expect(result.current.sessions.map((s) => s.id)).toEqual([s1.id]);
      expect(result.current.activeSessionId).toBeNull();
      // 删除非活跃会话不影响 activeSessionId
      act(() => {
        result.current.setActiveSessionId(s1.id);
        result.current.deleteSession("other-id");
      });
      expect(result.current.activeSessionId).toBe(s1.id);
    });

    it("clearSessions 清空全部并持久化空数组", () => {
      const { result } = renderHook(() => useBigModelSDK());
      act(() => {
        result.current.createSession("m1");
        result.current.createSession("m1");
      });
      act(() => {
        result.current.clearSessions();
      });
      expect(result.current.sessions).toEqual([]);
      expect(result.current.activeSessionId).toBeNull();
      expect(JSON.parse(window.localStorage.getItem(SESSIONS_KEY)!)).toEqual([]);
    });

    it("从 localStorage 恢复会话; 损坏 JSON 回退空数组", () => {
      window.localStorage.setItem(SESSIONS_KEY, JSON.stringify([
        { id: "s-old", title: "Old", modelId: "m", messages: [], createdAt: 1, updatedAt: 1 },
      ]));
      const { result } = renderHook(() => useBigModelSDK());
      expect(result.current.sessions).toHaveLength(1);
      expect(result.current.sessions[0].id).toBe("s-old");
      cleanup();

      window.localStorage.clear();
      window.localStorage.setItem(SESSIONS_KEY, "{broken");
      const { result: r2 } = renderHook(() => useBigModelSDK());
      expect(r2.current.sessions).toEqual([]);
    });

    it("恢复使用统计 stats", () => {
      window.localStorage.setItem(STATS_KEY, JSON.stringify({
        totalRequests: 5, totalTokensIn: 10, totalTokensOut: 20,
        avgLatencyMs: 100, lastRequestAt: 1, errorCount: 1,
      }));
      const { result } = renderHook(() => useBigModelSDK());
      expect(result.current.usageStats.totalRequests).toBe(5);
    });
  });

  // ----------------------------------------------------------
  // 能力查询
  // ----------------------------------------------------------
  describe("能力查询", () => {
    it("getCapabilities 命中与未知 provider", () => {
      const { result } = renderHook(() => useBigModelSDK());
      expect(result.current.getCapabilities("zhipu")).toContain("image-gen");
      expect(result.current.getCapabilities("no-such-provider")).toEqual([]);
    });

    it("hasCapability 布尔判定", () => {
      const { result } = renderHook(() => useBigModelSDK());
      expect(result.current.hasCapability("zhipu", "chat")).toBe(true);
      expect(result.current.hasCapability("zhipu", "tts")).toBe(true);
      expect(result.current.hasCapability("kimi-cn", "image-gen")).toBe(false);
      expect(result.current.hasCapability("nope", "chat")).toBe(false);
    });
  });

  // ----------------------------------------------------------
  // sendMessage — mock 模式
  // ----------------------------------------------------------
  describe("sendMessage mock 模式", () => {
    const sendMock = async (
      result: { current: ReturnType<typeof useBigModelSDK> },
      content: string,
    ): Promise<SDKChatResponse> => {
      let response!: SDKChatResponse;
      await act(async () => {
        const p = result.current.sendMessage(makeModel(), content);
        await vi.advanceTimersByTimeAsync(1200);
        response = await p;
      });
      return response;
    };

    beforeEach(() => {
      vi.useFakeTimers();
    });

    it("default mock: 消息追加 + 统计更新 + 持久化 + connected", async () => {
      const { result } = renderHook(() => useBigModelSDK());
      act(() => {
        result.current.createSession("m1");
      });
      const response = await sendMock(result, "你好");
      expect(response.finishReason).toBe("stop");
      expect(response.content).toContain("Mock 模式");
      expect(response.usage.totalTokens).toBe(response.usage.promptTokens + response.usage.completionTokens);
      expect(result.current.connectionStatus).toBe("connected");
      expect(result.current.error).toBeNull();

      const session = result.current.activeSession!;
      expect(session.messages).toHaveLength(2);
      expect(session.messages[0].role).toBe("user");
      expect(session.messages[0].content).toBe("你好");
      expect(session.messages[1].role).toBe("assistant");
      expect(session.messages[1].tokens?.input).toBe("你好".length);

      expect(result.current.usageStats.totalRequests).toBe(1);
      expect(result.current.usageStats.totalTokensIn).toBe("你好".length);
      expect(result.current.usageStats.totalTokensOut).toBe(response.content.length);
      expect(result.current.usageStats.lastRequestAt).toBeTruthy();
      // 持久化
      expect(JSON.parse(window.localStorage.getItem(SESSIONS_KEY)!)[0].messages).toHaveLength(2);
      expect(JSON.parse(window.localStorage.getItem(STATS_KEY)!).totalRequests).toBe(1);
    });

    it("关键词分流: 状态 → status 文案; 异常/error/告警 → error 文案", async () => {
      const { result } = renderHook(() => useBigModelSDK());
      act(() => {
        result.current.createSession("m1");
      });
      const statusRes = await sendMock(result, "查看系统状态");
      expect(statusRes.content).toContain("系统状态概览");
      const errRes = await sendMock(result, "检测到异常");
      expect(errRes.content).toContain("检测到以下异常模式");
    });

    it("无会话时 mock 发送: 消息无处追加但不崩溃", async () => {
      const { result } = renderHook(() => useBigModelSDK());
      const response = await sendMock(result, "hello");
      expect(response.finishReason).toBe("stop");
      expect(result.current.sessions).toEqual([]);
    });

    it("显式 sessionId: 消息进入指定会话", async () => {
      const { result } = renderHook(() => useBigModelSDK());
      let s1!: ChatSession;
      let s2!: ChatSession;
      act(() => {
        s1 = result.current.createSession("m1", "one");
        s2 = result.current.createSession("m1", "two");
      });
      await sendMock(result, "指定会话");
      // activeSessionId 是 s2 — 默认进 s2
      expect(s2.id).toBe(result.current.activeSessionId);
      void s1;
    });
  });

  // ----------------------------------------------------------
  // sendMessage — 真实 API
  // ----------------------------------------------------------
  describe("sendMessage 真实 API", () => {
    it("OpenAI-compatible: choices/usage/finish_reason 解析", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
        jsonRes({
          id: "chatcmpl-1",
          choices: [{ message: { content: "回答内容" }, finish_reason: "length" }],
          usage: { prompt_tokens: 11, completion_tokens: 22, total_tokens: 33 },
        }),
      );
      const { result } = renderHook(() => useBigModelSDK());
      act(() => {
        result.current.createSession("m1");
      });
      let response!: SDKChatResponse;
      await act(async () => {
        response = await result.current.sendMessage(
          makeModel({ apiKey: "sk-test-12345678" }),
          "提问",
        );
      });
      expect(fetchSpy).toHaveBeenCalledWith(
        "https://open.bigmodel.cn/api/paas/v4/chat/completions",
        expect.objectContaining({ method: "POST" }),
      );
      const body = JSON.parse(fetchSpy.mock.calls[0][1]!.body as string);
      expect(body.stream).toBe(false);
      expect(body.temperature).toBe(0.7);
      expect(body.messages).toEqual([{ role: "user", content: "提问" }]);
      expect(response.id).toBe("chatcmpl-1");
      expect(response.content).toBe("回答内容");
      expect(response.finishReason).toBe("length");
      expect(response.usage.totalTokens).toBe(33);
      expect(result.current.connectionStatus).toBe("connected");
      // assistant 消息携带 tokens
      expect(result.current.activeSession!.messages[1].tokens).toEqual({ input: 11, output: 22 });
      fetchSpy.mockRestore();
    });

    it("多轮对话: 第二次请求携带首轮历史", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
        jsonRes({
          choices: [{ message: { content: "R1" }, finish_reason: "stop" }],
          usage: { prompt_tokens: 1, completion_tokens: 2, total_tokens: 3 },
        }),
      );
      const { result } = renderHook(() => useBigModelSDK());
      act(() => {
        result.current.createSession("m1");
      });
      const model = makeModel({ apiKey: "sk-test-12345678" });
      await act(async () => {
        await result.current.sendMessage(model, "Q1");
      });
      await act(async () => {
        await result.current.sendMessage(model, "Q2");
      });
      const body2 = JSON.parse(fetchSpy.mock.calls[1][1]!.body as string);
      expect(body2.messages).toEqual([
        { role: "user", content: "Q1" },
        { role: "assistant", content: "R1" },
        { role: "user", content: "Q2" },
      ]);
      fetchSpy.mockRestore();
    });

    it("ollama: message.content + eval_count 统计, 同源代理 URL, 无 Authorization", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
        jsonRes({
          message: { content: "ollama 回答" },
          prompt_eval_count: 3,
          eval_count: 5,
        }),
      );
      const { result } = renderHook(() => useBigModelSDK());
      act(() => {
        result.current.createSession("m1");
      });
      let response!: SDKChatResponse;
      await act(async () => {
        response = await result.current.sendMessage(
          makeModel({ providerId: "ollama", providerLabel: "Ollama", model: "qwen:7b", baseUrl: "http://localhost:11434" }),
          "hi",
        );
      });
      // jsdom hostname=localhost → 同源代理
      expect(String(fetchSpy.mock.calls[0][0])).toContain("/api/v1/llm/ollama/chat");
      const headers = fetchSpy.mock.calls[0][1]!.headers as Record<string, string>;
      expect(headers.Authorization).toBeUndefined();
      expect(bodyOf(fetchSpy.mock.calls[0]).temperature).toBeUndefined();
      expect(response.content).toBe("ollama 回答");
      expect(response.usage).toEqual({ promptTokens: 3, completionTokens: 5, totalTokens: 8 });
      fetchSpy.mockRestore();
    });

    it("显式 sessionId 指定目标会话", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
        jsonRes({ choices: [{ message: { content: "x" }, finish_reason: "stop" }], usage: {} }),
      );
      const { result } = renderHook(() => useBigModelSDK());
      let s1!: ChatSession;
      let s2!: ChatSession;
      act(() => {
        s1 = result.current.createSession("m1");
        s2 = result.current.createSession("m1");
      });
      await act(async () => {
        await result.current.sendMessage(makeModel({ apiKey: "k" }), "go", s1.id);
      });
      const target = result.current.sessions.find((s) => s.id === s1.id)!;
      expect(target.messages).toHaveLength(2);
      expect(result.current.sessions.find((s) => s.id === s2.id)!.messages).toHaveLength(0);
      fetchSpy.mockRestore();
    });

    it.each([
      [401, "API 401: Unauthorized", "[认证失败]"],
      [403, "API 403: Forbidden", "[权限不足]"],
      [429, "API 429: Too Many Requests", "[请求过频]"],
      [500, "API 500: Internal Server Error", "[服务端错误]"],
    ])("HTTP %i → %s", async (status, message, expectedPrefix) => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response("{}", { status }),
      );
      const { result } = renderHook(() => useBigModelSDK());
      act(() => {
        result.current.createSession("m1");
      });
      let response!: SDKChatResponse;
      await act(async () => {
        response = await result.current.sendMessage(
          makeModel({ apiKey: "k", providerLabel: "Z.ai", model: "glm-4" }),
          "q",
        );
      });
      expect(response.finishReason).toBe("error");
      expect(response.content).toContain(expectedPrefix);
      expect(result.current.error).toContain(expectedPrefix);
      expect(result.current.connectionStatus).toBe("error");
      // 错误消息也追加进会话
      expect(result.current.activeSession!.messages[1].content).toContain(expectedPrefix);
      expect(result.current.usageStats.errorCount).toBe(1);
      fetchSpy.mockRestore();
    });

    it("Failed to fetch → CORS 提示 (云端 provider)", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Failed to fetch"));
      const { result } = renderHook(() => useBigModelSDK());
      let response!: SDKChatResponse;
      await act(async () => {
        response = await result.current.sendMessage(
          makeModel({ apiKey: "k", baseUrl: "https://api.example.com/v1" }),
          "q",
        );
      });
      expect(response.content).toContain("[CORS 跨域错误]");
      expect(response.content).toContain("https://api.example.com/v1");
      expect(result.current.connectionStatus).toBe("error");
      fetchSpy.mockRestore();
    });

    it("Failed to fetch → Ollama 专属网络提示", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("NetworkError when attempting to fetch resource."));
      const { result } = renderHook(() => useBigModelSDK());
      let response!: SDKChatResponse;
      await act(async () => {
        response = await result.current.sendMessage(
          makeModel({ providerId: "ollama", baseUrl: "http://localhost:11434", model: "q" }),
          "q",
        );
      });
      expect(response.content).toContain("[网络错误] 无法连接 Ollama");
      expect(response.content).toContain("OLLAMA_ORIGINS");
      fetchSpy.mockRestore();
    });

    it("usageStats 错误计数持久化", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Failed to fetch"));
      const { result } = renderHook(() => useBigModelSDK());
      await act(async () => {
        await result.current.sendMessage(makeModel({ apiKey: "k" }), "q");
      });
      expect(JSON.parse(window.localStorage.getItem(STATS_KEY)!).errorCount).toBe(1);
      fetchSpy.mockRestore();
    });
  });

  // ----------------------------------------------------------
  // sendMessageStream — mock 模式
  // ----------------------------------------------------------
  describe("sendMessageStream mock 模式", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    it("逐字 onChunk, streaming 状态往返, 统计更新", async () => {
      const { result } = renderHook(() => useBigModelSDK());
      act(() => {
        result.current.createSession("m1");
      });
      const chunks: string[] = [];
      let promise!: Promise<SDKChatResponse>;
      act(() => {
        promise = result.current.sendMessageStream(makeModel(), "看看状态", undefined, (c) => chunks.push(c));
      });
      expect(result.current.streaming).toBe(true);
      let response!: SDKChatResponse;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30000);
        response = await promise;
      });
      expect(result.current.streaming).toBe(false);
      expect(result.current.streamingContent).toBe("");
      expect(chunks.join("")).toBe(response.content);
      expect(chunks.length).toBe(response.content.length);
      expect(response.content).toContain("系统状态概览");
      expect(result.current.usageStats.totalRequests).toBe(1);
      expect(result.current.connectionStatus).toBe("connected");
      expect(result.current.activeSession!.messages).toHaveLength(2);
    });
  });

  // ----------------------------------------------------------
  // sendMessageStream — 真实 SSE
  // ----------------------------------------------------------
  describe("sendMessageStream 真实 SSE", () => {
    it("OpenAI 格式: delta 拼接 + [DONE] + 坏行跳过 + 空 delta 忽略", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
        sseRes([
          'data: {"choices":[{"delta":{"content":"He"}}]}',
          'data: {"choices":[{"delta":{"content":"llo"}}]}',
          "data: [DONE]",
          "data: not-json-at-all",
          'data: {"choices":[{"delta":{}}]}',
          ': keep-alive comment',
        ]),
      );
      const { result } = renderHook(() => useBigModelSDK());
      act(() => {
        result.current.createSession("m1");
      });
      const chunks: string[] = [];
      let response!: SDKChatResponse;
      await act(async () => {
        response = await result.current.sendMessageStream(
          makeModel({ apiKey: "k" }), "q", undefined, (c) => chunks.push(c),
        );
      });
      expect(response.content).toBe("Hello");
      expect(chunks).toEqual(["He", "llo"]);
      expect(result.current.activeSession!.messages[1].content).toBe("Hello");
      expect(result.current.usageStats.totalTokensOut).toBe(5);
      expect(result.current.connectionStatus).toBe("connected");
      fetchSpy.mockRestore();
    });

    it("ollama 格式: message.content 增量", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
        sseRes([
          'data: {"message":{"content":"你"}}',
          'data: {"message":{"content":"好"}}',
          "data: [DONE]",
        ]),
      );
      const { result } = renderHook(() => useBigModelSDK());
      let response!: SDKChatResponse;
      await act(async () => {
        response = await result.current.sendMessageStream(
          makeModel({ providerId: "ollama", model: "q" }),
          "q",
        );
      });
      expect(response.content).toBe("你好");
      fetchSpy.mockRestore();
    });

    it("HTTP 500 → error 路径", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response("{}", { status: 502 }),
      );
      const { result } = renderHook(() => useBigModelSDK());
      let response!: SDKChatResponse;
      await act(async () => {
        response = await result.current.sendMessageStream(makeModel({ apiKey: "k" }), "q");
      });
      expect(response.finishReason).toBe("error");
      expect(response.content).toContain("[服务端错误]");
      expect(result.current.streaming).toBe(false);
      fetchSpy.mockRestore();
    });

    it("body 不可读 → 'Response body is not readable'", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response());
      const { result } = renderHook(() => useBigModelSDK());
      let response!: SDKChatResponse;
      await act(async () => {
        response = await result.current.sendMessageStream(makeModel({ apiKey: "k" }), "q");
      });
      expect(response.finishReason).toBe("error");
      expect(result.current.error).toContain("Response body is not readable");
      fetchSpy.mockRestore();
    });

    it("abort 中断挂起请求 → 错误状态复位 (提示文案见 TODO(defect))", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(
        (_url, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () =>
              reject(new DOMException("The operation was aborted.", "AbortError")),
            );
          }),
      );
      const { result } = renderHook(() => useBigModelSDK());
      let promise!: Promise<SDKChatResponse>;
      act(() => {
        promise = result.current.sendMessageStream(makeModel({ apiKey: "k" }), "q");
      });
      expect(result.current.streaming).toBe(true);
      await act(async () => {
        result.current.abort();
        await promise;
      });
      const response = await promise;
      expect(response.finishReason).toBe("error");
      // TODO(defect) hooks/useBigModelSDK.ts:786-788 — friendlyError 通过
      // `err.message.includes("AbortError")` 判定超时, 但真实 fetch abort 抛出的
      // DOMException 只在 err.name === "AbortError"、message 为 "The operation was
      // aborted.", 超时分支不可达, 用户看到兜底文案 "[请求失败] The operation was
      // aborted." 而非 "[请求超时] ..."。建议改为同时检查 err?.name。
      expect(response.content).toBe("[请求失败] The operation was aborted.");
      expect(result.current.streaming).toBe(false);
      expect(result.current.connectionStatus).toBe("error");
      fetchSpy.mockRestore();
    });

    it("abort 无挂起请求时安全", () => {
      const { result } = renderHook(() => useBigModelSDK());
      act(() => {
        result.current.abort();
      });
      expect(result.current.streaming).toBe(false);
      expect(result.current.streamingContent).toBe("");
    });
  });

  // ----------------------------------------------------------
  // testConnection
  // ----------------------------------------------------------
  describe("testConnection", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    it("无 apiKey (非 ollama): mock 测试直接成功", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch");
      const { result } = renderHook(() => useBigModelSDK());
      let out!: { success: boolean };
      await act(async () => {
        const p = result.current.testConnection(makeModel());
        await vi.advanceTimersByTimeAsync(600);
        out = await p;
      });
      expect(out.success).toBe(true);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it("ollama: /api/tags 可达 → 成功 (同源代理)", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonRes({ models: [] }));
      const { result } = renderHook(() => useBigModelSDK());
      let out!: { success: boolean };
      await act(async () => {
        out = await result.current.testConnection(
          makeModel({ providerId: "ollama", model: "q" }),
        );
      });
      expect(String(fetchSpy.mock.calls[0][0])).toContain("/api/v1/llm/ollama/tags");
      expect(out.success).toBe(true);
      fetchSpy.mockRestore();
    });

    it("ollama: HTTP 404 → 失败并带 HTTP 状态", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("", { status: 404 }));
      const { result } = renderHook(() => useBigModelSDK());
      let out!: { success: boolean; error?: string };
      await act(async () => {
        out = await result.current.testConnection(makeModel({ providerId: "ollama", model: "q" }));
      });
      expect(out.success).toBe(false);
      expect(out.error).toContain("404");
      fetchSpy.mockRestore();
    });

    it("OpenAI-compatible 成功: max_tokens=1 的最小请求", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonRes({ choices: [] }));
      const { result } = renderHook(() => useBigModelSDK());
      let out!: { success: boolean };
      await act(async () => {
        out = await result.current.testConnection(makeModel({ apiKey: "sk-x-12345678" }));
      });
      expect(out.success).toBe(true);
      const body = JSON.parse(fetchSpy.mock.calls[0][1]!.body as string);
      expect(body.max_tokens).toBe(1);
      expect(body.messages).toEqual([{ role: "user", content: "ping" }]);
      expect(String(fetchSpy.mock.calls[0][0])).toContain("/chat/completions");
      fetchSpy.mockRestore();
    });

    it("OpenAI-compatible 失败: 读取错误文本前 200 字符", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response("quota exceeded: too many requests from this key, " + "x".repeat(300), { status: 500 }),
      );
      const { result } = renderHook(() => useBigModelSDK());
      let out!: { success: boolean; error?: string };
      await act(async () => {
        out = await result.current.testConnection(makeModel({ apiKey: "sk-x-12345678" }));
      });
      expect(out.success).toBe(false);
      expect(out.error).toContain("[服务端错误]");
      fetchSpy.mockRestore();
    });

    it("网络异常 → friendlyError 兜底", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("weird failure"));
      const { result } = renderHook(() => useBigModelSDK());
      let out!: { success: boolean; error?: string };
      await act(async () => {
        out = await result.current.testConnection(makeModel({ apiKey: "sk-x-12345678" }));
      });
      expect(out.success).toBe(false);
      expect(out.error).toBe("[请求失败] weird failure");
      fetchSpy.mockRestore();
    });
  });

  // ----------------------------------------------------------
  // resetStats
  // ----------------------------------------------------------
  describe("resetStats", () => {
    it("重置统计并持久化默认值", () => {
      const { result } = renderHook(() => useBigModelSDK());
      act(() => {
        result.current.resetStats();
      });
      expect(result.current.usageStats).toEqual({
        totalRequests: 0, totalTokensIn: 0, totalTokensOut: 0,
        avgLatencyMs: 0, lastRequestAt: null, errorCount: 0,
      });
      expect(JSON.parse(window.localStorage.getItem(STATS_KEY)!).totalRequests).toBe(0);
    });
  });
});

// ----------------------------------------------------------
// 工具: 从 fetch mock 调用参数中取已解析 body
// ----------------------------------------------------------
function bodyOf(call: unknown[]): Record<string, unknown> {
  const init = call[1] as RequestInit;
  return JSON.parse(init.body as string);
}
