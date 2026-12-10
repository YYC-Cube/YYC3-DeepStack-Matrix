/**
 * @file: config-env-bus-branches.test.ts
 * @description: 配置与事件总线分支矩阵 — config-validator / api-config(模块重载/校验/广播) / env-config / ollama-url / MusicEventBus 调试模式
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [lib],[config],[branches]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  formatValidationErrors,
  getDefaultValue,
  sanitizeAPIConfig,
  validateAPIConfig,
  validatePartialAPIConfig,
} from './config-validator'
import musicEventBus from './MusicEventBus'

const VALID = {
  fsBase: '/api/fs',
  dbBase: 'http://localhost:3000/api/db',
  wsEndpoint: 'ws://localhost:3113/ws',
  aiBase: 'https://api.openai.com/v1',
  clusterBase: '/api/cluster',
  enableBackend: false,
  timeout: 15000,
  maxRetries: 2,
}

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('config-validator', () => {
  it('完整合法配置通过', () => {
    const r = validateAPIConfig(VALID)
    expect(r.success).toBe(true)
    expect(r.data?.timeout).toBe(15000)
    expect(r.errors).toEqual([])
  })

  it('非法配置返回字段/错误码/建议映射', () => {
    const r = validateAPIConfig({ ...VALID, timeout: 10, wsEndpoint: 'http://x', maxRetries: 'x' })
    expect(r.success).toBe(false)
    const fields = r.errors.map((e) => e.field)
    expect(fields).toContain('timeout')
    expect(fields).toContain('wsEndpoint')
    expect(fields).toContain('maxRetries')
    const timeoutErr = r.errors.find((e) => e.field === 'timeout')!
    expect(timeoutErr.code).toBe('VALUE_TOO_SMALL')
    expect(timeoutErr.suggestion).toContain('建议范围')
    expect(r.errors.find((e) => e.field === 'maxRetries')?.code).toBe('TYPE_ERROR')
  })

  it('partial 校验：合法子集/非法子集', () => {
    expect(validatePartialAPIConfig({ timeout: 5000 }).success).toBe(true)
    const bad = validatePartialAPIConfig({ timeout: 999999 })
    expect(bad.success).toBe(false)
    expect(bad.errors[0].code).toBe('VALUE_TOO_BIG')
  })

  it('formatValidationErrors 空/有建议/无建议', () => {
    expect(formatValidationErrors([])).toBe('配置验证通过')
    const withSuggestion = formatValidationErrors([{ field: 'timeout', message: '太小', code: 'X', suggestion: '增大' }])
    expect(withSuggestion).toContain('💡 建议: 增大')
    const noSuggestion = formatValidationErrors([{ field: 'x', message: 'm', code: 'X' }])
    expect(noSuggestion).not.toContain('💡')
  })

  it('getDefaultValue 与 sanitizeAPIConfig 过滤非白名单/非原始值', () => {
    expect(getDefaultValue('timeout')).toBe(15000)
    expect(getDefaultValue('maxRetries')).toBe(2)
    const sanitized = sanitizeAPIConfig({
      timeout: 3000,
      fsBase: '/api/fs',
      hack: 'x',
      dbBase: { nested: true },
      enableBackend: true,
    })
    expect(sanitized).toEqual({ timeout: 3000, fsBase: '/api/fs', enableBackend: true })
  })
})

describe('api-config 模块加载分支', () => {
  async function freshImport() {
    vi.resetModules()
    return import('./api-config')
  }

  it('无存量 → 默认配置', async () => {
    const mod = await freshImport()
    expect(mod.getAPIConfig().timeout).toBe(15000)
  })

  it('存量合法 → 合并生效', async () => {
    localStorage.setItem('yyc3_api_endpoints', JSON.stringify({ timeout: 20000 }))
    const mod = await freshImport()
    expect(mod.getAPIConfig().timeout).toBe(20000)
    expect(mod.getAPIConfig().fsBase).toBe('/api/fs')
  })

  it('存量校验失败 → 回落默认并告警', async () => {
    localStorage.setItem('yyc3_api_endpoints', JSON.stringify({ timeout: 1 }))
    const mod = await freshImport()
    expect(mod.getAPIConfig().timeout).toBe(15000)
    expect(console.warn).toHaveBeenCalled()
  })

  it('存量坏 JSON → 回落默认并告警', async () => {
    localStorage.setItem('yyc3_api_endpoints', 'broken{')
    const mod = await freshImport()
    expect(mod.getAPIConfig().fsBase).toBe('/api/fs')
    expect(console.warn).toHaveBeenCalled()
  })
})

describe('api-config 更新/校验/监听', () => {
  async function freshImport() {
    vi.resetModules()
    return import('./api-config')
  }

  it('合法更新写入并通知监听器', async () => {
    const mod = await freshImport()
    const seen: number[] = []
    const off = mod.onAPIConfigChange((c) => seen.push(c.timeout))
    const next = mod.setAPIConfig({ timeout: 20000 })
    expect(next.timeout).toBe(20000)
    expect(seen).toContain(20000)
    expect(localStorage.getItem('yyc3_api_endpoints')).toContain('20000')
    off()
  })

  it('非法更新（非 silent）拒绝并记录错误，返回旧配置', async () => {
    const mod = await freshImport()
    const before = mod.getAPIConfig().timeout
    const after = mod.setAPIConfig({ timeout: 1 })
    expect(after.timeout).toBe(before)
    expect(console.warn).toHaveBeenCalled()
  })

  it('非法更新（silent）静默拒绝', async () => {
    const mod = await freshImport()
    vi.mocked(console.warn).mockClear()
    const after = mod.setAPIConfig({ timeout: 1 }, { silent: true })
    expect(after.timeout).toBe(15000)
    expect(console.warn).not.toHaveBeenCalled()
  })

  it('skipValidation 允许非法值直接落库', async () => {
    const mod = await freshImport()
    const after = mod.setAPIConfig({ timeout: 1 }, { skipValidation: true })
    expect(after.timeout).toBe(1)
  })

  it('无可 sanitize 字段时跳过校验直接合并（空更新）', async () => {
    const mod = await freshImport()
    const after = mod.setAPIConfig({ unknownField: 1 } as never)
    expect(after.timeout).toBe(15000)
  })

  it('监听器抛错被隔离', async () => {
    const mod = await freshImport()
    const off = mod.onAPIConfigChange(() => {
      throw new Error('listener boom')
    })
    expect(() => mod.setAPIConfig({ timeout: 16000 })).not.toThrow()
    off()
  })

  it('resetAPIConfig 恢复默认并通知', async () => {
    const mod = await freshImport()
    mod.setAPIConfig({ timeout: 20000 })
    const seen: number[] = []
    const off = mod.onAPIConfigChange((c) => seen.push(c.timeout))
    const reset = mod.resetAPIConfig()
    expect(reset.timeout).toBe(15000)
    expect(seen).toContain(15000)
    off()
  })

  it('setAPIConfigWithValidation 成功与失败双分支', async () => {
    const mod = await freshImport()
    const ok = mod.setAPIConfigWithValidation({ timeout: 30000 })
    expect(ok.validation.success).toBe(true)
    expect(ok.config.timeout).toBe(30000)

    const bad = mod.setAPIConfigWithValidation({ timeout: -1 })
    expect(bad.validation.success).toBe(false)
    expect(bad.config.timeout).toBe(30000)
  })

  it('validateConfigUpdates 只校验不落库', async () => {
    const mod = await freshImport()
    expect(mod.validateConfigUpdates({ timeout: 5000 }).success).toBe(true)
    expect(mod.getAPIConfig().timeout).toBe(15000)
  })

  it('广播通道：合法配置生效、非法配置忽略、退订后不再响应', async () => {
    const mod = await freshImport()
    const { getSharedChannel } = await import('./broadcast-channel')
    const ch = getSharedChannel('yyc3_api_config')!

    // Node BroadcastChannel 的 dispatchEvent 只接受自身 Event 实现，
    // 这里截获注册的 message handler 直接投递（等价于收到广播）
    let handler: ((e: { data?: unknown }) => void) | undefined
    vi.spyOn(ch, 'addEventListener').mockImplementation(((type: string, h: (e: { data?: unknown }) => void) => {
      if (type === 'message') handler = h
    }) as never)

    const seen: number[] = []
    const off = mod.onAPIConfigChange((c) => seen.push(c.timeout))

    handler!({ data: { type: 'config_update', config: { ...VALID, timeout: 21000 } } })
    expect(seen).toContain(21000)

    vi.mocked(console.warn).mockClear()
    handler!({ data: { type: 'config_update', config: { timeout: 1 } } })
    expect(console.warn).toHaveBeenCalled()

    // 非 config_update 广播直接忽略
    const before = seen.length
    handler!({ data: { type: 'other' } })
    expect(seen.length).toBe(before)

    off()
    const count = seen.length
    mod.setAPIConfig({ timeout: 23000 })
    expect(seen.length).toBe(count)
  })
})

describe('env-config 环境变量与持久化', () => {
  it('VITE_YYC3_* 覆盖默认值，布尔值按字符串解析', async () => {
    vi.stubEnv('VITE_YYC3_SYSTEM_NAME', 'DeepStack')
    vi.stubEnv('VITE_YYC3_API_BASE_URL', 'https://api.example.com')
    vi.stubEnv('VITE_YYC3_WS_ENDPOINT', 'wss://ws.example.com/ws')
    vi.stubEnv('VITE_YYC3_OLLAMA_BASE_URL', 'http://ollama.local:11434')
    vi.stubEnv('VITE_YYC3_OLLAMA_PROXY_PATH', '/proxy/ollama')
    vi.stubEnv('VITE_YYC3_CLUSTER_ID', 'cluster-x')
    vi.stubEnv('VITE_YYC3_STORAGE_PREFIX', 'dsx')
    vi.stubEnv('VITE_YYC3_ENABLE_MOCK', 'true')
    vi.stubEnv('VITE_YYC3_ENABLE_DEBUG', 'false')
    vi.stubEnv('VITE_YYC3_SYSTEM_VERSION', '9.9.9')

    vi.resetModules()
    const mod = await import('./env-config')
    const cfg = mod.getEnvConfig()
    expect(cfg.SYSTEM_NAME).toBe('DeepStack')
    expect(cfg.API_BASE_URL).toBe('https://api.example.com')
    expect(cfg.WS_ENDPOINT).toBe('wss://ws.example.com/ws')
    expect(cfg.OLLAMA_BASE_URL).toBe('http://ollama.local:11434')
    expect(cfg.OLLAMA_PROXY_PATH).toBe('/proxy/ollama')
    expect(cfg.CLUSTER_ID).toBe('cluster-x')
    expect(cfg.STORAGE_PREFIX).toBe('dsx')
    expect(cfg.ENABLE_MOCK_MODE).toBe(true)
    expect(cfg.ENABLE_DEBUG).toBe(false)
    expect(cfg.SYSTEM_VERSION).toBe('9.9.9')
    expect(mod.env('SYSTEM_NAME')).toBe('DeepStack')
  })

  it('setEnvConfig 持久化，重置后回到默认', async () => {
    vi.resetModules()
    const mod = await import('./env-config')
    const defaultName = mod.env('SYSTEM_NAME')

    mod.setEnvConfig({ SYSTEM_NAME: '自定义系统' })
    expect(mod.env('SYSTEM_NAME')).toBe('自定义系统')
    expect(localStorage.getItem('yyc3_env_config')).toContain('自定义系统')

    const reset = mod.resetEnvConfig()
    expect(reset.SYSTEM_NAME).toBe(defaultName === '自定义系统' ? reset.SYSTEM_NAME : defaultName)
    expect(localStorage.getItem('yyc3_env_config')).toBeNull()
  })

  it('导出/导入：合法与非法 JSON', async () => {
    vi.resetModules()
    const mod = await import('./env-config')
    mod.setEnvConfig({ SYSTEM_NAME: '导出系统' })
    const json = mod.exportEnvConfig()
    expect(JSON.parse(json)._type).toBe('env-config')

    expect(mod.importEnvConfig(json)).toBe(true)
    expect(mod.env('SYSTEM_NAME')).toBe('导出系统')
    expect(mod.importEnvConfig('broken{')).toBe(false)
  })
})

describe('ollama-url 本地/远程路由', () => {
  it('本地主机走同源代理', async () => {
    const mod = await import('./ollama-url')
    expect(mod.isLocalDeployment()).toBe(true)
    expect(mod.shouldUseProxy()).toBe(true)
    expect(mod.getOllamaChatUrl()).toMatch(/\/chat$/)
    expect(mod.getOllamaTagsUrl()).toMatch(/\/tags$/)
    expect(mod.getOllamaUrl('/show')).toMatch(/\/show$/)
    expect(mod.getOllamaEndpointInfo().mode).toBe('proxy')
  })

  it('远程主机走直连基址', async () => {
    vi.stubGlobal('window', { location: { hostname: 'app.yyc3.example' } })
    const mod = await import('./ollama-url')
    expect(mod.isLocalDeployment()).toBe(false)
    expect(mod.shouldUseProxy()).toBe(false)
    expect(mod.getOllamaChatUrl()).toContain('http')
    expect(mod.getOllamaEndpointInfo().mode).toBe('direct')
  })

  it('192.168/10./172. 内网段均视为本地部署', async () => {
    for (const hostname of ['192.168.3.45', '10.0.0.7', '172.16.1.1']) {
      vi.stubGlobal('window', { location: { hostname } })
      vi.resetModules()
      const mod = await import('./ollama-url')
      expect(mod.isLocalDeployment()).toBe(true)
    }
  })
})

describe('MusicEventBus 调试模式与历史', () => {
  it('setDebugMode 打开后订阅/退订/发送均打日志', () => {
    musicEventBus.setDebugMode(true)
    const off = musicEventBus.subscribe('music:command', vi.fn())
    musicEventBus.emitCommand('play', 'ui')
    off()
    expect(console.log).toHaveBeenCalled()
    musicEventBus.setDebugMode(false)
  })

  it('监听器抛错被隔离（console.error）', () => {
    const off = musicEventBus.subscribe('music:error', () => {
      throw new Error('bus listener boom')
    })
    expect(() => musicEventBus.emitError('boom', 'E1')).not.toThrow()
    expect(console.error).toHaveBeenCalled()
    off()
  })

  it('历史上限 100 条滚动裁剪，clearHistory 清空', () => {
    musicEventBus.clearHistory()
    for (let i = 0; i < 105; i++) {
      musicEventBus.emitCommand('play', 'ui')
    }
    expect(musicEventBus.getHistory().length).toBeLessThanOrEqual(100)
    musicEventBus.clearHistory()
    expect(musicEventBus.getHistory()).toEqual([])
  })
})
