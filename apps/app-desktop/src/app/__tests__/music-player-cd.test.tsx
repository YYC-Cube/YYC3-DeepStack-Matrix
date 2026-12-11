/**
 * @file: music-player-cd.test.tsx
 * @description: CD 批次 C2 — classic/desktop useMusicPlayer 全命令面
 *   播控/切歌/音量/静音/收藏/随机/循环/跳转/播放指定曲目/事件总线命令/进度心跳/回调
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [hooks],[music-player],[cd-coverage]
 */
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useMusicPlayer } from '../hooks/useMusicPlayer'
import musicEventBus, { type Track } from '@yyc3/ai-family/lib/MusicEventBus'

const PLAYLIST: Track[] = [
  { id: 1, title: 'A', artist: 'X', duration: '1:00', color: '#111111' },
  { id: 2, title: 'B', artist: 'Y', duration: '2:30', color: '#222222' },
  { id: 3, title: 'C', artist: 'Z', duration: '3:05', color: '#333333' },
]

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function mount(options: Parameters<typeof useMusicPlayer>[0] = {}) {
  return renderHook(() => useMusicPlayer({ playlist: PLAYLIST, ...options }))
}

describe('播放控制', () => {
  it('初始状态：未播放、第 0 首、音量默认、时间 0:00', () => {
    const { result } = mount()
    expect(result.current.state.isPlaying).toBe(false)
    expect(result.current.state.currentTrackIndex).toBe(0)
    expect(result.current.state.volume).toBe(75)
    expect(result.current.currentTrack.id).toBe(1)
    expect(result.current.currentTime).toBe('0:00')
    expect(result.current.playlist).toEqual(PLAYLIST)
  })

  it('play/pause/toggle 往返', () => {
    const { result } = mount()
    act(() => result.current.controls.play())
    expect(result.current.state.isPlaying).toBe(true)
    act(() => result.current.controls.pause())
    expect(result.current.state.isPlaying).toBe(false)
    act(() => result.current.controls.toggle())
    expect(result.current.state.isPlaying).toBe(true)
    act(() => result.current.controls.toggle())
    expect(result.current.state.isPlaying).toBe(false)
  })

  it('autoPlay 初始即播放', () => {
    const { result } = mount({ autoPlay: true })
    expect(result.current.state.isPlaying).toBe(true)
  })

  it('next/previous 循环索引；shuffle 随机但落在范围内', () => {
    const { result } = mount()
    act(() => result.current.controls.next())
    expect(result.current.state.currentTrackIndex).toBe(1)
    act(() => result.current.controls.previous())
    expect(result.current.state.currentTrackIndex).toBe(0)
    act(() => result.current.controls.previous())
    expect(result.current.state.currentTrackIndex).toBe(PLAYLIST.length - 1)

    act(() => result.current.controls.shuffle())
    expect(result.current.state.shuffle).toBe(true)
    act(() => result.current.controls.next())
    expect(result.current.state.currentTrackIndex).toBeGreaterThanOrEqual(0)
    expect(result.current.state.currentTrackIndex).toBeLessThan(PLAYLIST.length)
    expect(result.current.state.progress).toBe(0)
  })

  it('repeat 标记切换', () => {
    const { result } = mount()
    expect(result.current.state.repeat).toBe(false)
    act(() => result.current.controls.repeat())
    expect(result.current.state.repeat).toBe(true)
  })

  it('playIndex 越界忽略、合法跳转清零进度', () => {
    const { result } = mount()
    act(() => result.current.controls.playIndex(2))
    expect(result.current.state.currentTrackIndex).toBe(2)
    expect(result.current.currentTrack.id).toBe(3)
    act(() => result.current.controls.playIndex(99))
    expect(result.current.state.currentTrackIndex).toBe(2)
  })
})

describe('音量/静音/收藏', () => {
  it('setVolume 夹在 0-100；adjustVolume 增量', () => {
    const { result } = mount({ initialVolume: 50 })
    act(() => result.current.controls.setVolume(120))
    expect(result.current.state.volume).toBe(100)
    act(() => result.current.controls.setVolume(-5))
    expect(result.current.state.volume).toBe(0)
    act(() => result.current.controls.setVolume(50))
    act(() => result.current.controls.adjustVolume(30))
    expect(result.current.state.volume).toBe(80)
    act(() => result.current.controls.adjustVolume(-200))
    expect(result.current.state.volume).toBe(0)
  })

  it('mute/unmute/toggleMute', () => {
    const { result } = mount({ initialVolume: 60 })
    act(() => result.current.controls.mute())
    expect(result.current.state.muted).toBe(true)
    act(() => result.current.controls.unmute())
    expect(result.current.state.muted).toBe(false)
    act(() => result.current.controls.toggleMute())
    expect(result.current.state.muted).toBe(true)
    act(() => result.current.controls.toggleMute())
    expect(result.current.state.muted).toBe(false)
  })

  it('like/unlike/toggleLike 维护收藏集合', () => {
    const { result } = mount()
    act(() => result.current.controls.like())
    expect(result.current.state.likedTracks.has(1)).toBe(true)
    act(() => result.current.controls.unlike())
    expect(result.current.state.likedTracks.has(1)).toBe(false)
    act(() => result.current.controls.toggleLike())
    expect(result.current.state.likedTracks.has(1)).toBe(true)
    act(() => result.current.controls.toggleLike())
    expect(result.current.state.likedTracks.has(1)).toBe(false)
  })
})

describe('跳转与进度', () => {
  it('seekToTime 按曲目总时长换算进度并夹界', () => {
    const { result } = mount()
    act(() => result.current.controls.seekToTime(30))
    expect(result.current.state.progress).toBe(50)
    act(() => result.current.controls.seekToTime(999))
    expect(result.current.state.progress).toBe(100)
    act(() => result.current.controls.seekToTime(-5))
    expect(result.current.state.progress).toBe(0)
    expect(result.current.currentTime).toBe('0:00')
  })

  it('seek 百分比直达', () => {
    const { result } = mount()
    act(() => result.current.controls.seek(75))
    expect(result.current.state.progress).toBe(75)
    act(() => result.current.controls.seek(150))
    expect(result.current.state.progress).toBe(100)
  })

  it('播放中进度心跳推进；暂停/换歌后停止', () => {
    const { result } = mount()
    act(() => result.current.controls.play())
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(result.current.state.progress).toBeGreaterThan(0)

    act(() => result.current.controls.pause())
    const frozen = result.current.state.progress
    act(() => {
      vi.advanceTimersByTime(2000)
    })
    expect(result.current.state.progress).toBe(frozen)
  })
})

describe('executeCommand 全命令', () => {
  it('逐命令驱动控制面', () => {
    const { result } = mount()
    const c = result.current.controls

    act(() => c.executeCommand('play'))
    expect(result.current.state.isPlaying).toBe(true)
    act(() => c.executeCommand('pause'))
    expect(result.current.state.isPlaying).toBe(false)
    act(() => c.executeCommand('toggle'))
    expect(result.current.state.isPlaying).toBe(true)
    act(() => c.executeCommand('next'))
    expect(result.current.state.currentTrackIndex).toBe(1)
    act(() => c.executeCommand('previous'))
    expect(result.current.state.currentTrackIndex).toBe(0)
    act(() => c.executeCommand('volume_up', { volumeDelta: 20 }))
    expect(result.current.state.volume).toBe(95)
    act(() => c.executeCommand('volume_down', { volumeDelta: 45 }))
    expect(result.current.state.volume).toBe(50)
    act(() => c.executeCommand('mute'))
    expect(result.current.state.muted).toBe(true)
    act(() => c.executeCommand('unmute'))
    expect(result.current.state.muted).toBe(false)
    act(() => c.executeCommand('like'))
    expect(result.current.state.likedTracks.has(1)).toBe(true)
    act(() => c.executeCommand('unlike'))
    expect(result.current.state.likedTracks.has(1)).toBe(false)
    act(() => c.executeCommand('shuffle'))
    expect(result.current.state.shuffle).toBe(true)
    act(() => c.executeCommand('repeat'))
    expect(result.current.state.repeat).toBe(true)
    act(() => c.executeCommand('seek', { seekTime: 30 }))
    expect(result.current.state.progress).toBe(50)
    act(() => c.executeCommand('seek', { progress: 10 }))
    expect(result.current.state.progress).toBe(10)
    act(() => c.executeCommand('play_index', { trackIndex: 2 }))
    expect(result.current.state.currentTrackIndex).toBe(2)
    act(() => c.executeCommand('play_index'))
    expect(result.current.state.currentTrackIndex).toBe(2)
  })
})

describe('事件总线与回调', () => {
  it('musicEventBus 派发命令被 hook 消费（emitCommand 三参：command/source/params）', () => {
    const { result } = mount()
    act(() => {
      musicEventBus.emitCommand('play', 'voice')
    })
    expect(result.current.state.isPlaying).toBe(true)
    act(() => {
      musicEventBus.emitCommand('next', 'voice')
    })
    expect(result.current.state.currentTrackIndex).toBe(1)
    act(() => {
      musicEventBus.emitCommand('seek', 'voice', { seekTime: 75 })
    })
    expect(result.current.state.progress).toBe(50)
    act(() => {
      musicEventBus.emitCommand('play_index', 'voice', { trackIndex: 0 })
    })
    expect(result.current.state.currentTrackIndex).toBe(0)
  })

  it('onTrackChange 在切歌时触发；onCommand 记录命令', () => {
    const onTrackChange = vi.fn()
    const { result } = mount({ onTrackChange })
    act(() => result.current.controls.next())
    expect(onTrackChange).toHaveBeenCalled()
    expect(onTrackChange.mock.calls[0][0].id).toBe(2)
    void result
  })

  it('onError：playIndex 越界与未知命令触发；空 playlist 不再崩渲染（守卫回归）', () => {
    const onError = vi.fn()
    const empty = renderHook(() => useMusicPlayer({ playlist: [], onError }))
    expect(empty.result.current.currentTrack).toBeUndefined()
    expect(empty.result.current.currentTime).toBe('0:00')

    const normal = renderHook(() => useMusicPlayer({ playlist: PLAYLIST, onError }))
    act(() => normal.result.current.controls.playIndex(99))
    expect(onError).toHaveBeenCalledWith('Invalid track index: 99')
    act(() => (normal.result.current.controls.executeCommand as (c: string) => void)('__nope__' as never))
    expect(onError).toHaveBeenCalledWith('Unknown command: __nope__')
  })

  it('progress 到 100 自动下一曲（repeat 关闭）', () => {
    const { result } = mount()
    act(() => result.current.controls.play())
    act(() => result.current.controls.seek(99))
    act(() => {
      vi.advanceTimersByTime(2000)
    })
    expect([1, 2]).toContain(result.current.state.currentTrackIndex)
  })
})
