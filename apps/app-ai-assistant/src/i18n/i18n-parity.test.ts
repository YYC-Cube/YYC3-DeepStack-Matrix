/**
 * i18n 双语键齐性测试:zh-CN 与 en-US 结构必须完全镜像(防止单侧漏键)
 */
import { describe, expect, it } from 'vitest'
import zhCN from './zh-CN'
import enUS from './en-US'

type Dict = Record<string, unknown>

function flatten(obj: Dict, prefix = ''): Set<string> {
  const keys = new Set<string>()
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object') for (const sub of flatten(v as Dict, path)) keys.add(sub)
    else keys.add(path)
  }
  return keys
}

describe('i18n 双语键齐性', () => {
  const zhKeys = flatten(zhCN as Dict)
  const enKeys = flatten(enUS as Dict)

  it('zh-CN 有键则 en-US 必有(防单侧漏译)', () => {
    const missing = [...zhKeys].filter(k => !enKeys.has(k))
    expect(missing).toEqual([])
  })

  it('en-US 有键则 zh-CN 必有(防反向漏键)', () => {
    const missing = [...enKeys].filter(k => !zhKeys.has(k))
    expect(missing).toEqual([])
  })

  it('核心导航键存在(浮窗/底栏依赖)', () => {
    for (const k of ['bottomNav.models', 'bottomNav.systemSettings', 'nav.configCenter', 'nav.aiDecision']) {
      expect(zhKeys.has(k)).toBe(true)
    }
  })
})
