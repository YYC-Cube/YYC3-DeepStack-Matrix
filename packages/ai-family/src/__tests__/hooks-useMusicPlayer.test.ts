/**
 * hooks-useMusicPlayer 测试：播放控制/音量/收藏/进度推进/曲目切换/事件总线联动/语音控制
 * fake timers 驱动 300ms 进度 interval；音乐事件总线为模块单例，测试间清历史与订阅计数
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from './rtl';
import { useMusicPlayer, useVoiceMusicControl } from '../hooks/useMusicPlayer';
import musicEventBus from '../lib/MusicEventBus';
import type { Track } from '../lib/MusicEventBus';

const playlist: Track[] = [
  { id: 1, title: 'A', artist: 'X', duration: '3:00', color: '#111' },
  { id: 2, title: 'B', artist: 'Y', duration: '4:00', color: '#222' },
  { id: 3, title: 'C', artist: 'Z', duration: '5:30', color: '#333' },
];

describe('useMusicPlayer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    musicEventBus.clearHistory();
    vi.spyOn(Math, 'random').mockReturnValue(0.5); // shuffle 固定
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    musicEventBus.clearHistory();
  });

  function mount(options?: Parameters<typeof useMusicPlayer>[0]) {
    const { result, unmount } = renderHook(() => useMusicPlayer(options));
    unmounts.push(unmount);
    return result;
  }

  const unmounts: Array<() => void> = [];

  function unmountAll() {
    while (unmounts.length) unmounts.pop()?.();
  }

  it('初始状态：默认歌单/第一首/未播放', () => {
    const result = mount();
    expect(result.current.state.isPlaying).toBe(false);
    expect(result.current.state.currentTrackIndex).toBe(0);
    expect(result.current.state.volume).toBe(75);
    expect(result.current.currentTrack.title).toBe('Family AI — 智慧工坊');
    expect(result.current.playlist).toHaveLength(8); // 默认歌单
    expect(result.current.currentTime).toBe('0:00');
    unmountAll();
  });

  it('自定义歌单与 initialVolume', () => {
    const result = mount({ playlist, initialVolume: 30 });
    expect(result.current.playlist).toHaveLength(3);
    expect(result.current.state.volume).toBe(30);
    unmountAll();
  });

  it('play/pause/toggle', () => {
    const result = mount({ playlist });
    act(() => { result.current.controls.play(); });
    expect(result.current.state.isPlaying).toBe(true);
    act(() => { result.current.controls.pause(); });
    expect(result.current.state.isPlaying).toBe(false);
    act(() => { result.current.controls.toggle(); });
    expect(result.current.state.isPlaying).toBe(true);
    act(() => { result.current.controls.toggle(); });
    expect(result.current.state.isPlaying).toBe(false);
    // 重复 play 幂等
    act(() => { result.current.controls.play(); });
    act(() => { result.current.controls.play(); });
    expect(result.current.state.isPlaying).toBe(true);
    unmountAll();
  });

  it('next/previous 环形索引', () => {
    const result = mount({ playlist });
    act(() => { result.current.controls.next(); });
    expect(result.current.state.currentTrackIndex).toBe(1);
    act(() => { result.current.controls.next(); });
    act(() => { result.current.controls.next(); });
    expect(result.current.state.currentTrackIndex).toBe(0); // 3 首 → 环回
    act(() => { result.current.controls.previous(); });
    expect(result.current.state.currentTrackIndex).toBe(2); // 环回到最后
    expect(result.current.state.progress).toBe(0); // 切歌重置进度
    unmountAll();
  });

  it('shuffle 开启后 next 随机', () => {
    const result = mount({ playlist });
    act(() => { result.current.controls.shuffle(); });
    expect(result.current.state.shuffle).toBe(true);
    act(() => { result.current.controls.next(); });
    // Math.random 固定 0.5 → index 1
    expect(result.current.state.currentTrackIndex).toBe(1);
    unmountAll();
  });

  it('音量钳位与静音', () => {
    const result = mount({ playlist });
    act(() => { result.current.controls.setVolume(150); });
    expect(result.current.state.volume).toBe(100);
    act(() => { result.current.controls.setVolume(-10); });
    expect(result.current.state.volume).toBe(0);
    act(() => { result.current.controls.adjustVolume(20); });
    expect(result.current.state.volume).toBe(20);
    act(() => { result.current.controls.mute(); });
    expect(result.current.state.muted).toBe(true);
    act(() => { result.current.controls.unmute(); });
    expect(result.current.state.muted).toBe(false);
    act(() => { result.current.controls.toggleMute(); });
    expect(result.current.state.muted).toBe(true);
    unmountAll();
  });

  it('like/unlike/toggleLike 作用于当前曲目', () => {
    const result = mount({ playlist });
    act(() => { result.current.controls.like(); });
    expect(result.current.state.likedTracks.has(1)).toBe(true);
    act(() => { result.current.controls.toggleLike(); });
    expect(result.current.state.likedTracks.has(1)).toBe(false);
    act(() => { result.current.controls.like(); });
    act(() => { result.current.controls.unlike(); });
    expect(result.current.state.likedTracks.size).toBe(0);
    unmountAll();
  });

  it('repeat 开关', () => {
    const result = mount({ playlist });
    act(() => { result.current.controls.repeat(); });
    expect(result.current.state.repeat).toBe(true);
    unmountAll();
  });

  it('seek/seekToTime 钳位 [0,100]', () => {
    const result = mount({ playlist });
    act(() => { result.current.controls.seek(50); });
    expect(result.current.state.progress).toBe(50);
    act(() => { result.current.controls.seek(200); });
    expect(result.current.state.progress).toBe(100);
    act(() => { result.current.controls.seekToTime(90); }); // 3:00=180s → 50%
    expect(result.current.state.progress).toBeCloseTo(50);
    expect(result.current.currentTime).toBe('1:30');
    unmountAll();
  });

  it('playIndex：合法索引播放；非法索引回调 onError', () => {
    const onError = vi.fn();
    const result = mount({ playlist, onError });
    act(() => { result.current.controls.playIndex(2); });
    expect(result.current.state.currentTrackIndex).toBe(2);
    expect(result.current.state.isPlaying).toBe(true);
    act(() => { result.current.controls.playIndex(99); });
    expect(onError).toHaveBeenCalledWith('Invalid track index: 99');
    unmountAll();
  });

  it('进度 interval：播放时每 300ms 推进；到 100% 切下一首', () => {
    const onTrackChange = vi.fn();
    const result = mount({ playlist, onTrackChange });
    act(() => { result.current.controls.play(); });
    act(() => { vi.advanceTimersByTime(300); });
    const p1 = result.current.state.progress;
    expect(p1).toBeGreaterThan(0); // 100/180 * 0.3 ≈ 0.167

    // seek 到接近结尾（99.9 + 0.167 ≥ 100），推进一次触发切歌
    act(() => { result.current.controls.seek(99.9); });
    act(() => { vi.advanceTimersByTime(300); });
    expect(result.current.state.progress).toBe(0);
    expect(result.current.state.currentTrackIndex).toBe(1);

    // 暂停后不再推进
    act(() => { result.current.controls.pause(); });
    const frozen = result.current.state.progress;
    act(() => { vi.advanceTimersByTime(900); });
    expect(result.current.state.progress).toBe(frozen);
    unmountAll();
  });

  it('executeCommand：全命令分发', () => {
    const onError = vi.fn();
    const result = mount({ playlist, onError });

    act(() => { result.current.controls.executeCommand('play'); });
    expect(result.current.state.isPlaying).toBe(true);
    act(() => { result.current.controls.executeCommand('next'); });
    expect(result.current.state.currentTrackIndex).toBe(1);
    act(() => { result.current.controls.executeCommand('previous'); });
    expect(result.current.state.currentTrackIndex).toBe(0);
    act(() => { result.current.controls.executeCommand('volume_up'); });
    expect(result.current.state.volume).toBe(85);
    act(() => { result.current.controls.executeCommand('volume_down', { volumeDelta: -30 }); });
    expect(result.current.state.volume).toBe(55);
    act(() => { result.current.controls.executeCommand('mute'); });
    expect(result.current.state.muted).toBe(true);
    act(() => { result.current.controls.executeCommand('like'); });
    expect(result.current.state.likedTracks.size).toBe(1);
    act(() => { result.current.controls.executeCommand('seek', { progress: 40 }); });
    expect(result.current.state.progress).toBe(40);
    act(() => { result.current.controls.executeCommand('seek', { seekTime: 90 }); });
    expect(result.current.state.progress).toBe(50);
    act(() => { result.current.controls.executeCommand('play_index', { trackIndex: 2 }); });
    expect(result.current.state.currentTrackIndex).toBe(2);
    act(() => { result.current.controls.executeCommand('unknown_cmd' as never); });
    expect(onError).toHaveBeenCalledWith('Unknown command: unknown_cmd');
    unmountAll();
  });

  it('事件总线联动：music:command 事件触发命令执行', () => {
    const result = mount({ playlist });
    act(() => {
      musicEventBus.emitCommand('play', 'ui');
    });
    expect(result.current.state.isPlaying).toBe(true);
    act(() => {
      musicEventBus.emitCommand('next', 'keyboard');
    });
    expect(result.current.state.currentTrackIndex).toBe(1);
    unmountAll();
  });

  it('事件总线联动：voice:command_detected 触发命令 + onCommand 回调', () => {
    const onCommand = vi.fn();
    const result = mount({ playlist, onCommand });
    act(() => {
      musicEventBus.emitVoiceCommand('pause', '暂停播放', 0.95);
    });
    expect(onCommand).toHaveBeenCalledTimes(1);
    expect(onCommand.mock.calls[0]![0]).toMatchObject({ command: 'pause', rawTranscript: '暂停播放' });
    expect(result.current.state.isPlaying).toBe(false);
    unmountAll();
  });
});

describe('useVoiceMusicControl', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const recognitionInstances: FakeRecognition[] = [];

  class FakeRecognition {
    continuous = false;
    interimResults = false;
    lang = '';
    maxAlternatives = 1;
    onresult: ((e: unknown) => void) | null = null;
    onend: (() => void) | null = null;
    onerror: ((e: unknown) => void) | null = null;
    started = false;
    start = vi.fn(() => { this.started = true; });
    stop = vi.fn();
    abort = vi.fn();
    constructor() { recognitionInstances.push(this); }
  }

  /** 注册类本身（hook 内部会 new），从 instances 取最新实例断言 */
  function stubRecognition(): FakeRecognition {
    vi.stubGlobal('SpeechRecognition', FakeRecognition as unknown);
    (window as unknown as Record<string, unknown>).SpeechRecognition = FakeRecognition;
    recognitionInstances.length = 0;
    // hook 在 useEffect 中创建实例
    return recognitionInstances[recognitionInstances.length - 1] ?? ({ onresult: null, onend: null, onerror: null, start: vi.fn(), stop: vi.fn(), abort: vi.fn() } as unknown as FakeRecognition);
  }

  function currentRecognition(): FakeRecognition {
    return recognitionInstances[recognitionInstances.length - 1]!;
  }

  it('不支持语音识别时警告并保持未监听', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { result, unmount } = renderHook(() => useVoiceMusicControl());
    expect(result.current.isListening).toBe(false);
    act(() => { result.current.startListening(); });
    expect(result.current.isListening).toBe(false);
    expect(warnSpy).toHaveBeenCalledWith('Speech recognition not supported');
    unmount();
    warnSpy.mockRestore();
  });

  it('startListening/stopListening 生命周期', () => {
    stubRecognition();
    const onTranscript = vi.fn();
    const { result, unmount } = renderHook(() => useVoiceMusicControl(onTranscript));
    const recognition = currentRecognition();

    act(() => { result.current.startListening(); });
    expect(result.current.isListening).toBe(true);
    expect(recognition.start).toHaveBeenCalledTimes(1);
    expect(result.current.transcript).toBe('');

    act(() => { result.current.stopListening(); });
    expect(result.current.isListening).toBe(false);
    expect(recognition.stop).toHaveBeenCalledTimes(1);
    unmount();
  });

  it('识别结果：最终结果解析为命令并发事件', () => {
    stubRecognition();
    const onTranscript = vi.fn();
    const { result, unmount } = renderHook(() => useVoiceMusicControl(onTranscript));
    const recognition = currentRecognition();
    act(() => { result.current.startListening(); });

    // 中间结果
    act(() => {
      recognition.onresult?.({
        resultIndex: 0,
        results: [{ 0: { transcript: '播放音' }, isFinal: false, length: 1 }],
      });
    });
    expect(result.current.transcript).toBe('播放音');
    expect(onTranscript).toHaveBeenCalledWith('播放音');

    // 最终结果（命中"播放"命令）
    act(() => {
      recognition.onresult?.({
        resultIndex: 0,
        results: [{ 0: { transcript: '播放音乐' }, isFinal: true, length: 1 }],
      });
    });
    expect(result.current.lastCommand).toMatchObject({ command: 'play' });
    const hist = musicEventBus.getHistory();
    expect(hist.some((e) => e.type === 'voice:command_detected' && e.payload.command === 'play')).toBe(true);
    unmount();
  });

  it('识别结果：低置信度不发事件', () => {
    stubRecognition();
    const { result, unmount } = renderHook(() => useVoiceMusicControl());
    const recognition = currentRecognition();
    act(() => { result.current.startListening(); });
    act(() => {
      recognition.onresult?.({
        resultIndex: 0,
        results: [{ 0: { transcript: '这是一段非常长的无关内容啊' }, isFinal: true, length: 1 }],
      });
    });
    expect(result.current.lastCommand).toBeNull();
    unmount();
  });

  it('onend/onerror 复位监听状态；unmount 中止识别', () => {
    stubRecognition();
    const { result, unmount } = renderHook(() => useVoiceMusicControl());
    const recognition = currentRecognition();
    act(() => { result.current.startListening(); });

    act(() => { recognition.onend?.(); });
    expect(result.current.isListening).toBe(false);

    act(() => { result.current.startListening(); });
    act(() => { recognition.onerror?.({ error: 'no-speech' }); });
    expect(result.current.isListening).toBe(false);

    unmount();
    expect(recognition.abort).toHaveBeenCalledTimes(1);
  });
});
