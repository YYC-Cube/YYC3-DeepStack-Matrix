/**
 * @file: model-provider-deep.test.tsx
 * @description: useModelProvider 深测 — 服务商/模型 CRUD、Ollama 识别与降级、可用模型合并、导入导出、统计
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [hooks],[provider],[coverage]
 */
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useModelProvider } from './useModelProvider'

const okFetch = () =>
  vi.fn(async () =>
    new Response(JSON.stringify({ models: [{ name: 'qwen2.5:7b' }, { name: 'llama3:8b' }] }), { status: 200 }),
  )

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('fetch', okFetch())
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function mount() {
  const rendered = renderHook(() => useModelProvider())
  await waitFor(() => expect(rendered.result.current.ollamaLoading).toBe(false))
  return rendered
}

describe('useModelProvider 初始化与持久化', () => {
  it('首次启动加载 3 个内置服务商', async () => {
    const { result } = await mount()
    expect(result.current.providers.map((p) => p.id)).toEqual(expect.arrayContaining(['zhipu', 'deepseek', 'ollama']))
    expect(result.current.providers.every((p) => p.isBuiltin)).toBe(true)
  })

  it('localStorage 存量保留，缺失内置服务商自动补入', async () => {
    localStorage.setItem(
      'yyc3_model_providers',
      JSON.stringify([{ id: 'zhipu', label: '自定义智谱', baseUrl: 'x', authType: 'api-key', models: [], requiresApiKey: true, isLocal: false, isBuiltin: true, description: '', category: 'cloud', features: [] }]),
    )
    const { result } = await mount()
    expect(result.current.providers.find((p) => p.id === 'zhipu')?.label).toBe('自定义智谱')
    expect(result.current.providers.some((p) => p.id === 'deepseek')).toBe(true)
    expect(result.current.providers.some((p) => p.id === 'ollama')).toBe(true)
  })

  it('providers 坏 JSON 回退内置默认', async () => {
    localStorage.setItem('yyc3_model_providers', 'not-json{')
    const { result } = await mount()
    expect(result.current.providers.length).toBe(3)
  })

  it('变更后回写 localStorage', async () => {
    const { result } = await mount()
    act(() => {
      result.current.addProvider({
        id: undefined as never,
        label: '自建网关',
        baseUrl: 'https://gw.local/v1',
        authType: 'bearer',
        models: [],
        requiresApiKey: true,
        isLocal: false,
        description: '内部网关',
        category: 'cloud',
        features: [],
      } as never)
    })
    await waitFor(() => expect(localStorage.getItem('yyc3_model_providers')).toContain('自建网关'))
  })
})

describe('服务商 CRUD', () => {
  it('addProvider 生成 custom- 前缀且标记自定义', async () => {
    const { result } = await mount()
    let created: { id: string } | undefined
    act(() => {
      created = result.current.addProvider({
        label: '自建网关',
        baseUrl: 'https://gw.local/v1',
        authType: 'bearer',
        models: ['m1'],
        requiresApiKey: true,
        isLocal: false,
        description: '',
        category: 'cloud',
        features: [],
      } as never) as never
    })
    expect(created?.id).toMatch(/^custom-/)
    const saved = result.current.providers.find((p) => p.id === created?.id)
    expect(saved?.isCustom).toBe(true)
    expect(saved?.isBuiltin).toBe(false)
    expect(result.current.stats.customProviders).toBe(1)
  })

  it('updateProvider 同步已配置模型的 providerLabel/baseUrl', async () => {
    const { result } = await mount()
    act(() => {
      result.current.addModel('zhipu', 'glm-4-flash', 'k')
    })
    act(() => {
      result.current.updateProvider('zhipu', { label: '智谱新名', baseUrl: 'https://new.base/v4' })
    })
    const model = result.current.configuredModels[0]
    expect(model.providerLabel).toBe('智谱新名')
    expect(model.baseUrl).toBe('https://new.base/v4')
    expect(result.current.providers.find((p) => p.id === 'zhipu')?.updatedAt).toBeTypeOf('number')
  })

  it('updateProvider 仅改非 label/baseUrl 字段时不动模型', async () => {
    const { result } = await mount()
    act(() => {
      result.current.addModel('zhipu', 'glm-4-flash', 'k')
    })
    act(() => {
      result.current.updateProvider('zhipu', { description: '仅描述' })
    })
    expect(result.current.configuredModels[0].providerLabel).toBe('智谱 AI')
  })

  it('removeProvider 同时移除其下已配置模型', async () => {
    const { result } = await mount()
    act(() => {
      result.current.addModel('deepseek', 'deepseek-chat', 'k')
    })
    expect(result.current.configuredModels).toHaveLength(1)

    act(() => {
      result.current.removeProvider('deepseek')
    })
    expect(result.current.providers.some((p) => p.id === 'deepseek')).toBe(false)
    expect(result.current.configuredModels).toHaveLength(0)
  })

  it('resetProvider 恢复内置默认；未知 id 不抛错', async () => {
    const { result } = await mount()
    act(() => {
      result.current.updateProvider('zhipu', { label: '被改坏' })
    })
    act(() => {
      result.current.resetProvider('zhipu')
    })
    expect(result.current.providers.find((p) => p.id === 'zhipu')?.label).toBe('智谱 AI')

    expect(() => {
      act(() => {
        result.current.resetProvider('__nope__' as never)
      })
    }).not.toThrow()
  })

  it('addModelToProvider 去重；removeModelFromProvider 精确删除', async () => {
    const { result } = await mount()
    act(() => {
      result.current.addModelToProvider('zhipu', 'custom-model')
    })
    act(() => {
      result.current.addModelToProvider('zhipu', 'custom-model')
    })
    const zhipu = result.current.providers.find((p) => p.id === 'zhipu')!
    expect(zhipu.models.filter((m) => m === 'custom-model')).toHaveLength(1)

    act(() => {
      result.current.removeModelFromProvider('zhipu', 'custom-model')
    })
    expect(result.current.providers.find((p) => p.id === 'zhipu')?.models).not.toContain('custom-model')
  })
})

describe('Ollama 自动识别', () => {
  it('成功路径写入模型并同步 provider 模型表', async () => {
    const { result } = await mount()
    expect(result.current.ollamaModels.map((m) => m.name)).toEqual(['qwen2.5:7b', 'llama3:8b'])
    expect(result.current.ollamaError).toBeNull()
    expect(result.current.providers.find((p) => p.id === 'ollama')?.models).toEqual(['qwen2.5:7b', 'llama3:8b'])
    expect(result.current.stats.ollamaCount).toBe(2)
  })

  it('自定义 baseUrl 走直连 tags 端点', async () => {
    const spy = okFetch()
    vi.stubGlobal('fetch', spy)
    const { result } = await mount()
    await act(async () => {
      await result.current.fetchOllamaModels('http://127.0.0.1:11434/')
    })
    expect(spy).toHaveBeenCalled()
    const url = String((spy.mock.calls.at(-1) as unknown[])[0])
    expect(url).toBe('http://127.0.0.1:11434/api/tags')
  })

  it('HTTP 非 2xx 走 Mock 降级并记录错误', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('boom', { status: 500 })))
    const { result } = await mount()
    expect(result.current.ollamaError).toContain('HTTP 500')
    expect(result.current.ollamaModels.length).toBe(6)
    expect(result.current.providers.find((p) => p.id === 'ollama')?.models.length).toBe(6)
  })

  it('网络异常同样 Mock 降级', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('network down')
    }))
    const { result } = await mount()
    expect(result.current.ollamaError).toContain('network down')
    expect(result.current.ollamaModels.length).toBeGreaterThan(0)
  })
})

describe('已配置模型 CRUD 与可用模型合并', () => {
  it('addModel 未知服务商返回 undefined；已知写入完整字段', async () => {
    const { result } = await mount()
    let created: { id: string } | undefined
    act(() => {
      created = result.current.addModel('__nope__' as never, 'm', 'k') as never
    })
    expect(created).toBeUndefined()

    act(() => {
      created = result.current.addModel('deepseek', 'deepseek-reasoner', 'sk-demo', 'https://proxy.base/v1', 'https://p.local') as never
    })
    const model = result.current.configuredModels.find((m) => m.id === created?.id)!
    expect(model.providerId).toBe('deepseek')
    expect(model.baseUrl).toBe('https://proxy.base/v1')
    expect(model.proxyUrl).toBe('https://p.local')
    expect(model.status).toBe('unchecked')
    expect(model.lastUsed).toBeNull()
  })

  it('availableModels 合并云端配置与 Ollama 在线模型并去重', async () => {
    const { result } = await mount()
    act(() => {
      result.current.addModel('zhipu', 'glm-4-flash', 'k')
      result.current.addModel('ollama', 'qwen2.5:7b', '')
    })
    const names = result.current.availableModels.map((m) => m.name)
    expect(names).toContain('glm-4-flash (智谱 AI)')
    expect(names).toContain('qwen2.5:7b (Ollama 本地部署)')
    // qwen2.5:7b 已配置 → 不再以 ollama-live- 重复出现
    expect(names).not.toContain('qwen2.5:7b')
    expect(names).toContain('llama3:8b')
  })

  it('updateModel/removeModel/testConnection 三件套', async () => {
    const { result } = await mount()
    let id = ''
    act(() => {
      id = result.current.addModel('zhipu', 'glm-4-air', 'k')!.id
    })
    act(() => {
      result.current.updateModel(id, { apiKey: 'new-key' })
    })
    expect(result.current.configuredModels[0].apiKey).toBe('new-key')

    await act(async () => {
      await result.current.testConnection(id)
    })
    expect(result.current.configuredModels[0].status).toBe('active')
    expect(result.current.configuredModels[0].lastUsed).toBeTypeOf('number')

    act(() => {
      result.current.removeModel(id)
    })
    expect(result.current.configuredModels).toHaveLength(0)
  })
})

describe('导入导出与统计', () => {
  it('exportConfig 输出可解析 JSON 且含版本号', async () => {
    const { result } = await mount()
    act(() => {
      result.current.addModel('zhipu', 'glm-4-plus', 'k')
    })
    const parsed = JSON.parse(result.current.exportConfig())
    expect(parsed.version).toBe(2)
    expect(parsed.configuredModels).toHaveLength(1)
  })

  it('importConfig 非法 JSON 返回 false', async () => {
    const { result } = await mount()
    expect(result.current.importConfig('not-json{')).toBe(false)
  })

  it('importConfig 新增缺失服务商/模型，已存在则跳过或合并且不重复', async () => {
    const { result } = await mount()
    const payload = {
      providers: [
        { id: 'ollama', label: 'Ollama 本地部署', baseUrl: 'http://localhost:11434', authType: 'none', models: [], requiresApiKey: false, isLocal: true, isBuiltin: true, description: '', category: 'local', features: [] },
        { id: 'custom-x', label: '导入网关', baseUrl: 'https://x/v1', authType: 'bearer', models: ['m'], requiresApiKey: true, isLocal: false, isBuiltin: false, isCustom: true, description: '', category: 'cloud', features: [] },
      ],
      configuredModels: [
        { id: 'cm-1', providerId: 'zhipu', providerLabel: '智谱 AI', model: 'glm-4-long', apiKey: 'k', baseUrl: 'x', createdAt: 1, lastUsed: null, status: 'unchecked' },
      ],
    }
    let ok = false
    act(() => {
      ok = result.current.importConfig(JSON.stringify(payload))
    })
    expect(ok).toBe(true)
    expect(result.current.providers.filter((p) => p.id === 'ollama')).toHaveLength(1)
    expect(result.current.providers.some((p) => p.id === 'custom-x')).toBe(true)
    expect(result.current.configuredModels.map((m) => m.id)).toContain('cm-1')

    // 再次导入同批数据：不应产生重复
    act(() => {
      result.current.importConfig(JSON.stringify(payload))
    })
    expect(result.current.configuredModels.filter((m) => m.id === 'cm-1')).toHaveLength(1)
    expect(result.current.providers.filter((p) => p.id === 'custom-x')).toHaveLength(1)
  })

  it('stats 汇总模型/服务商计数', async () => {
    const { result } = await mount()
    act(() => {
      const a = result.current.addModel('zhipu', 'glm-4-flash', 'k')!
      result.current.addModel('deepseek', 'deepseek-chat', 'k')
      result.current.updateModel(a.id, { status: 'active' })
    })
    const stats = result.current.stats
    expect(stats.total).toBe(2)
    expect(stats.active).toBe(1)
    expect(stats.providers).toBe(2)
    expect(stats.totalProviders).toBe(result.current.providers.length)
  })

  it('modal 开关', async () => {
    const { result } = await mount()
    act(() => result.current.openModal())
    expect(result.current.modalOpen).toBe(true)
    act(() => result.current.closeModal())
    expect(result.current.modalOpen).toBe(false)
  })
})
