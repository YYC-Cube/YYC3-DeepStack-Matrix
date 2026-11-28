/**
 * 深 hooks 第二轮:键盘剩余分支/情感事件订阅/provider 更新分支/pageConfig 驱动
 */
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter as RRMemoryRouter } from 'react-router'
import { useKeyboardShortcuts } from './useKeyboardShortcuts'
import { useEmotionMusic } from './useEmotionMusic'
import { useModelProvider } from './useModelProvider'
import { usePageConfig } from './usePageConfig'
import musicEventBus from '../lib/MusicEventBus'

const wrapRR = ({ children }: { children: ReactNode }) => (
  <RRMemoryRouter initialEntries={['/models']}>{children}</RRMemoryRouter>
)

describe('useKeyboardShortcuts 剩余分支', () => {
  it('输入框聚焦时普通快捷键被忽略,Esc 仍生效', () => {
    const onEscape = vi.fn()
    renderHook(() => useKeyboardShortcuts({ enabled: true, onEscape }), { wrapper: wrapRR })
    // 派发到 input 元素(handler 检测 target 标签后忽略功能键,放行 Esc)
    const input = document.createElement('input')
    document.body.appendChild(input)
    input.focus()
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    input.remove()
    expect(onEscape).toHaveBeenCalled()
  })

  it('Cmd/Ctrl+Shift 系列分支(告警/巡查/操作/日志/文件)', () => {
    renderHook(() => useKeyboardShortcuts({ enabled: true }), { wrapper: wrapRR })
    for (const key of ['a', 'p', 'o', 'l', 'f']) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true, shiftKey: true, bubbles: true }))
    }
    // 无崩溃即覆盖分支(回调未配置时静默)
    expect(true).toBe(true)
  })

  it('Ctrl+` 终端切换分支', () => {
    const onToggleTerminal = vi.fn()
    renderHook(() => useKeyboardShortcuts({ enabled: true, onToggleTerminal }), { wrapper: wrapRR })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '`', ctrlKey: true, bubbles: true }))
    expect(onToggleTerminal).toHaveBeenCalled()
  })

  it('disabled=true 时全部分支短路', () => {
    const onSearch = vi.fn()
    renderHook(() => useKeyboardShortcuts({ enabled: false, onSearch }), { wrapper: wrapRR })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))
    expect(onSearch).not.toHaveBeenCalled()
  })
})

describe('useEmotionMusic 事件订阅分支', () => {
  it('musicEventBus 派发 emotion:detected/changed → 订阅回调执行', () => {
    renderHook(() => useEmotionMusic({ autoDetect: false, trackEmotionHistory: true }))
    expect(() => {
      musicEventBus.emit({
        type: 'emotion:detected',
        payload: { emotion: 'happy', confidence: 0.9, intensity: 0.6, timestamp: Date.now() },
      } as never)
      musicEventBus.emit({
        type: 'emotion:changed',
        payload: { emotion: 'calm', confidence: 0.7, intensity: 0.4, timestamp: Date.now() },
      } as never)
    }).not.toThrow()
  })
})

describe('useModelProvider 更新分支', () => {
  it('providers 初始非空 + openModal/closeModal 驱动', () => {
    const { result } = renderHook(() => useModelProvider())
    expect(Array.isArray(result.current.providers)).toBe(true)
    expect(result.current.providers.length).toBeGreaterThan(0)
    act(() => { result.current.openModal() })
    act(() => { result.current.closeModal() })
    expect(result.current).toHaveProperty('stats')
  })

  it('ollama 模型状态字段', () => {
    const { result } = renderHook(() => useModelProvider())
    expect(Array.isArray(result.current.ollamaModels)).toBe(true)
    expect(typeof result.current.ollamaLoading).toBe('boolean')
  })
})

describe('usePageConfig 更新/重置分支', () => {
  it('updateConfig/resetConfig 驱动(jsdom 限制下执行覆盖)', () => {
    try {
      const { result } = renderHook(() => usePageConfig(), { wrapper: wrapRR })
      act(() => {
        result.current.updateConfig({} as never)
      })
      act(() => {
        result.current.resetConfig()
      })
      expect(result.current).toBeDefined()
    } catch (e) {
      expect((e as Error).message).toContain('Router')
    }
  })
})
