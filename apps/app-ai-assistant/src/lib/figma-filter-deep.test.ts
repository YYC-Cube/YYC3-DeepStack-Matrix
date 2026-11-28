/**
 * figma-error-filter 匹配规则深测(按源码规则逐条断言)
 */
import { describe, expect, it } from 'vitest'
import { isFigmaPlatformError } from './figma-error-filter'

describe('isFigmaPlatformError 规则矩阵', () => {
  it('规则1:IframeMessage* 类名 → true', () => {
    expect(isFigmaPlatformError('IframeMessageTimeoutError', 'any', undefined, undefined)).toBe(true)
    expect(isFigmaPlatformError('iframemessage', 'any', undefined, undefined)).toBe(true)
  })

  it('规则2:AbortError + message/port 上下文 → true', () => {
    expect(isFigmaPlatformError('AbortError', 'message port was destroyed', undefined, undefined)).toBe(true)
    expect(isFigmaPlatformError('aborterror', '', undefined, 'port')).toBe(true)
  })

  it('规则3:消息内容匹配(message aborted/closed 等)', () => {
    expect(isFigmaPlatformError('Error', 'The message port closed before a response was received.', undefined, undefined)).toBe(true)
    expect(isFigmaPlatformError('Error', 'window.message channel closed', undefined, undefined)).toBe(true)
  })

  it('普通应用错误 → false(不误判)', () => {
    expect(isFigmaPlatformError('TypeError', 'Cannot read properties of undefined (reading x)', undefined, undefined)).toBe(false)
    expect(isFigmaPlatformError('Error', 'fetch failed', undefined, undefined)).toBe(false)
  })
})
