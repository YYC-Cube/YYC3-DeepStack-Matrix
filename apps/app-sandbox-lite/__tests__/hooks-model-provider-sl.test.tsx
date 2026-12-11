// @vitest-environment jsdom
/**
 * hooks-model-provider-sl.test.tsx
 * =================================
 * useModelProvider 分支/语句覆盖深测 (sl = sandbox-lite)
 *
 * 覆盖范围:
 * - 初始化: 内置 9 服务商 / localStorage 恢复+缺失内置合并 / 持久化 effect
 * - 服务商 CRUD: addProvider / updateProvider(label/baseUrl 同步到已配置模型)
 *   / removeProvider(自定义 vs 内置) / resetProvider(默认恢复+未知 id)
 *   / addModelToProvider(去重) / removeModelFromProvider
 * - 已配置模型 CRUD: addModel(默认/自定义 baseUrl/proxyUrl/未知服务商)
 *   / updateModel / removeModel / testConnection
 * - Ollama: fetchOllamaModels 成功(列表同步+baseUrl 更新) / 自定义 baseUrl 直连
 *   / 成功但空列表不覆盖 / 失败回退 mock 6 模型 / loading/error 状态
 * - availableModels 合并与去重 / stats
 * - exportConfig / importConfig(合并新服务商/更新已有自定义/模型去重/坏 JSON)
 * - modalOpen
 *
 * TODO(defect): removeProvider 对内置服务商不移除服务商本身, 但仍会删除其下
 * 已配置模型 (数据丢失)。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, cleanup } from "@testing-library/react";

import { useModelProvider, MODEL_PROVIDERS } from "../hooks/useModelProvider";
import type { ModelProviderDef, OllamaModel } from "../types";

const PROVIDERS_KEY = "yyc3_model_providers";
const MODELS_KEY = "yyc3_configured_models";

const jsonRes = (data: unknown) => new Response(JSON.stringify(data), { status: 200 });

const ollamaTag = (name: string): OllamaModel => ({
  name,
  model: name,
  modified_at: "2026-01-01T00:00:00Z",
  size: 1000,
  digest: `sha256:${name}`,
  details: { parent_model: "", format: "gguf", family: "q", parameter_size: "7B", quantization_level: "Q4" },
});

/** 渲染并消化 mount 时自动触发的 fetchOllamaModels */
async function renderProvider() {
  const rendered = renderHook(() => useModelProvider());
  await act(async () => {});
  return rendered;
}

describe("useModelProvider (sl 深测)", () => {
  let fetchSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => jsonRes({ models: [] }));
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  // ----------------------------------------------------------
  // 初始化
  // ----------------------------------------------------------
  describe("初始化", () => {
    it("首次使用: 9 个内置服务商, ollama models 为空, modalOpen=false", async () => {
      const { result } = await renderProvider();
      expect(result.current.providers).toHaveLength(9);
      expect(result.current.providers.every((p) => p.isBuiltin)).toBe(true);
      expect(result.current.ollamaModels).toEqual([]);
      expect(result.current.ollamaError).toBeNull();
      expect(result.current.modalOpen).toBe(false);
      expect(result.current.openModal).toBeInstanceOf(Function);
    });

    it("MODEL_PROVIDERS 模块快照 9 个", () => {
      expect(MODEL_PROVIDERS).toHaveLength(9);
    });

    it("首次渲染后将内置服务商写入 localStorage", async () => {
      await renderProvider();
      const saved: ModelProviderDef[] = JSON.parse(window.localStorage.getItem(PROVIDERS_KEY)!);
      expect(saved).toHaveLength(9);
      expect(saved.map((p) => p.id)).toContain("ollama");
    });

    it("localStorage 已有配置: 以存量为准并补入缺失内置", async () => {
      const customZhipu: ModelProviderDef = {
        id: "zhipu", label: "Z.ai 改", baseUrl: "https://my-proxy.example.com/v4",
        authType: "api-key", models: ["glm-4-flash"], requiresApiKey: true,
        isLocal: false, isBuiltin: true, updatedAt: 123,
      };
      const customOnly: ModelProviderDef = {
        id: "custom-mine", label: "Mine", baseUrl: "https://x.example.com",
        authType: "bearer", models: ["m"], requiresApiKey: true,
        isLocal: false, isBuiltin: false, isCustom: true,
      };
      window.localStorage.setItem(PROVIDERS_KEY, JSON.stringify([customZhipu, customOnly]));
      const { result } = await renderProvider();
      expect(result.current.providers).toHaveLength(10); // 2 存量 + 8 缺失内置
      const zhipu = result.current.providers.find((p) => p.id === "zhipu")!;
      expect(zhipu.label).toBe("Z.ai 改"); // 存量优先
      expect(result.current.providers.some((p) => p.id === "custom-mine")).toBe(true);
      expect(result.current.providers.some((p) => p.id === "openai")).toBe(true);
    });

    it("localStorage 损坏 JSON: 回退内置默认", async () => {
      window.localStorage.setItem(PROVIDERS_KEY, "{broken");
      const { result } = await renderProvider();
      expect(result.current.providers).toHaveLength(9);
    });

    it("openModal / closeModal", async () => {
      const { result } = await renderProvider();
      act(() => {
        result.current.openModal();
      });
      expect(result.current.modalOpen).toBe(true);
      act(() => {
        result.current.closeModal();
      });
      expect(result.current.modalOpen).toBe(false);
    });
  });

  // ----------------------------------------------------------
  // 服务商 CRUD
  // ----------------------------------------------------------
  describe("服务商 CRUD", () => {
    it("addProvider: 生成 custom id 并持久化", async () => {
      const { result } = await renderProvider();
      let created!: ModelProviderDef;
      act(() => {
        created = result.current.addProvider({
          label: "My LLM", baseUrl: "https://my.api/v1", authType: "bearer",
          models: ["a", "b"], requiresApiKey: true, isLocal: false,
        });
      });
      expect(created.id).toMatch(/^custom-\d+/);
      expect(created.isBuiltin).toBe(false);
      expect(created.isCustom).toBe(true);
      expect(created.createdAt).toBeGreaterThan(0);
      expect(result.current.providers).toHaveLength(10);
      expect(JSON.parse(window.localStorage.getItem(PROVIDERS_KEY)!)).toHaveLength(10);
    });

    it("updateProvider: label/baseUrl 变更同步到已配置模型", async () => {
      const { result } = await renderProvider();
      act(() => {
        result.current.addModel("deepseek", "deepseek-chat", "sk-1");
      });
      const modelId = result.current.configuredModels[0].id;
      act(() => {
        result.current.updateProvider("deepseek", { label: "DeepSeek 改", baseUrl: "https://ds.proxy/v1" });
      });
      const provider = result.current.providers.find((p) => p.id === "deepseek")!;
      expect(provider.label).toBe("DeepSeek 改");
      expect(provider.updatedAt).toBeTruthy();
      const model = result.current.configuredModels.find((m) => m.id === modelId)!;
      expect(model.providerLabel).toBe("DeepSeek 改");
      expect(model.baseUrl).toBe("https://ds.proxy/v1");
    });

    it("updateProvider: 其他字段不触发模型同步", async () => {
      const { result } = await renderProvider();
      act(() => {
        result.current.addModel("openai", "gpt-4o", "sk-2");
      });
      const before = result.current.configuredModels[0];
      act(() => {
        result.current.updateProvider("openai", { requiresApiKey: false });
      });
      const after = result.current.configuredModels.find((m) => m.id === before.id)!;
      expect(after.providerLabel).toBe(before.providerLabel);
      expect(after.baseUrl).toBe(before.baseUrl);
    });

    it("removeProvider: 自定义服务商连同其已配置模型一起删除", async () => {
      const { result } = await renderProvider();
      let created!: ModelProviderDef;
      // 注意: addProvider 与 addModel 需分两个 act — 同一 act 内 addModel 读到的
      // 仍是旧 providers 闭包, 找不到刚添加的服务商
      act(() => {
        created = result.current.addProvider({
          label: "Temp", baseUrl: "https://t/v1", authType: "bearer",
          models: [], requiresApiKey: true, isLocal: false,
        });
      });
      act(() => {
        result.current.addModel(created.id as never, "tm-1", "k");
      });
      expect(result.current.configuredModels).toHaveLength(1);
      act(() => {
        result.current.removeProvider(created.id);
      });
      expect(result.current.providers).toHaveLength(9);
      expect(result.current.configuredModels).toHaveLength(0);
    });

    it("TODO(defect): removeProvider 内置服务商 — 服务商保留但其已配置模型被删除", async () => {
      // TODO(defect) hooks/useModelProvider.ts:237-245 — removeProvider 中
      // setProviders 对内置服务商提前 return (不可删除), 但后面的
      // setConfiguredModels(prev => prev.filter(m => m.providerId !== id)) 无条件执行,
      // 导致调用 removeProvider('zhipu') 时 zhipu 下所有已配置模型被静默删除 (数据丢失)。
      // 按真实行为断言:
      const { result } = await renderProvider();
      act(() => {
        result.current.addModel("zhipu", "glm-4-flash", "sk-3");
      });
      expect(result.current.configuredModels).toHaveLength(1);
      act(() => {
        result.current.removeProvider("zhipu");
      });
      expect(result.current.providers).toHaveLength(9); // 服务商仍在
      expect(result.current.configuredModels).toHaveLength(0); // 但模型没了
    });

    it("resetProvider: 恢复内置默认 (含 baseUrl); 未知 id 无操作", async () => {
      const { result } = await renderProvider();
      act(() => {
        result.current.updateProvider("zhipu", { baseUrl: "https://hacked/v4", models: ["x"] });
      });
      act(() => {
        result.current.resetProvider("zhipu");
      });
      const zhipu = result.current.providers.find((p) => p.id === "zhipu")!;
      expect(zhipu.baseUrl).toBe("https://open.bigmodel.cn/api/paas/v4");
      expect(zhipu.models).toContain("glm-4-plus");
      expect(zhipu.updatedAt).toBeTruthy();

      const before = result.current.providers.map((p) => p.updatedAt);
      act(() => {
        result.current.resetProvider("no-such-id" as never);
      });
      expect(result.current.providers.map((p) => p.updatedAt)).toEqual(before);
    });

    it("addModelToProvider: 去重; removeModelFromProvider 移除", async () => {
      const { result } = await renderProvider();
      act(() => {
        result.current.addModelToProvider("deepseek", "deepseek-custom");
      });
      let deepseek = result.current.providers.find((p) => p.id === "deepseek")!;
      expect(deepseek.models).toContain("deepseek-custom");
      const countAfterAdd = deepseek.models.length;
      act(() => {
        result.current.addModelToProvider("deepseek", "deepseek-custom");
      });
      deepseek = result.current.providers.find((p) => p.id === "deepseek")!;
      expect(deepseek.models).toHaveLength(countAfterAdd); // 去重
      act(() => {
        result.current.removeModelFromProvider("deepseek", "deepseek-chat");
      });
      deepseek = result.current.providers.find((p) => p.id === "deepseek")!;
      expect(deepseek.models).not.toContain("deepseek-chat");
      expect(deepseek.updatedAt).toBeTruthy();
    });
  });

  // ----------------------------------------------------------
  // 已配置模型 CRUD
  // ----------------------------------------------------------
  describe("已配置模型 CRUD", () => {
    it("addModel: 默认 baseUrl 从服务商继承, 并持久化", async () => {
      const { result } = await renderProvider();
      let created!: ReturnType<typeof result.current.addModel>;
      act(() => {
        created = result.current.addModel("kimi-cn", "moonshot-v1-8k", "sk-kimi");
      });
      expect(created?.baseUrl).toBe("https://api.moonshot.cn/v1");
      expect(created?.providerLabel).toBe("Kimi-CN");
      expect(created?.status).toBe("unchecked");
      expect(created?.lastUsed).toBeNull();
      expect(JSON.parse(window.localStorage.getItem(MODELS_KEY)!)).toHaveLength(1);
    });

    it("addModel: 自定义 baseUrl 与 proxyUrl 覆盖", async () => {
      const { result } = await renderProvider();
      let created!: ReturnType<typeof result.current.addModel>;
      act(() => {
        created = result.current.addModel("openai", "gpt-4o", "sk-o", "https://custom.openai/v1", "http://localhost:8080");
      });
      expect(created?.baseUrl).toBe("https://custom.openai/v1");
      expect(created?.proxyUrl).toBe("http://localhost:8080");
    });

    it("addModel: 未知服务商 no-op 返回 undefined", async () => {
      const { result } = await renderProvider();
      let created: ReturnType<typeof result.current.addModel> | undefined;
      act(() => {
        created = result.current.addModel("ghost-provider" as never, "m", "k");
      });
      expect(created).toBeUndefined();
      expect(result.current.configuredModels).toHaveLength(0);
    });

    it("updateModel / removeModel", async () => {
      const { result } = await renderProvider();
      let created!: ReturnType<typeof result.current.addModel>;
      act(() => {
        created = result.current.addModel("deepseek", "deepseek-chat", "sk-d");
      });
      act(() => {
        result.current.updateModel(created!.id, { apiKey: "sk-new", status: "error" });
      });
      let model = result.current.configuredModels.find((m) => m.id === created!.id)!;
      expect(model.apiKey).toBe("sk-new");
      expect(model.status).toBe("error");
      act(() => {
        result.current.removeModel(created!.id);
      });
      expect(result.current.configuredModels).toHaveLength(0);
    });

    it("testConnection: 状态置 active 并记录 lastUsed", async () => {
      const { result } = await renderProvider();
      let created!: ReturnType<typeof result.current.addModel>;
      act(() => {
        created = result.current.addModel("deepseek", "deepseek-chat", "sk-d");
      });
      act(() => {
        result.current.testConnection(created!.id);
      });
      const model = result.current.configuredModels.find((m) => m.id === created!.id)!;
      expect(model.status).toBe("active");
      expect(model.lastUsed).toBeGreaterThan(0);
    });
  });

  // ----------------------------------------------------------
  // Ollama
  // ----------------------------------------------------------
  describe("fetchOllamaModels", () => {
    it("成功: 模型同步进 provider, baseUrl 更新", async () => {
      fetchSpy.mockImplementation(async () => jsonRes({ models: [ollamaTag("llama3:8b"), ollamaTag("qwen:7b")] }));
      const { result } = await renderProvider();
      await act(async () => {
        const models = await result.current.fetchOllamaModels();
      });
      // 默认走同源代理 (jsdom hostname=localhost)
      expect(String(fetchSpy.mock.calls[0][0])).toContain("/api/v1/llm/ollama/tags");
      expect(result.current.ollamaModels.map((m) => m.name)).toEqual(["llama3:8b", "qwen:7b"]);
      expect(result.current.ollamaError).toBeNull();
      expect(result.current.ollamaLoading).toBe(false);
      const ollama = result.current.providers.find((p) => p.id === "ollama")!;
      expect(ollama.models).toEqual(["llama3:8b", "qwen:7b"]);
    });

    it("自定义 baseUrl: 直连 /api/tags", async () => {
      fetchSpy.mockImplementation(async () => jsonRes({ models: [ollamaTag("m1")] }));
      const { result } = await renderProvider();
      await act(async () => {
        await result.current.fetchOllamaModels("http://192.168.1.50:11434/");
      });
      expect(String(fetchSpy.mock.calls.at(-1)?.[0])).toBe("http://192.168.1.50:11434/api/tags");
    });

    it("成功但 models 为空: 不覆盖 provider models", async () => {
      const { result } = await renderProvider();
      act(() => {
        result.current.addModelToProvider("ollama", "keep-me");
      });
      await act(async () => {
        await result.current.fetchOllamaModels();
      });
      const ollama = result.current.providers.find((p) => p.id === "ollama")!;
      expect(ollama.models).toEqual(["keep-me"]);
      expect(result.current.ollamaModels).toEqual([]);
    });

    it("失败: 回退 6 个 mock 模型 + 错误信息 + provider 同步", async () => {
      fetchSpy.mockRejectedValue(new Error("ECONNREFUSED"));
      const { result } = await renderProvider();
      let returned!: OllamaModel[];
      await act(async () => {
        returned = await result.current.fetchOllamaModels();
      });
      expect(returned).toHaveLength(6);
      expect(result.current.ollamaModels).toHaveLength(6);
      expect(result.current.ollamaError).toContain("连接失败 (Mock 模式)");
      expect(result.current.ollamaError).toContain("ECONNREFUSED");
      expect(result.current.ollamaLoading).toBe(false);
      const ollama = result.current.providers.find((p) => p.id === "ollama")!;
      expect(ollama.models).toContain("qwen2.5:7b");
    });
  });

  // ----------------------------------------------------------
  // availableModels / stats
  // ----------------------------------------------------------
  describe("availableModels 与 stats", () => {
    it("云端模型 + ollama 本地模型合并, ollama 去重", async () => {
      fetchSpy.mockImplementation(async () => jsonRes({ models: [ollamaTag("qwen2.5:7b"), ollamaTag("llama3:8b")] }));
      const { result } = await renderProvider();
      act(() => {
        result.current.addModel("zhipu", "glm-4-flash", "k");
        result.current.addModel("ollama", "qwen2.5:7b", "");
      });
      await act(async () => {
        await result.current.fetchOllamaModels();
      });
      const models = result.current.availableModels;
      const glm = models.find((m) => m.id.startsWith("zhipu-") || m.name.includes("glm-4-flash"));
      expect(glm?.provider).toBe("Z.ai");
      expect(glm?.isLocal).toBe(false);
      // qwen2.5:7b 已配置 → 以配置条目形式出现一次, 无重复 live 条目
      expect(models.filter((m) => m.name === "qwen2.5:7b (Ollama (本地))")).toHaveLength(1);
      expect(models.some((m) => m.id === "ollama-live-qwen2.5:7b")).toBe(false);
      // llama3:8b 仅在 live
      const live = models.find((m) => m.id === "ollama-live-llama3:8b");
      expect(live?.isLocal).toBe(true);
      expect(live?.provider).toBe("Ollama (本地)");
    });

    it("stats 聚合", async () => {
      const { result } = await renderProvider();
      let firstModelId!: string;
      act(() => {
        firstModelId = result.current.addModel("zhipu", "glm-4-flash", "k")!.id;
        result.current.addModel("zhipu", "glm-4-plus", "k");
        result.current.addModel("deepseek", "deepseek-chat", "k");
      });
      act(() => {
        result.current.testConnection(firstModelId);
        result.current.addProvider({
          label: "C1", baseUrl: "https://c1", authType: "bearer",
          models: [], requiresApiKey: true, isLocal: false,
        });
      });
      const stats = result.current.stats;
      expect(stats.total).toBe(3);
      expect(stats.active).toBe(1);
      expect(stats.ollamaCount).toBe(0);
      expect(stats.providers).toBe(2); // zhipu + deepseek
      expect(stats.customProviders).toBe(1);
      expect(stats.totalProviders).toBe(10);
    });
  });

  // ----------------------------------------------------------
  // 导入 / 导出
  // ----------------------------------------------------------
  describe("exportConfig / importConfig", () => {
    it("导出: 包含已更新的内置 + 自定义服务商 + 已配置模型", async () => {
      const { result } = await renderProvider();
      act(() => {
        result.current.addProvider({
          label: "Custom X", baseUrl: "https://x/v1", authType: "bearer",
          models: [], requiresApiKey: true, isLocal: false,
        });
        result.current.updateProvider("zhipu", { label: "Z.ai v2" });
        result.current.addModel("zhipu", "glm-4-flash", "k");
      });
      const exported = JSON.parse(result.current.exportConfig());
      expect(exported.version).toBe(2);
      expect(exported.exportedAt).toBeGreaterThan(0);
      expect(exported.providers.some((p: ModelProviderDef) => p.label === "Custom X")).toBe(true);
      expect(exported.providers.some((p: ModelProviderDef) => p.id === "zhipu" && p.label === "Z.ai v2")).toBe(true);
      // 未更新的纯内置不出现在导出中
      expect(exported.providers.some((p: ModelProviderDef) => p.id === "openai")).toBe(false);
      expect(exported.configuredModels).toHaveLength(1);
    });

    it("导入: 新增服务商 + 更新已有自定义 + 模型按 id 去重", async () => {
      const { result } = await renderProvider();
      let mine!: ModelProviderDef;
      act(() => {
        mine = result.current.addProvider({
          label: "Mine", baseUrl: "https://m/v1", authType: "bearer",
          models: [], requiresApiKey: true, isLocal: false,
        });
        result.current.addModel("deepseek", "deepseek-chat", "k");
      });
      const existingModelId = result.current.configuredModels[0].id;
      const payload = JSON.stringify({
        version: 2,
        providers: [
          { id: mine.id, label: "Mine v2", baseUrl: "https://m2/v1", authType: "bearer", models: [], requiresApiKey: true, isLocal: false },
          { id: "brand-new", label: "New", baseUrl: "https://n/v1", authType: "bearer", models: [], requiresApiKey: true, isLocal: false },
        ],
        configuredModels: [
          { id: existingModelId, providerId: "deepseek", providerLabel: "DeepSeek", model: "dup", apiKey: "k", baseUrl: "https://ds", createdAt: 1, lastUsed: null, status: "unchecked" },
          { id: "imported-1", providerId: "openai", providerLabel: "OpenAI", model: "gpt-4o", apiKey: "k", baseUrl: "https://api.openai.com/v1", createdAt: 1, lastUsed: null, status: "unchecked" },
        ],
      });
      let ok = false;
      act(() => {
        ok = result.current.importConfig(payload);
      });
      expect(ok).toBe(true);
      expect(result.current.providers.find((p) => p.id === mine.id)?.label).toBe("Mine v2");
      expect(result.current.providers.find((p) => p.id === "brand-new")).toBeTruthy();
      expect(result.current.configuredModels).toHaveLength(2); // dup 被 id 去重
      expect(result.current.configuredModels.some((m) => m.id === "imported-1")).toBe(true);
    });

    it("导入坏 JSON 返回 false; 缺 providers/models 字段安全通过", async () => {
      const { result } = await renderProvider();
      let ok = true;
      act(() => {
        ok = result.current.importConfig("not-json{{");
      });
      expect(ok).toBe(false);
      act(() => {
        ok = result.current.importConfig(JSON.stringify({ foo: 1 }));
      });
      expect(ok).toBe(true);
      expect(result.current.configuredModels).toHaveLength(0);
    });

    it("导出→清空→导入 往返", async () => {
      const { result } = await renderProvider();
      act(() => {
        result.current.addProvider({
          label: "Round", baseUrl: "https://r/v1", authType: "bearer",
          models: [], requiresApiKey: true, isLocal: false,
        });
        result.current.addModel("kimi-cn", "moonshot-v1-8k", "sk-r");
      });
      const exported = result.current.exportConfig();
      act(() => {
        result.current.removeModel(result.current.configuredModels[0].id);
        result.current.removeProvider(
          result.current.providers.find((p) => p.isCustom)!.id,
        );
      });
      expect(result.current.configuredModels).toHaveLength(0);
      expect(result.current.providers).toHaveLength(9);
      let ok = false;
      act(() => {
        ok = result.current.importConfig(exported);
      });
      expect(ok).toBe(true);
      expect(result.current.configuredModels).toHaveLength(1);
      expect(result.current.providers.find((p) => p.label === "Round")).toBeTruthy();
    });
  });
});
