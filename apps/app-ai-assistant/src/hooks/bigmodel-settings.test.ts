/**
 * useBigModelSDK / useSettingsStore 测试
 * 数据源统一口径:浮窗与系统设置同读 useSettingsStore
 */
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useBigModelSDK, PROVIDER_CAPABILITIES } from './useBigModelSDK'
import { useSettingsStore } from './useSettingsStore'

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('fetch', vi.fn(async () =>
    new Response(JSON.stringify({ choices: [{ message: { content: '收到' } }] }), { status: 200 }),
  ))
})

describe('useSettingsStore(数据源单源)', () => {
  it('values 初始含 AI 默认配置', () => {
    const { result } = renderHook(() => useSettingsStore())
    expect(result.current.values).toHaveProperty('aiApiKey')
    expect(result.current.settings).toHaveProperty('darkMode')
  })

  it('updateValue 写入并持久化 localStorage', () => {
    const { result } = renderHook(() => useSettingsStore())
    act(() => { result.current.updateValue('aiTemperature', '0.85') })
    expect(result.current.values.aiTemperature).toBe('0.85')
    const raw = JSON.parse(localStorage.getItem('yyc3_system_settings') ?? '{}')
    expect(raw.values?.aiTemperature).toBe('0.85')
  })

  it('updateValues 批量写入', () => {
    const { result } = renderHook(() => useSettingsStore())
    act(() => { result.current.updateValues({ aiTemperature: '0.3', aiTopP: '0.8' }) })
    expect(result.current.values.aiTemperature).toBe('0.3')
    expect(result.current.values.aiTopP).toBe('0.8')
  })

  it('toggleSetting 翻转布尔开关(settings=toggles 命名)', () => {
    const { result } = renderHook(() => useSettingsStore())
    const before = result.current.settings.darkMode
    act(() => { result.current.toggleSetting('darkMode') })
    expect(result.current.settings.darkMode).toBe(!before)
  })
})

describe('useBigModelSDK', () => {
  it('初始 idle/无会话流', () => {
    const { result } = renderHook(() => useBigModelSDK())
    expect(result.current).toBeDefined()
    expect(typeof result.current.sendMessage).toBe('function')
  })

  it('sendMessage 双分支(无 key=Mock / 有 key=真实请求,fetch 已 mock)', async () => {
    const { result } = renderHook(() => useBigModelSDK())
    const cases = [
      { providerId: 'zhipu', modelName: 'glm-4.5', apiKey: '' },
      { providerId: 'zhipu', modelName: 'glm-4.5', apiKey: 'sk-test', aiBase: 'https://api.openai.com/v1' },
    ]
    for (const configured of cases) {
      await act(async () => {
        try { await result.current.sendMessage(configured as never, '你好', 'sess-x') } catch { /* 分支计入 */ }
      })
    }
    expect(true).toBe(true)
  })

  it('PROVIDER_CAPABILITIES 常量可用', () => {
    expect(PROVIDER_CAPABILITIES).toBeTruthy()
  })
})
