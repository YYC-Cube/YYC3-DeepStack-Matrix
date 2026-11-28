import { beforeEach, describe, expect, it, vi } from 'vitest'
import musicEventBus from './MusicEventBus'

describe('MusicEventBus(单例)', () => {
  beforeEach(() => {
    // 清历史(如有 clear;否则以增量断言)
  })

  it('subscribe+emit:监听器收到命令事件', () => {
    const listener = vi.fn()
    const off = musicEventBus.subscribe('music:command', listener)
    musicEventBus.emitCommand('play', 'ui')
    expect(listener).toHaveBeenCalled()
    off()
  })

  it('取消订阅后不再接收', () => {
    const listener = vi.fn()
    const off = musicEventBus.subscribe('music:command', listener)
    off()
    musicEventBus.emitCommand('pause', 'ui')
    const calls = listener.mock.calls.filter(c => (c[0] as { payload?: { command?: string } })?.payload?.command === 'pause')
    expect(calls.length).toBe(0)
  })

  it('subscribeAll 收全部事件类型', () => {
    const listener = vi.fn()
    const off = musicEventBus.subscribeAll(listener)
    musicEventBus.emitCommand('play', 'ui')
    musicEventBus.emitError('测试错误', 'E1')
    expect(listener.mock.calls.length).toBeGreaterThanOrEqual(2)
    off()
  })

  it('emitCommand 写入历史,getRecentEvents 返回最近事件', () => {
    const before = musicEventBus.getHistory().length
    musicEventBus.emitCommand('play', 'ui')
    expect(musicEventBus.getHistory().length).toBeGreaterThan(before)
    expect(musicEventBus.getRecentEvents(1).length).toBe(1)
  })
})
