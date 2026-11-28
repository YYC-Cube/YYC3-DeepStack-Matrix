import { beforeEach, describe, expect, it } from 'vitest'
import { env, exportEnvConfig, getEnvConfig, importEnvConfig, resetEnvConfig, setEnvConfig } from './env-config'
import { generateWsUrl, loadNetworkConfig, resetNetworkConfig, saveNetworkConfig } from './network-utils'
import { getOllamaChatUrl, getOllamaEndpointInfo, getOllamaTagsUrl, getOllamaUrl, isLocalDeployment, shouldUseProxy } from './ollama-url'

describe('env-config', () => {
  beforeEach(() => resetEnvConfig())

  it('env 读取默认值', () => {
    expect(env('API_BASE_URL')).toBeTruthy()
  })

  it('getEnvConfig/setEnvConfig 读写一致', () => {
    setEnvConfig({ SYSTEM_NAME: '测试系统' })
    expect(getEnvConfig().SYSTEM_NAME).toBe('测试系统')
  })

  it('importEnvConfig 非法 JSON 返回 false', () => {
    expect(importEnvConfig('{broken')).toBe(false)
  })

  it('exportEnvConfig 返回 JSON 字符串', () => {
    expect(() => JSON.parse(exportEnvConfig())).not.toThrow()
  })
})

describe('network-utils', () => {
  it('generateWsUrl 拼 ws 地址', () => {
    expect(generateWsUrl('192.168.3.45', '9944')).toContain('192.168.3.45:9944')
    expect(generateWsUrl('192.168.3.45', '9944')).toMatch(/^wss?:\/\//)
  })

  it('load/save/reset 网络配置(localStorage)', () => {
    const cfg = loadNetworkConfig()
    saveNetworkConfig({ ...cfg })
    resetNetworkConfig()
    expect(loadNetworkConfig()).toBeDefined()
  })
})

describe('ollama-url', () => {
  it('getOllamaTagsUrl 以 tags 子路径收尾(自洽断言,随环境配置走)', () => {
    expect(getOllamaTagsUrl()).toContain('/tags')
    expect(getOllamaChatUrl()).toContain('/chat')
  })

  it('getOllamaUrl 拼子路径', () => {
    expect(getOllamaUrl('/api/chat')).toContain('/api/chat')
  })

  it('getOllamaChatUrl 指向 chat 端点', () => {
    expect(getOllamaChatUrl()).toContain('chat')
  })

  it('getOllamaEndpointInfo 返回端点信息', () => {
    const info = getOllamaEndpointInfo()
    expect(info).toBeTruthy()
  })

  it('isLocalDeployment/shouldUseProxy 返回布尔', () => {
    expect(typeof isLocalDeployment()).toBe('boolean')
    expect(typeof shouldUseProxy()).toBe('boolean')
  })
})
