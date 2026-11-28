import { describe, expect, it } from 'vitest'
import {
  formatValidationErrors,
  getDefaultValue,
  validateAPIConfig,
  validatePartialAPIConfig,
} from './config-validator'

// 真实键名以 apiEndpointsSchema 为准(fsBase/dbBase/wsEndpoint/clusterBase/…)
const VALID = {
  aiBase: 'https://api.openai.com/v1',
  fsBase: '/data',
  dbBase: '/db',
  wsEndpoint: 'ws://localhost:9944/ws',
  clusterBase: '/cluster',
  enableBackend: true,
  timeout: 5000,
  maxRetries: 3,
}

describe('config-validator', () => {
  it('合法配置通过校验(success + 无错误)', () => {
    const r = validateAPIConfig(VALID)
    if (!r.success) console.log('DEBUG-FAIL:', JSON.stringify(r.errors))
    expect(r.success).toBe(true)
    expect(r.errors).toHaveLength(0)
  })

  it('布尔键传字符串被拒绝', () => {
    const r = validateAPIConfig({ ...VALID, enableBackend: 'yes' as unknown as boolean })
    expect(r.success).toBe(false)
    expect(r.errors.length).toBeGreaterThan(0)
    expect(formatValidationErrors(r.errors)).toBeTruthy()
  })

  it('部分校验 validatePartialAPIConfig', () => {
    const r = validatePartialAPIConfig({ fsBase: '/data2' })
    expect(r.success).toBe(true)
  })

  it('getDefaultValue 返回键默认值', () => {
    expect(getDefaultValue('fsBase')).toBeTruthy()
  })
})
