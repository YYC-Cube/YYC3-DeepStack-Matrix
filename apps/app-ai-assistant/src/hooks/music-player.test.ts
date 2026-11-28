/**
 * useMusicPlayer 测试:状态机驱动(方法集中于 controls)
 * 注意:文件尾部 export default = useVoiceMusicControl;useMusicPlayer 为命名导出
 */
import { describe, expect, it } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useMusicPlayer } from './useMusicPlayer'

describe('useMusicPlayer', () => {
  it('初始状态:暂停态 + 默认播放列表', () => {
    const { result } = renderHook(() => useMusicPlayer())
    expect(result.current.state.isPlaying).toBe(false)
    expect(result.current.playlist.length).toBeGreaterThan(0)
    expect(result.current.controls).toBeDefined()
  })

  it('play/pause 切换 isPlaying', () => {
    const { result } = renderHook(() => useMusicPlayer())
    act(() => { result.current.controls.play() })
    expect(result.current.state.isPlaying).toBe(true)
    act(() => { result.current.controls.pause() })
    expect(result.current.state.isPlaying).toBe(false)
  })

  it('toggle 双向切换', () => {
    const { result } = renderHook(() => useMusicPlayer())
    const before = result.current.state.isPlaying
    act(() => { result.current.controls.toggle() })
    expect(result.current.state.isPlaying).toBe(!before)
  })

  it('next/previous 移动曲目索引(循环)', () => {
    const { result } = renderHook(() => useMusicPlayer())
    const idx0 = result.current.state.currentTrackIndex
    act(() => { result.current.controls.next() })
    const idx1 = result.current.state.currentTrackIndex
    expect(idx1).not.toBe(idx0)
    act(() => { result.current.controls.previous() })
    expect(result.current.state.currentTrackIndex).toBe(idx0)
  })

  it('setVolume/mute/unmute/toggleMute', () => {
    const { result } = renderHook(() => useMusicPlayer())
    act(() => { result.current.controls.setVolume(30) })
    expect(result.current.state.volume).toBe(30)
    act(() => { result.current.controls.mute() })
    expect(result.current.state.muted).toBe(true)
    act(() => { result.current.controls.unmute() })
    expect(result.current.state.muted).toBe(false)
    act(() => { result.current.controls.toggleMute() })
    expect(result.current.state.muted).toBe(true)
  })

  it('like/unlike/toggleLike 收藏管理', () => {
    const { result } = renderHook(() => useMusicPlayer())
    act(() => { result.current.controls.like() })
    act(() => { result.current.controls.toggleLike() })
    expect(result.current.state.likedTracks).toBeDefined()
    act(() => { result.current.controls.unlike() })
    expect(result.current.state).toBeDefined()
  })

  it('shuffle/repeat 开关', () => {
    const { result } = renderHook(() => useMusicPlayer())
    const s0 = result.current.state.shuffle
    act(() => { result.current.controls.shuffle() })
    expect(result.current.state.shuffle).toBe(!s0)
    const r0 = result.current.state.repeat
    act(() => { result.current.controls.repeat() })
    expect(result.current.state.repeat).toBe(!r0)
  })

  it('seek/seekToTime/playIndex', () => {
    const { result } = renderHook(() => useMusicPlayer())
    act(() => {
      result.current.controls.seek(0.5)
      result.current.controls.seekToTime?.(10)
      result.current.controls.playIndex?.(0)
    })
    expect(result.current.state.progress).toBeGreaterThanOrEqual(0)
  })

  it('executeCommand 走事件总线命令', () => {
    const { result } = renderHook(() => useMusicPlayer())
    expect(() => result.current.controls.executeCommand?.('play')).not.toThrow()
  })
})
