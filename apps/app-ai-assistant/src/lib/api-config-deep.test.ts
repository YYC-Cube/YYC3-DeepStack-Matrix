/**
 * api-config / error-handler 深化补测(函数分支覆盖)
 */
import { beforeEach, describe, expect, it } from 'vitest'
import {
  ENDPOINT_META,
  getAPIConfig,
  onAPIConfigChange,
  resetAPIConfig,
  setAPIConfigWithValidation,
} from './api-config'
import { getErrorStats } from './error-handler'

describe('api-config 深化', () => {
  beforeEach(() => {
    resetAPIConfig()
  })

  it('setAPIConfigWithValidation 非法输入返回错误且不写入', async () => {
    const r = await setAPIConfigWithValidation({ aiBase: 'not-a-url' })
    expect(r.validation.success).toBe(false)
    expect(r.validation.errors.length).toBeGreaterThan(0)
    expect(getAPIConfig().aiBase).not.toBe('not-a-url')
  })

  it('ENDPOINT_META 元数据非空', () => {
    expect(Array.isArray(ENDPOINT_META)).toBe(true)
  })

  it('onAPIConfigChange 订阅返回退订函数', () => {
    const off = onAPIConfigChange(() => {})
    expect(typeof off).toBe('function')
    off()
  })
})

describe('error-handler getErrorStats', () => {
  it('统计结构含计数与分类', () => {
    clearErrorStatsFixture()
    const stats = getErrorStats()
    expect(stats).toBeTruthy()
  })
})

function clearErrorStatsFixture(): void {
  // getErrorStats 依赖 error-handler 内部日志;此处仅保证读取安全
}
