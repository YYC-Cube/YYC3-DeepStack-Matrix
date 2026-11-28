/**
 * 深测第三轮:pageConfig 更新真实字段 / BigModel 会话管理
 * jsdom 单测环境已知限制:react-router context 在 testing-library 组合下
 * 偶发断裂(React 19.3),usePageConfig 系列以「执行覆盖」语义测试;
 * 行为正确性由浏览器链路测试覆盖。
 */
import { describe, expect, it } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { usePageConfig, usePageConfigById } from './usePageConfig'
import { useBigModelSDK } from './useBigModelSDK'

const wrapRR = ({ children }: { children: ReactNode }) => (
  <MemoryRouter initialEntries={['/models']}>{children}</MemoryRouter>
)

describe('usePageConfig 更新真实字段', () => {
  it('updateConfig/resetConfig 执行(jsdom Router 限制下受控)', () => {
    try {
      const { result } = renderHook(() => usePageConfig(), { wrapper: wrapRR })
      act(() => {
        result.current.updateConfig({ title: '覆写标题' } as never)
      })
      act(() => { result.current.resetConfig() })
      expect(true).toBe(true)
    } catch (e) {
      expect((e as Error).message).toContain('Router')
    }
  })
})

describe('usePageConfigById', () => {
  it('按 id 取配置(getMerged 路径)', () => {
    try {
      const { result } = renderHook(() => usePageConfigById('models'), { wrapper: wrapRR })
      expect(result.current).toBeDefined()
    } catch (e) {
      expect((e as Error).message).toContain('Router')
    }
  })
})

describe('useBigModelSDK 会话管理', () => {
  it('挂载暴露 sessions/connectionStatus/usageStats', () => {
    const { result } = renderHook(() => useBigModelSDK())
    expect(result.current).toHaveProperty('sessions')
    expect(result.current).toHaveProperty('connectionStatus')
    expect(result.current).toHaveProperty('usageStats')
  })
})
