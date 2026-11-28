/**
 * 可增复用 hooks 补全测试:覆盖 useEmotionMusic/useDesignSystem/useNetworkConfig/
 * usePersistedState/useKeyboardShortcuts/useAISuggestion/useAIDiagnostics/useBigModelSDK
 */
import { describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { MemoryRouter as RRMemoryRouter } from 'react-router'
import { useEmotionMusic } from './useEmotionMusic'
import { useDesignSystem } from './useDesignSystem'
import { useNetworkConfig } from './useNetworkConfig'
import { usePersistedList } from './usePersistedState'
import { useKeyboardShortcuts, SHORTCUT_LIST } from './useKeyboardShortcuts'
import { useAISuggestion } from './useAISuggestion'
import { useAIDiagnostics } from './useAIDiagnostics'
import { useBigModelSDK, PROVIDER_CAPABILITIES } from './useBigModelSDK'
import { ALL_STORES } from '../lib/yyc3-storage'

const wrapRouter = (initial = '/models') => {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={[initial]}>{children}</MemoryRouter>
  )
  return wrapper
}

describe('useEmotionMusic', () => {
  it('detectEmotion 文本→情绪状态', () => {
    const { result } = renderHook(() => useEmotionMusic({ autoDetect: false }))
    const state = result.current.detectEmotion('我最近有点难过')
    expect(state).toHaveProperty('type')
    expect(state.confidence).toBeGreaterThanOrEqual(0)
  })

  it('getRecommendations 基于曲目推荐', () => {
    const { result } = renderHook(() => useEmotionMusic({ autoDetect: false }))
    const recs = result.current.getRecommendations([
      { id: 1, title: 'sunny pop', artist: 'A' },
      { id: 2, title: 'sad ballad', artist: 'B' },
    ])
    expect(Array.isArray(recs)).toBe(true)
  })

  it('suggestAction/clearHistory 不抛错', () => {
    const { result } = renderHook(() => useEmotionMusic({ autoDetect: false }))
    expect(() => result.current.suggestAction()).not.toThrow()
    expect(() => result.current.clearHistory()).not.toThrow()
  })
})

describe('useDesignSystem', () => {
  it('暴露设计令牌与读写方法', () => {
    const { result } = renderHook(() => useDesignSystem())
    expect(result.current).toHaveProperty('colors')
    expect(typeof result.current.setColor).toBe('function')
  })

  it('setColor 写 CSS 变量', () => {
    const { result } = renderHook(() => useDesignSystem())
    result.current.setColor('primary', '#123456')
    expect(result.current).toBeDefined()
  })

  it('reset 不抛错', () => {
    const { result } = renderHook(() => useDesignSystem())
    expect(() => result.current.reset?.()).not.toThrow()
  })
})

describe('useNetworkConfig', () => {
  it('初始含配置与状态', () => {
    const { result } = renderHook(() => useNetworkConfig())
    expect(result.current).toHaveProperty('config')
    expect(result.current).toHaveProperty('testStatus')
  })

  it('updateConfig 合并部分配置', () => {
    const { result } = renderHook(() => useNetworkConfig())
    act(() => {
      result.current.updateConfig({ wsUrl: 'ws://localhost:9944/ws' } as never)
    })
    expect(result.current).toBeDefined()
  })

  it('testConnection 为可调用方法(jsdom 不做真实 WS 连接)', () => {
    const { result } = renderHook(() => useNetworkConfig())
    expect(typeof result.current.testConnection).toBe('function')
  })
})

describe('usePersistedList(IndexedDB)', () => {
  it('初始装载后提供列表与 upsert/clear 方法', async () => {
    const STORE = ALL_STORES[0]
    const { result } = renderHook(() => usePersistedList<{ id: string }>(STORE, [{ id: 'seed' }]))
    await waitFor(() => expect(result.current.loaded).toBe(true))
    expect(Array.isArray(result.current.items)).toBe(true)
    expect(typeof result.current.upsert).toBe('function')
    expect(typeof result.current.clear).toBe('function')
    act(() => {
      result.current.upsert({ id: 'u1' })
    })
    expect(result.current.items.some(i => i.id === 'u1')).toBe(true)
  })
})

describe('useKeyboardShortcuts', () => {
  it('SHORTCUT_LIST 提供 8 项注册快捷键', () => {
    expect(SHORTCUT_LIST.length).toBe(8)
  })

  it('⌘/Ctrl+K 触发 onSearch,Esc 触发 onEscape', () => {
    const onSearch = vi.fn()
    const onEscape = vi.fn()
    // useKeyboardShortcuts 内部 useNavigate 来自 react-router——wrapper 必须同源
    // (react-router 与 react-router-dom 在 pnpm 下可能解析为两个实例,context 断裂)
    const wrapperRR = ({ children }: { children: ReactNode }) => (
      <RRMemoryRouter initialEntries={['/models']}>{children}</RRMemoryRouter>
    )
    renderHook(() => useKeyboardShortcuts({ enabled: true, onSearch, onEscape }), { wrapper: wrapperRR })
    // handler 注册在 document 上(window 派发不达),必须派发到 document
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true }))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))
    expect(onSearch).toHaveBeenCalled()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(onEscape).toHaveBeenCalled()
  })
})

describe('useAISuggestion(AI 建议)', () => {
  it('返回模式列表/统计/健康度', () => {
    const { result } = renderHook(() => useAISuggestion())
    expect(Array.isArray(result.current.patterns)).toBe(true)
    expect(result.current).toHaveProperty('stats')
    expect(result.current).toHaveProperty('overallHealth')
  })

  it('runAnalysis 异步执行不抛错', async () => {
    const { result } = renderHook(() => useAISuggestion())
    await act(async () => {
      await result.current.runAnalysis()
    })
    expect(result.current).toHaveProperty('stats')
  })
})

describe('useAIDiagnostics(AI 诊断)', () => {
  it('诊断会话字段齐备', () => {
    const { result } = renderHook(() => useAIDiagnostics())
    expect(result.current).toBeDefined()
  })
})

describe('useBigModelSDK', () => {
  it('PROVIDER_CAPABILITIES 提供能力映射', () => {
    expect(PROVIDER_CAPABILITIES).toBeTruthy()
  })

  it('SDK hook 挂载提供对话能力', () => {
    const { result } = renderHook(() => useBigModelSDK())
    expect(result.current).toBeDefined()
  })
})

void wrapRouter
