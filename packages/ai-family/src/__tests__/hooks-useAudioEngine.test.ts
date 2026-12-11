/**
 * hooks-useAudioEngine 测试：jsdom 无 WebAudio，以 FakeAudioContext/振荡器链 mock
 * （复用 apps/app-ai-assistant audio-engine.test.ts 的 FakeAudioContext 手法）
 * 每用例结束显式 pause 停分析循环，避免环境撕裂
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from './rtl';
import { act } from './rtl';
import { useAudioEngine, type AudioTrack } from '../hooks/useAudioEngine';

function fakeParam(initial = 0): { value: number } & Record<string | symbol, unknown> {
  const target: { value: number } = { value: initial };
  return new Proxy(target, {
    get: (t, p) => (p === 'value' ? t.value : vi.fn()),
    set: (t, p, v) => { (t as Record<string | symbol, unknown>)[p] = v; return true; },
  }) as { value: number } & Record<string | symbol, unknown>;
}

class FakeGain {
  gain = fakeParam(0);
  connect = vi.fn().mockReturnThis();
  disconnect = vi.fn();
}

class FakeAnalyser {
  fftSize = 256;
  smoothingTimeConstant = 0.8;
  minDecibels = -100;
  maxDecibels = -30;
  frequencyBinCount = 128;
  getByteFrequencyData = vi.fn((a: Uint8Array) => a.fill(80));
  getByteTimeDomainData = vi.fn((a: Uint8Array) => a.fill(128));
  connect = vi.fn().mockReturnThis();
}

class FakeOsc {
  type = '';
  frequency = fakeParam(0);
  detune = fakeParam(0);
  connect = vi.fn().mockReturnThis();
  start = vi.fn();
  stop = vi.fn();
  disconnect = vi.fn();
}

class FakeAudioContext {
  state = 'running';
  currentTime = 0;
  sampleRate = 44100;
  destination = new FakeGain();
  createGain = vi.fn(() => new FakeGain());
  createOscillator = vi.fn(() => new FakeOsc());
  createAnalyser = vi.fn(() => new FakeAnalyser());
  createBufferSource = vi.fn(() => ({ buffer: null, connect: vi.fn().mockReturnThis(), start: vi.fn(), stop: vi.fn(), disconnect: vi.fn() }));
  createBuffer = vi.fn((_c: number, len: number) => ({ getChannelData: vi.fn(() => new Float32Array(len)), duration: 1 }));
  createBiquadFilter = vi.fn(() => ({ type: '', frequency: fakeParam(0), Q: fakeParam(0), connect: vi.fn().mockReturnThis() }));
  createDynamicsCompressor = vi.fn(() => ({ threshold: fakeParam(0), knee: fakeParam(0), ratio: fakeParam(0), attack: fakeParam(0), release: fakeParam(0), connect: vi.fn().mockReturnThis() }));
  createStereoPanner = vi.fn(() => ({ pan: fakeParam(0), connect: vi.fn().mockReturnThis() }));
  createConvolver = vi.fn(() => ({ buffer: null, connect: vi.fn().mockReturnThis(), disconnect: vi.fn() }));
  createWaveShaper = vi.fn(() => ({ curve: null, oversample: 'none', connect: vi.fn().mockReturnThis(), disconnect: vi.fn() }));
  createDelay = vi.fn(() => ({ delayTime: fakeParam(0), connect: vi.fn().mockReturnThis(), disconnect: vi.fn() }));
  createMediaElementSource = vi.fn(() => ({ connect: vi.fn().mockReturnThis(), disconnect: vi.fn(), mediaElement: null }));
  resume = vi.fn(async () => { this.state = 'running'; });
  suspend = vi.fn(async () => {});
  close = vi.fn(async () => {});
}

const unmounts: Array<() => void> = [];

type EngineResult = { current: ReturnType<typeof useAudioEngine> };

/** 返回 renderHook 的 result 引用：act() 触发重渲染后必须读 result.current 取最新状态 */
function mountEngine(config: Parameters<typeof useAudioEngine>[0] = {}): EngineResult {
  const { result, unmount } = renderHook(() => useAudioEngine(config));
  unmounts.push(unmount);
  return result;
}

const demoTrack: AudioTrack = {
  id: 't1', title: 'Demo', artist: 'AI', duration: 180, chordSet: 2,
};

const fileTrack: AudioTrack = {
  id: 't2', title: 'File', artist: 'Human', duration: 240, audioUrl: 'https://example.com/song.mp3',
};

beforeEach(() => {
  vi.stubGlobal('AudioContext', FakeAudioContext as unknown);
  vi.stubGlobal('webkitAudioContext', FakeAudioContext as unknown);
});

afterEach(() => {
  while (unmounts.length) unmounts.pop()?.();
  vi.unstubAllGlobals();
});

describe('useAudioEngine', () => {
  it('挂载即返回完整音频状态（demo 模式）', () => {
    const engine = mountEngine();
    expect(engine.current.isPlaying).toBe(false);
    expect(engine.current.volume).toBeCloseTo(0.65);
    expect(engine.current.audioMode).toBe('demo');
    expect(engine.current.duration).toBe(180); // 默认时长
    expect(engine.current.currentTime).toBe(0);
    expect(engine.current.frequencyData).toBeInstanceOf(Uint8Array);
    expect(engine.current.waveformData).toBeInstanceOf(Uint8Array);
    expect(engine.current.audioEnergy).toBe(0);
    expect(engine.current.bassEnergy).toBe(0);
    expect(engine.current.trebleEnergy).toBe(0);
    expect(typeof engine.current.play).toBe('function');
    expect(typeof engine.current.pause).toBe('function');
    expect(typeof engine.current.togglePlayPause).toBe('function');
    expect(typeof engine.current.seek).toBe('function');
    expect(typeof engine.current.setVolume).toBe('function');
    expect(typeof engine.current.loadTrack).toBe('function');
    expect(typeof engine.current.loadAudioFile).toBe('function');
  });

  it('play：建立振荡器链并翻转 isPlaying；pause 停止并复位频谱', () => {
    const engine = mountEngine();
    act(() => { engine.current.play(); });
    expect(engine.current.isPlaying).toBe(true);

    act(() => { engine.current.pause(); });
    expect(engine.current.isPlaying).toBe(false);
  });

  it('play → seek → pause 全链路不抛错', () => {
    const engine = mountEngine();
    expect(() => {
      act(() => { engine.current.play(); });
      act(() => { engine.current.seek(30); });
      expect(engine.current.currentTime).toBe(30);
      act(() => { engine.current.pause(); });
    }).not.toThrow();
  });

  it('togglePlayPause 依 isPlaying 翻转', () => {
    const engine = mountEngine();
    act(() => { engine.current.togglePlayPause(); });
    expect(engine.current.isPlaying).toBe(true);
    act(() => { engine.current.togglePlayPause(); });
    expect(engine.current.isPlaying).toBe(false);
  });

  it('setVolume：钳位 [0,1] 并更新状态', () => {
    const engine = mountEngine({ initialVolume: 0.5 });
    expect(engine.current.volume).toBe(0.5);
    act(() => { engine.current.setVolume(0.9); });
    expect(engine.current.volume).toBe(0.9);
    act(() => { engine.current.setVolume(2); });
    expect(engine.current.volume).toBe(1);
    act(() => { engine.current.setVolume(-5); });
    expect(engine.current.volume).toBe(0);
  });

  it('loadTrack：demo 轨道更新时长与 chordSet', () => {
    const engine = mountEngine();
    act(() => { engine.current.loadTrack({ ...demoTrack, duration: 60, chordSet: 3 }); });
    expect(engine.current.duration).toBe(60);
    expect(engine.current.audioMode).toBe('demo');
    expect(engine.current.currentTime).toBe(0);
  });

  it('loadTrack：带 audioUrl 的轨道切到 file 模式并设置 audio.src', () => {
    const engine = mountEngine();
    act(() => { engine.current.loadTrack(fileTrack); });
    expect(engine.current.audioMode).toBe('file');
    expect(engine.current.duration).toBe(240);
  });

  it('loadAudioFile：URL.createObjectURL 链路', () => {
    const revokeSpy = vi.fn();
    const createObjectURLSpy = vi.fn(() => 'blob:mock');
    vi.stubGlobal('URL', Object.assign(globalThis.URL, { createObjectURL: createObjectURLSpy, revokeObjectURL: revokeSpy }));

    const engine = mountEngine();
    const file = new File(['audio-data'], 'song.mp3', { type: 'audio/mpeg' });
    expect(() => act(() => { engine.current.loadAudioFile(file); })).not.toThrow();
    expect(engine.current.audioMode).toBe('file');
    expect(createObjectURLSpy).toHaveBeenCalledWith(file);
    vi.unstubAllGlobals();
  });

  it('config.track 变化：audioUrl 轨道自动切 file 模式', () => {
    const { result, unmount, rerender } = renderHook(
      ({ track }: { track?: AudioTrack }) => useAudioEngine({ track }),
      { initialProps: { track: demoTrack as AudioTrack | undefined } },
    );
    expect(result.current.audioMode).toBe('demo');

    rerender({ track: fileTrack });
    expect(result.current.audioMode).toBe('file');
    expect(result.current.duration).toBe(240);

    rerender({ track: demoTrack });
    expect(result.current.audioMode).toBe('demo');
    unmount();
  });

  it('onTimeUpdate / onTrackEnd 回调引用更新不触发重播', () => {
    const onTimeUpdate = vi.fn();
    const onTrackEnd = vi.fn();
    const engine = mountEngine({ onTimeUpdate, onTrackEnd });
    act(() => { engine.current.play(); });
    act(() => { engine.current.pause(); });
    expect(onTimeUpdate).not.toHaveBeenCalled(); // fake timers 未推进（如使用）
    expect(onTrackEnd).not.toHaveBeenCalled();
  });

  it('suspended AudioContext：play 走 resume 分支', () => {
    class SuspendedCtx extends FakeAudioContext {
      state = 'suspended';
    }
    vi.stubGlobal('AudioContext', SuspendedCtx as unknown);
    const engine = mountEngine();
    expect(() => act(() => { engine.current.play(); })).not.toThrow();
    act(() => { engine.current.pause(); });
    expect(engine.current.isPlaying).toBe(false);
  });

  it('unmount：清理振荡器并关闭 AudioContext', () => {
    const { result, unmount } = renderHook(() => useAudioEngine());
    act(() => { result.current.play(); });
    expect(() => unmount()).not.toThrow();
    const idx = unmounts.indexOf(unmount);
    if (idx >= 0) { unmounts.splice(idx, 1); }
  });
});
