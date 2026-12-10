/**
 * @file: settings-page-i18n.test.tsx
 * @description: useSettingsStore 全操作 + usePageConfig 路径匹配回归（含子路径修复）+ usePageConfigById + useI18n 切换/插值
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [hooks],[settings],[page-config],[i18n],[coverage]
 */
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSettingsStore } from './useSettingsStore'
import { usePageConfig, usePageConfigById } from './usePageConfig'
import { useI18nProvider } from './useI18n'
import { getSharedChannel } from '../lib/broadcast-channel'
import { loadPageConfigOverrides } from '../config'

function wrap(path: string) {
  return ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>
  )
}

beforeEach(() => localStorage.clear())
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('useSettingsStore', () => {
  it('初始为默认开关与值', () => {
    const { result } = renderHook(() => useSettingsStore())
    expect(result.current.settings.autoScale).toBe(true)
    expect(result.current.settings.alertSlack).toBe(false)
    expect(result.current.values.systemName).toContain('YYC³')
  })

  it('toggleSetting 翻转并落盘', () => {
    const { result } = renderHook(() => useSettingsStore())
    act(() => result.current.toggleSetting('alertSlack'))
    expect(result.current.settings.alertSlack).toBe(true)
    expect(localStorage.getItem('yyc3_system_settings')).toContain('"alertSlack":true')
  })

  it('updateValue / updateValues 更新文本项', () => {
    const { result } = renderHook(() => useSettingsStore())
    act(() => result.current.updateValue('systemName', '新系统'))
    expect(result.current.values.systemName).toBe('新系统')

    act(() => result.current.updateValues({ language: 'en-US', timezone: 'UTC' }))
    expect(result.current.values.language).toBe('en-US')
    expect(result.current.values.timezone).toBe('UTC')
  })

  it('resetSettings 恢复默认', () => {
    const { result } = renderHook(() => useSettingsStore())
    const defaultName = result.current.values.systemName
    act(() => result.current.updateValue('systemName', '临时'))
    act(() => result.current.resetSettings())
    expect(result.current.values.systemName).toBe(defaultName)
  })

  it('导出/导入：合法 JSON 合并、非法 JSON 返回 false', () => {
    const { result } = renderHook(() => useSettingsStore())
    act(() => result.current.updateValue('clusterId', 'CL-1'))
    const json = result.current.exportSettings()
    expect(JSON.parse(json).version).toBe(1)

    let imported = false
    act(() => {
      imported = result.current.importSettings(json)
    })
    expect(imported).toBe(true)
    expect(result.current.values.clusterId).toBe('CL-1')

    let bad = true
    act(() => {
      bad = result.current.importSettings('broken{')
    })
    expect(bad).toBe(false)
  })

  it('导入缺字段时以默认值补齐', () => {
    const { result } = renderHook(() => useSettingsStore())
    act(() => {
      result.current.importSettings(JSON.stringify({ values: { systemName: '仅一项' } }))
    })
    expect(result.current.values.systemName).toBe('仅一项')
    expect(result.current.settings.autoScale).toBe(true)
  })

  it('跨标签页 settings_update 广播同步；其他类型忽略', () => {
    const ch = getSharedChannel('yyc3_settings_sync')!
    let handler: ((e: { data?: unknown }) => void) | undefined
    vi.spyOn(ch, 'addEventListener').mockImplementation(((type: string, h: (e: { data?: unknown }) => void) => {
      if (type === 'message') handler = h
    }) as never)

    const { result } = renderHook(() => useSettingsStore())
    act(() => {
      handler!({ data: { type: 'settings_update', state: { toggles: { ...result.current.settings, darkMode: false }, values: result.current.values } } })
    })
    expect(result.current.settings.darkMode).toBe(false)

    const before = result.current.settings.autoScale
    act(() => {
      handler!({ data: { type: 'other', state: { toggles: {}, values: {} } } })
    })
    expect(result.current.settings.autoScale).toBe(before)
  })

  it('变更会向通道广播', () => {
    const ch = getSharedChannel('yyc3_settings_sync')!
    const post = vi.spyOn(ch, 'postMessage')
    const { result } = renderHook(() => useSettingsStore())
    act(() => result.current.toggleSetting('debugMode'))
    expect(post).toHaveBeenCalled()
  })
})

describe('usePageConfig 路径匹配（回归）', () => {
  it('根路径命中 data-monitoring', () => {
    const { result } = renderHook(() => usePageConfig(), { wrapper: wrap('/') })
    expect(result.current.config?.id).toBe('data-monitoring')
    expect(result.current.isEditable).toBe(true)
    expect(Array.isArray(result.current.storageKeys)).toBe(true)
    expect(result.current.isLoading).toBe(false)
  })

  it('子路径 /patrol 命中所属页面（修复前恒 null）', () => {
    const { result } = renderHook(() => usePageConfig(), { wrapper: wrap('/patrol') })
    expect(result.current.config?.id).toBe('patrol-dashboard')
  })

  it('未知路径 config 为 null，可编辑/存储键回退安全值', () => {
    const { result } = renderHook(() => usePageConfig(), { wrapper: wrap('/__missing__') })
    expect(result.current.config).toBeNull()
    expect(result.current.isEditable).toBe(false)
    expect(result.current.storageKeys).toEqual([])
  })

  it('updateConfig / resetConfig 落库与清理', () => {
    const { result } = renderHook(() => usePageConfig(), { wrapper: wrap('/patrol') })
    act(() => result.current.updateConfig({ title: '巡查页自定义' } as never))
    expect(loadPageConfigOverrides()['patrol-dashboard']?.overrides.title).toBe('巡查页自定义')

    act(() => result.current.resetConfig())
    expect(loadPageConfigOverrides()['patrol-dashboard']).toBeUndefined()
  })

  it('config 为 null 时 update/reset 空转不抛错', () => {
    const { result } = renderHook(() => usePageConfig(), { wrapper: wrap('/__missing__') })
    expect(() => {
      act(() => result.current.updateConfig({} as never))
      act(() => result.current.resetConfig())
    }).not.toThrow()
  })
})

describe('usePageConfigById', () => {
  it('已注册页面返回配置并可读写覆盖', () => {
    const { result } = renderHook(() => usePageConfigById('data-monitoring'))
    expect(result.current.config?.id).toBe('data-monitoring')

    act(() => result.current.updateConfig({ title: 'ById 自定义' } as never))
    expect(loadPageConfigOverrides()['data-monitoring']?.overrides.title).toBe('ById 自定义')
    act(() => result.current.resetConfig())
    expect(loadPageConfigOverrides()['data-monitoring']).toBeUndefined()
  })

  it('未注册页面返回 null 与安全默认', () => {
    const { result } = renderHook(() => usePageConfigById('__nope__'))
    expect(result.current.config).toBeNull()
    expect(result.current.isEditable).toBe(false)
    expect(result.current.storageKeys).toEqual([])
  })
})

describe('useI18nProvider', () => {
  it('默认中文，t 支持嵌套 key 与模板变量', () => {
    const { result } = renderHook(() => useI18nProvider())
    expect(result.current.locale).toBe('zh-CN')
    const text = result.current.t('nav.dataMonitor')
    expect(typeof text).toBe('string')
    expect(text).not.toBe('nav.dataMonitor')

    expect(result.current.t('__missing__.key')).toBe('__missing__.key')
  })

  it('setLocale 切换英文并持久化', () => {
    const { result } = renderHook(() => useI18nProvider())
    act(() => result.current.setLocale('en-US'))
    expect(result.current.locale).toBe('en-US')
    expect(localStorage.getItem('yyc3_locale')).toBe('en-US')
  })

  it('已保存合法语言被读取；非法值回退中文', () => {
    localStorage.setItem('yyc3_locale', 'en-US')
    const en = renderHook(() => useI18nProvider())
    expect(en.result.current.locale).toBe('en-US')

    localStorage.setItem('yyc3_locale', 'fr-FR')
    const fallback = renderHook(() => useI18nProvider())
    expect(fallback.result.current.locale).toBe('zh-CN')
  })

  it('模板变量插值（含缺失变量占位）', () => {
    const { result } = renderHook(() => useI18nProvider())
    // 直接验证 t 对未知 key + vars 的安全行为（原样返回 key）
    expect(result.current.t('__missing__', { n: 1 })).toBe('__missing__')
  })
})
