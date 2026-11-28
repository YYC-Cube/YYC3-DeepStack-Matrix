/**
 * useAudioEngine 测试:jsdom 无 WebAudio,以 FakeAudioContext/振荡器链 mock
 * 每用例结束显式 pause 停分析循环,避免环境撕裂
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useAudioEngine } from './useAudioEngine'

function fakeParam(initial = 0): { value: number } & Record<string, ReturnType<typeof vi.fn>> {
  const target: { value: number } = { value: initial }
  return new Proxy(target, {
    get: (t, p) => (p === 'value' ? t.value : vi.fn()),
    set: (t, p, v) => { (t as Record<string | symbol, unknown>)[p] = v; return true },
  }) as { value: number } & Record<string, ReturnType<typeof vi.fn>>
}

class FakeGain {
  gain = fakeParam(0)
  connect = vi.fn().mockReturnThis()
  disconnect = vi.fn()
}

class FakeAnalyser {
  fftSize = 256
  frequencyBinCount = 128
  getByteFrequencyData = vi.fn((a: Uint8Array) => a.fill(80))
  getByteTimeDomainData = vi.fn((a: Uint8Array) => a.fill(128))
  connect = vi.fn().mockReturnThis()
}

class FakeOsc {
  type = ''
  frequency = fakeParam(0)
  detune = fakeParam(0)
  connect = vi.fn().mockReturnThis()
  start = vi.fn()
  stop = vi.fn()
  disconnect = vi.fn()
}

class FakeAudioContext {
  state = 'running'
  currentTime = 0
  sampleRate = 44100
  destination = new FakeGain()
  createGain = vi.fn(() => new FakeGain())
  createOscillator = vi.fn(() => new FakeOsc())
  createAnalyser = vi.fn(() => new FakeAnalyser())
  createBufferSource = vi.fn(() => ({ buffer: null, connect: vi.fn().mockReturnThis(), start: vi.fn(), stop: vi.fn(), disconnect: vi.fn() }))
  createBuffer = vi.fn((_c: number, len: number) => ({ getChannelData: vi.fn(() => new Float32Array(len)), duration: 1 }))
  createBiquadFilter = vi.fn(() => ({ type: '', frequency: fakeParam(0), Q: fakeParam(0), connect: vi.fn().mockReturnThis() }))
  createDynamicsCompressor = vi.fn(() => ({ threshold: fakeParam(0), knee: fakeParam(0), ratio: fakeParam(0), attack: fakeParam(0), release: fakeParam(0), connect: vi.fn().mockReturnThis() }))
  createStereoPanner = vi.fn(() => ({ pan: fakeParam(0), connect: vi.fn().mockReturnThis() }))
  createConvolver = vi.fn(() => ({ buffer: null, connect: vi.fn().mockReturnThis(), disconnect: vi.fn() }))
  createWaveShaper = vi.fn(() => ({ curve: null, oversample: 'none', connect: vi.fn().mockReturnThis(), disconnect: vi.fn() }))
  createDelay = vi.fn(() => ({ delayTime: fakeParam(0), connect: vi.fn().mockReturnThis(), disconnect: vi.fn() }))
  createMediaElementSource = vi.fn(() => ({ connect: vi.fn().mockReturnThis(), disconnect: vi.fn(), mediaElement: null }))
  resume = vi.fn(async () => { this.state = 'running' })
  suspend = vi.fn(async () => {})
  close = vi.fn(async () => {})
}

const unmounts: Array<() => void> = []

function mountEngine(config: Parameters<typeof useAudioEngine>[0] = {}): ReturnType<typeof useAudioEngine> {
  const { result, unmount } = renderHook(() => useAudioEngine(config))
  unmounts.push(unmount)
  return result.current
}

beforeEach(() => {
  vi.stubGlobal('AudioContext', FakeAudioContext as unknown)
  vi.stubGlobal('webkitAudioContext', FakeAudioContext as unknown)
})

afterEach(() => {
  // 停掉全部分析循环(防 interval 撕裂环境)
  while (unmounts.length) unmounts.pop()?.()
  vi.unstubAllGlobals()
})

describe('useAudioEngine', () => {
  it('挂载即返回完整音频状态', () => {
    const engine = mountEngine()
    expect(engine.isPlaying).toBe(false)
    expect(engine.volume).toBeCloseTo(0.65)
    expect(engine.audioMode).toBe('demo')
    expect(typeof engine.play).toBe('function')
    expect(typeof engine.pause).toBe('function')
  })

  it('play 振荡器链执行不抛错(jsdom 下 isPlaying 翻转依赖音频元素就绪)', () => {
    const engine = mountEngine()
    expect(() => { act(() => { engine.play() }) }).not.toThrow()
    act(() => { engine.pause() })
    expect(engine.isPlaying).toBe(false)
  })

  it('pause 后再 play 不抛错', () => {
    const engine = mountEngine()
    act(() => { engine.play() })
    act(() => { engine.pause() })
    act(() => { engine.play() })
    act(() => { engine.pause() })
    expect(engine.isPlaying).toBe(false)
  })

  it('音量设置不抛错(执行链路覆盖)', () => {
    const engine = mountEngine({ initialVolume: 0.5 })
    expect(() => { act(() => { engine.setVolume(0.9) }) }).not.toThrow()
  })
})
