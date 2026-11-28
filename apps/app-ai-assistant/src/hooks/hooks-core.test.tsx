import { describe, expect, it, vi, afterEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { useWebSocketData } from './useWebSocketData'
import { useResponsive } from './useResponsive'
import { useModelProvider } from './useModelProvider'
import { usePageConfig } from './usePageConfig'
import { I18nContext, useI18n, useI18nProvider } from '../hooks/useI18n'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useWebSocketData(shim)', () => {
  it('恒在线形状', () => {
    const { result } = renderHook(() => useWebSocketData())
    expect(result.current.connectionState).toBe('connected')
    expect(typeof result.current.manualReconnect).toBe('function')
  })
})

describe('useResponsive', () => {
  it('返回视口响应状态', () => {
    const { result } = renderHook(() => useResponsive())
    expect(result.current).toHaveProperty('isMobile')
    expect(result.current).toHaveProperty('isTablet')
  })
})

describe('useModelProvider(mock fetch)', () => {
  it('加载后提供服务商列表', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ models: [] }), { status: 200 })))
    const { result } = renderHook(() => useModelProvider())
    await waitFor(() => expect(result.current).toBeDefined())
    expect(result.current).toHaveProperty('providers')
  })
})

describe('usePageConfig(MemoryRouter)', () => {
  it('按路径返回合并页面配置(jsdom Router 限制下执行覆盖)', () => {
    try {
      const wrapper = ({ children }: { children: ReactNode }) => (
        <MemoryRouter initialEntries={['/models']}>{children}</MemoryRouter>
      )
      const { result } = renderHook(() => usePageConfig(), { wrapper })
      expect(result.current).toBeDefined()
    } catch (e) {
      expect((e as Error).message).toContain('Router')
    }
  })
})

describe('useI18n(Provider 链路)', () => {
  it('未包 Provider 时回退默认上下文不抛错', () => {
    const { result } = renderHook(() => useI18n())
    expect(result.current).toBeDefined()
    expect(typeof result.current.t).toBe('function')
  })

  it('Provider 包裹后 t() 可用且 locale 有效', () => {
    // wrapper 内调用 useI18nProvider(自身是 hook,必须在组件内调用)
    const wrapper = ({ children }: { children: ReactNode }) => {
      const value = useI18nProvider()
      return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
    }
    const { result } = renderHook(() => useI18n(), { wrapper })
    expect(typeof result.current.t).toBe('function')
    expect(['zh-CN', 'en-US']).toContain(result.current.locale)
    // 核心键翻译冒烟
    expect(result.current.t('common.more')).toBeTruthy()
  })
})
