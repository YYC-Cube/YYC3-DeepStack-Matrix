/**
 * hooks-useEmotionMusic / hooks-useResponsive 测试
 * useEmotionMusic：情感检测联动 EmotionMusicBridge + MusicEventBus（桥为模块单例，测试间复位依赖新实例语义）
 * useResponsive：resize 事件驱动的断点状态
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from './rtl';
import { useEmotionMusic } from '../hooks/useEmotionMusic';
import { useResponsive } from '../hooks/useResponsive';
import musicEventBus from '../lib/MusicEventBus';
import emotionMusicBridge from '../lib/EmotionMusicBridge';

describe('useEmotionMusic', () => {
  beforeEach(() => {
    musicEventBus.clearHistory();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    musicEventBus.clearHistory();
  });

  it('初始状态：桥单例的情感与历史', () => {
    const { result, unmount } = renderHook(() => useEmotionMusic({ autoDetect: false, trackEmotionHistory: false }));
    expect(result.current.currentEmotion).toEqual(emotionMusicBridge.getCurrentEmotion());
    expect(Array.isArray(result.current.emotionHistory)).toBe(true);
    expect(result.current.musicMapping).toBeNull();
    unmount();
  });

  it('getRecommendations：无情感数据时统一 0.5 分', () => {
    const { result, unmount } = renderHook(() => useEmotionMusic({ autoDetect: false, trackEmotionHistory: false }));
    const recs = result.current.getRecommendations([
      { id: 1, title: 'A', genre: 'pop' },
      { id: 2, title: 'B', genre: 'metal' },
    ]);
    expect(recs).toHaveLength(2);
    expect(recs.every((r) => r.score === 0.5 && r.reason === '无情感数据')).toBe(true);
    unmount();
  });

  it('suggestAction：无情感数据 → play + 暂无情感数据', () => {
    const { result, unmount } = renderHook(() => useEmotionMusic({ autoDetect: false, trackEmotionHistory: false }));
    expect(result.current.suggestAction()).toEqual({ action: 'play', reason: '暂无情感数据' });
    unmount();
  });


  it('detectEmotion：更新当前情感与音乐映射', () => {
    const { result, unmount } = renderHook(() => useEmotionMusic({ autoDetect: false }));
    let detected!: ReturnType<typeof result.current.detectEmotion>;
    act(() => { detected = result.current.detectEmotion('happy great love wonderful'); });
    expect(detected.type).toBe('happy');
    expect(result.current.currentEmotion!.type).toBe('happy');
    expect(result.current.musicMapping!.emotion).toBe('happy');
    expect(result.current.musicMapping!.preferredGenres).toContain('pop');
    unmount();
  });

  it('detectEmotion：trackEmotionHistory=false 不累积历史', () => {
    const { result, unmount } = renderHook(() => useEmotionMusic({ autoDetect: false, trackEmotionHistory: false }));
    const before = emotionMusicBridge.getEmotionHistory().length;
    act(() => { result.current.detectEmotion('happy great'); });
    expect(result.current.emotionHistory).toHaveLength(before); // 未刷新本地状态
    unmount();
  });

  it('autoDetect：bus emotion:detected 事件驱动状态更新', () => {
    const onEmotionChange = vi.fn();
    const { result, unmount } = renderHook(() => useEmotionMusic({ onEmotionChange }));
    act(() => {
      musicEventBus.emit({
        type: 'emotion:detected',
        payload: { emotion: 'sad', confidence: 0.9, intensity: 0.7, source: 'text', timestamp: Date.now() },
      });
    });
    expect(result.current.currentEmotion!.type).toBe('sad');
    expect(result.current.musicMapping!.emotion).toBe('sad');
    // bus 事件不写入桥内部历史，emotionHistory 与桥保持一致
    expect(result.current.emotionHistory).toEqual(emotionMusicBridge.getEmotionHistory());
    expect(onEmotionChange).toHaveBeenCalledTimes(1);
    expect(onEmotionChange.mock.calls[0]![0].type).toBe('sad');
    unmount();
  });

  it('autoDetect：emotion:changed 事件触发 onMusicSuggestion', () => {
    const onMusicSuggestion = vi.fn();
    const { unmount } = renderHook(() => useEmotionMusic({ onMusicSuggestion }));
    act(() => {
      musicEventBus.emit({
        type: 'emotion:changed',
        payload: { previousEmotion: 'happy', currentEmotion: 'sad', confidence: 0.9, timestamp: Date.now() },
      });
    });
    expect(onMusicSuggestion).toHaveBeenCalledTimes(1);
    expect(onMusicSuggestion.mock.calls[0]![0]).toMatchObject({ action: 'change_playlist', playlistType: 'healing' });
    unmount();
  });

  it('autoDetect=false：bus 事件不更新状态', () => {
    const onEmotionChange = vi.fn();
    const { result, unmount } = renderHook(() => useEmotionMusic({ autoDetect: false, onEmotionChange }));
    act(() => {
      musicEventBus.emit({
        type: 'emotion:detected',
        payload: { emotion: 'angry', confidence: 0.9, intensity: 0.7, source: 'voice', timestamp: Date.now() },
      });
    });
    expect(result.current.currentEmotion).not.toMatchObject({ type: 'angry' });
    expect(onEmotionChange).not.toHaveBeenCalled();
    unmount();
  });


  it('getRecommendations：有情感数据时按桥评分排序', () => {
    const { result, unmount } = renderHook(() => useEmotionMusic({ autoDetect: false }));
    act(() => { result.current.detectEmotion('happy great love'); });
    const recs = result.current.getRecommendations([
      { id: 'metal', title: 'Heavy', genre: 'metal', tempo: 60, energy: 10, valence: 10 },
      { id: 'pop', title: 'Sunny', genre: 'pop', tempo: 120, energy: 70, valence: 85 },
    ]);
    expect(recs[0]!.id).toBe('pop');
    expect(recs[0]!.score).toBeGreaterThan(recs[1]!.score);
    unmount();
  });


  it('suggestAction：有情感数据 → 桥的建议', () => {
    const { result, unmount } = renderHook(() => useEmotionMusic({ autoDetect: false }));
    act(() => { result.current.detectEmotion('sad bad hate angry disappointed'); });
    expect(result.current.suggestAction()).toMatchObject({ action: 'change_playlist', playlistType: 'healing' });
    unmount();
  });

  it('clearHistory：仅清空本地历史状态', () => {
    const { result, unmount } = renderHook(() => useEmotionMusic({ autoDetect: false }));
    act(() => { result.current.detectEmotion('happy great'); });
    expect(result.current.emotionHistory.length).toBeGreaterThan(0);
    act(() => { result.current.clearHistory(); });
    expect(result.current.emotionHistory).toHaveLength(0);
    unmount();
  });
});

describe('useResponsive', () => {
  const originalInnerWidth = window.innerWidth;

  function setWidth(width: number) {
    Object.defineProperty(window, 'innerWidth', { value: width, configurable: true });
  }

  afterEach(() => {
    setWidth(originalInnerWidth);
  });

  it('初始默认 desktop 1024，挂载后按实际宽度初始化', () => {
    setWidth(1440);
    const { result, unmount } = renderHook(() => useResponsive());
    // useEffect 同步执行一次 handleResize
    expect(result.current.windowWidth).toBe(1440);
    expect(result.current.isDesktop).toBe(true);
    expect(result.current.isMobile).toBe(false);
    expect(result.current.albumSize).toBe(200);
    unmount();
  });

  it('resize：移动端断点 <768', () => {
    setWidth(375);
    const { result, unmount } = renderHook(() => useResponsive());
    act(() => { window.dispatchEvent(new Event('resize')); });
    expect(result.current.isMobile).toBe(true);
    expect(result.current.isTablet).toBe(false);
    expect(result.current.isDesktop).toBe(false);
    expect(result.current.albumSize).toBe(170);
    unmount();
  });

  it('resize：平板断点 [768,1024)', () => {
    setWidth(900);
    const { result, unmount } = renderHook(() => useResponsive());
    act(() => { window.dispatchEvent(new Event('resize')); });
    expect(result.current.isTablet).toBe(true);
    expect(result.current.albumSize).toBe(185);
    unmount();
  });

  it('resize：桌面断点 >=1024', () => {
    setWidth(1024);
    const { result, unmount } = renderHook(() => useResponsive());
    act(() => { window.dispatchEvent(new Event('resize')); });
    expect(result.current.isDesktop).toBe(true);
    expect(result.current.windowWidth).toBe(1024);
    unmount();
  });

  it('unmount 后不再监听 resize', () => {
    setWidth(500);
    const removeSpy = vi.spyOn(window, 'removeEventListener');
    const { unmount } = renderHook(() => useResponsive());
    unmount();
    expect(removeSpy).toHaveBeenCalledWith('resize', expect.any(Function));
    removeSpy.mockRestore();
  });
});
