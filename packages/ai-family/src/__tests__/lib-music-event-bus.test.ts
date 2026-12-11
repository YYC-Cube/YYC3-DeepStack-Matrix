/**
 * @file: lib-music-event-bus.test.ts
 * @description: MusicEventBus 单元测试 — 订阅/发布/历史/调试模式（单例在测试间清历史）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[test],[lib],[event-bus]
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import musicEventBus from '../lib/MusicEventBus';

describe('MusicEventBus', () => {
  beforeEach(() => {
    musicEventBus.clearHistory();
    musicEventBus.setDebugMode(false);
  });

  afterEach(() => {
    musicEventBus.clearHistory();
    musicEventBus.setDebugMode(false);
  });

  it('subscribe/emit：按事件类型分发', () => {
    const listener = vi.fn();
    const unsub = musicEventBus.subscribe('music:command', listener);

    musicEventBus.emitCommand('play', 'ui', { volume: 10 });
    expect(listener).toHaveBeenCalledTimes(1);
    const event = listener.mock.calls[0]![0];
    expect(event.type).toBe('music:command');
    expect(event.payload).toMatchObject({ command: 'play', source: 'ui', params: { volume: 10 } });
    expect(typeof event.payload.timestamp).toBe('number');

    unsub();
    musicEventBus.emitCommand('pause');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('监听器异常不影响其他监听器', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const boom = vi.fn(() => { throw new Error('x'); });
    const ok = vi.fn();
    const u1 = musicEventBus.subscribe('music:error', boom);
    const u2 = musicEventBus.subscribe('music:error', ok);

    musicEventBus.emitError('something broke', 'E1');
    expect(boom).toHaveBeenCalledTimes(1);
    expect(ok).toHaveBeenCalledTimes(1);
    expect(errSpy).toHaveBeenCalled();
    u1(); u2();
    errSpy.mockRestore();
  });

  it('emitVoiceCommand 同时发 voice:command_detected 与 music:command(source=voice)', () => {
    const events: string[] = [];
    const unsubAll = musicEventBus.subscribeAll((e) => events.push(e.type));

    musicEventBus.emitVoiceCommand('next', '下一首歌', 0.9, 'navigator');
    expect(events).toEqual(['voice:command_detected', 'music:command']);

    unsubAll();
    const hist = musicEventBus.getHistory();
    expect(hist[0]!.type).toBe('voice:command_detected');
    expect(hist[0]!.payload).toMatchObject({ command: 'next', transcript: '下一首歌', confidence: 0.9, memberId: 'navigator' });
    expect((hist[1]!.payload as { command: string; source: string })).toMatchObject({ command: 'next', source: 'voice' });
  });

  it('历史记录：上限 100 条滚动淘汰；getRecentEvents/clearHistory', () => {
    for (let i = 0; i < 105; i++) {
      musicEventBus.emitError(`e${i}`);
    }
    expect(musicEventBus.getHistory()).toHaveLength(100);
    expect((musicEventBus.getHistory()[0]!.payload as { error: string }).error).toBe('e5'); // 最旧的 5 条被淘汰
    expect(musicEventBus.getRecentEvents(3)).toHaveLength(3);
    expect((musicEventBus.getRecentEvents(3)[2]!.payload as { error: string }).error).toBe('e104');
    musicEventBus.clearHistory();
    expect(musicEventBus.getHistory()).toHaveLength(0);
  });

  it('emitStateChange/emitTrackChange 携带完整 payload', () => {
    const listener = vi.fn();
    const unsubState = musicEventBus.subscribe('music:state_change', listener);
    const prev = { isPlaying: false };
    const curr = { isPlaying: true, currentTrackIndex: 0, progress: 0, volume: 75, muted: false, likedTracks: new Set<number>(), shuffle: false, repeat: false };
    musicEventBus.emitStateChange(prev, curr);
    expect(listener.mock.calls[0]![0].payload.previousState).toBe(prev);
    expect(listener.mock.calls[0]![0].payload.currentState).toBe(curr);

    const trackListener = vi.fn();
    const unsubTrack = musicEventBus.subscribe('music:track_change', trackListener);
    const track = { id: 1, title: 'T', artist: 'A', duration: '3:00', color: '#fff' };
    musicEventBus.emitTrackChange(null, track, 0);
    expect(trackListener.mock.calls[0]![0].payload).toMatchObject({ previousTrack: null, currentTrack: track, trackIndex: 0 });
    unsubState(); unsubTrack();
  });

  it('getListenerCount 统计', () => {
    expect(musicEventBus.getListenerCount('music:error')).toBe(0);
    const u1 = musicEventBus.subscribe('music:error', () => {});
    const u2 = musicEventBus.subscribe('music:error', () => {});
    const u3 = musicEventBus.subscribe('music:command', () => {});
    expect(musicEventBus.getListenerCount('music:error')).toBe(2);
    expect(musicEventBus.getListenerCount()).toBe(3);
    u1(); u2(); u3();
    expect(musicEventBus.getListenerCount()).toBe(0);
  });

  it('debugMode 打印订阅/发布日志', () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    musicEventBus.setDebugMode(true);
    const unsub = musicEventBus.subscribe('music:error', () => {});
    musicEventBus.emitError('x');
    unsub();
    expect(infoSpy).toHaveBeenCalledTimes(3); // subscribe + emit + unsubscribe
    infoSpy.mockRestore();
  });
});
