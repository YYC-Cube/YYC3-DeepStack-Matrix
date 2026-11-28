import { beforeEach, describe, expect, it } from 'vitest'
import { getAPIConfig, setAPIConfig, validateConfigUpdates } from './api-config'

describe('api-config', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('getAPIConfig 返回默认端点配置', () => {
    const cfg = getAPIConfig()
    expect(cfg).toHaveProperty('aiBase')
    expect(typeof cfg.aiBase).toBe('string')
  })

  it('setAPIConfig 持久化并可回读', () => {
    setAPIConfig({ aiBase: 'https://api.example.com/v1' })
    expect(getAPIConfig().aiBase).toBe('https://api.example.com/v1')
    localStorage.removeItem('yyc3_api_config')
  })

  it('validateConfigUpdates 校验非法 URL', () => {
    const r = validateConfigUpdates({ aiBase: 'not-a-url' })
    expect(r.success).toBe(false)
    expect(r.errors.length).toBeGreaterThan(0)
  })
})
