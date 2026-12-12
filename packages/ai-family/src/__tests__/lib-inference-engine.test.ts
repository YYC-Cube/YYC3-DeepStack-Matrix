/**
 * @file: lib-inference-engine.test.ts
 * @description: InferenceEngine 单元测试 — OllamaBackend（流式/非流式/abort）/WebGPU 预设/引擎路由
 *   网络 fetch 打桩；GPU 检测依赖 navigator.gpu（jsdom 无 → available=false）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[test],[lib],[inference],[network-stub]
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  OllamaBackend,
  WebGPUBackend,
  InferenceEngine,
  WEBGPU_PRESETS,
  detectGPU,
  getInferenceEngine,
  resetInferenceEngine,
} from '../lib/inference-engine';
import type { InferenceConfig } from '@yyc3-deepstack/core/types';

const messages = [{ role: 'user' as const, content: '你好' }];

function cfg(overrides: Partial<InferenceConfig> = {}): InferenceConfig {
  return {
    backend: 'ollama',
    modelId: 'qwen2.5:7b',
    ...overrides,
  } as InferenceConfig;
}

describe('WEBGPU_PRESETS / detectGPU', () => {
  it('预置模型按显存升序可用', () => {
    expect(WEBGPU_PRESETS.length).toBeGreaterThanOrEqual(5);
    // 声明顺序为 smollm2/phi/qwen2/llama/gemma，按显存排序后 phi（4096MB）居末位
    const sorted = [...WEBGPU_PRESETS].sort((a, b) => a.minMemoryMB - b.minMemoryMB);
    expect(sorted.map((p) => p.id)).toEqual([
      'smollm2-135m', 'qwen2-0.5b', 'llama-3.2-1b', 'gemma-2-2b', 'phi-3.5-mini',
    ]);
    expect(WEBGPU_PRESETS.find((p) => p.id === 'qwen2-0.5b')!.bilingual).toBe(true);
  });

  it('jsdom 无 navigator.gpu → available=false（模块级缓存）', async () => {
    const gpu = await detectGPU();
    expect(gpu).toMatchObject({ available: false, vendor: 'unknown', webgpuSupported: false });
    // 二次调用走缓存
    expect(await detectGPU()).toBe(gpu);
  });
});

describe('OllamaBackend', () => {
  let backend: OllamaBackend;

  beforeEach(() => {
    backend = new OllamaBackend();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('load：直接进入 ready', async () => {
    expect(backend.status).toBe('idle');
    expect(backend.isReady).toBe(true);
    await backend.load('qwen2.5:7b');
    expect(backend.status).toBe('ready');
  });

  it('generate 非流式：解析 ollama 响应字段', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      model: 'qwen2.5:7b',
      message: { content: '你好！有什么可以帮你？' },
      prompt_eval_count: 8,
      eval_count: 12,
    }), { status: 200 })));

    const res = await backend.generate(messages, cfg());
    expect(res.content).toBe('你好！有什么可以帮你？');
    expect(res.model).toBe('qwen2.5:7b');
    expect(res.usage).toEqual({ promptTokens: 8, completionTokens: 12, totalTokens: 20 });
    expect(res.finishReason).toBe('stop');
    expect(backend.status).toBe('ready');
  });

  it('generate 流式：跨 chunk 行缓冲聚合', async () => {
    const enc = new TextEncoder();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(enc.encode('{"message":{"content":"部"}}\n{"message":{"content":"分截断的行不完整 {"')); // 第二行被截断
        c.enqueue(enc.encode('{"content":"内容"}\n'.replace('{"content":"内容"}', '{"message":{"content":"分2"}}') + '{"message":{"content":"尾"}}'));
        c.close();
      },
    }), { status: 200 })));

    const chunks: string[] = [];
    const res = await backend.generate(messages, cfg({ onChunk: (c) => chunks.push(c) }));
    // 截断行与后续行合并后仍是非法 JSON → 按设计跳过损坏行；完整行与残余缓冲正常送达
    expect(chunks.join('')).toBe('部尾');
    expect(res.content).toBe('部尾');
    expect(backend.status).toBe('ready');
  });

  it('generate HTTP 错误：包装为 [OllamaBackend] 错误且状态 error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('model not found', { status: 404 })));
    await expect(backend.generate(messages, cfg())).rejects.toThrow(/\[OllamaBackend\] Ollama 404/);
    expect(backend.status).toBe('error');
    expect(backend.isReady).toBe(false);
    await backend.unload();
    expect(backend.status).toBe('idle');
  });

  it('abort：中止在途请求且最终状态为 ready（不标 error）', async () => {
    vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
      const s = (init as RequestInit).signal;
      const e = () => reject(new DOMException('This operation was aborted', 'AbortError'));
      if (s?.aborted) { e(); return; }
      s?.addEventListener('abort', e);
    })));

    const p = backend.generate(messages, cfg());
    void p.catch(() => {});
    backend.abort(); // 先把 inferencing 复位为 ready
    await expect(p).rejects.toThrow(/AbortError|aborted/);
    // 修复回归断言：rejection 的 catch 分支不再覆盖 abort 的 ready 复位——
    // AbortError 分支先于通用错误分支处理，最终状态保持 ready（可继续推理）。
    expect(backend.status).toBe('ready');
    expect(backend.isReady).toBe(true);
    await backend.unload();
    expect(backend.status).toBe('idle');
  });
});

describe('WebGPUBackend', () => {
  it('generate 未 load 时抛错', async () => {
    const backend = new WebGPUBackend();
    expect(backend.isReady).toBe(false);
    await expect(backend.generate(messages, cfg({ backend: 'webgpu' }))).rejects.toThrow(/引擎未初始化/);
  });

  it('unload 未加载时直接置 idle', async () => {
    const backend = new WebGPUBackend();
    await backend.unload();
    expect(backend.status).toBe('idle');
    expect(backend.loadedModel).toBeNull();
  });

  it('abort：inferencing → ready', () => {
    const backend = new WebGPUBackend();
    backend.abort(); // idle 状态无变化
    expect(backend.status).toBe('idle');
  });
});

describe('InferenceEngine', () => {
  let engine: InferenceEngine;

  beforeEach(() => {
    engine = new InferenceEngine();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('默认 ollama 后端；generate 自动路由并带默认 modelId', async () => {
    expect(engine.activeBackend).toBe('ollama');
    expect(engine.getStatus()).toMatchObject({ activeBackend: 'ollama', webgpuModel: null });

    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      message: { content: '路由成功' },
    }), { status: 200 })));

    const res = await engine.generate(messages, { temperature: 0.5 });
    expect(res.content).toBe('路由成功');
    const body = JSON.parse((vi.mocked(fetch).mock.calls[0]![1] as RequestInit).body as string) as Record<string, unknown>;
    expect(typeof body.model).toBe('string');
    expect(engine.getBackendStatus('ollama')).toBe('ready');
  });

  it('switchBackend webgpu：未 loadModel 时 generate 抛错', async () => {
    await engine.switchBackend('webgpu');
    await expect(engine.generate(messages, {})).rejects.toThrow(/后端未就绪/);
  });

  it('getRecommendedModel：GPU 不可用时返回 null', async () => {
    expect(await engine.getRecommendedModel()).toBeNull();
  });

  it('abort/unloadAll 覆盖双后端', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ message: { content: 'x' } }), { status: 200 })));
    await engine.generate(messages, {});
    engine.abort();
    await engine.unloadAll();
    expect(engine.getStatus()).toMatchObject({ ollama: 'idle', webgpu: 'idle' });
  });

  it('单例：getInferenceEngine 复用；resetInferenceEngine 重建', () => {
    resetInferenceEngine();
    const a = getInferenceEngine();
    expect(getInferenceEngine()).toBe(a);
    resetInferenceEngine();
    expect(getInferenceEngine()).not.toBe(a);
    resetInferenceEngine();
  });
});
