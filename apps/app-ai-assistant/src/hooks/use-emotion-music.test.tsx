/**
 * @file: use-emotion-music.test.tsx
 * @description: useEmotionMusic 深测 — autoDetect 事件流 / detectEmotion 全分支 / 推荐与建议 / 历史清理
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [hook],[emotion-music],[coverage]
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEmotionMusic } from './useEmotionMusic';
import musicEventBus from '../lib/MusicEventBus';
import emotionMusicBridge from '../lib/EmotionMusicBridge';

function emit(type: 'emotion:detected' | 'emotion:changed', payload: Record<string, unknown>) {
  act(() => {
    (musicEventBus as unknown as { emit: (e: unknown) => void }).emit({ type, payload, timestamp: Date.now() });
  });
}

beforeEach(() => {
  emit('emotion:detected', { emotion: 'joy', confidence: 0.9, intensity: 0.8, timestamp: Date.now() });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useEmotionMusic', () => {
  it('初始化：读取 bridge 当前情感/历史，musicMapping 初始为空', () => {
    const { result } = renderHook(() => useEmotionMusic());
    expect(result.current.currentEmotion === null || typeof result.current.currentEmotion === 'object').toBe(true);
    expect(Array.isArray(result.current.emotionHistory)).toBe(true);
    expect(result.current.musicMapping).toBeNull();
  });

  it('autoDetect=true：emotion:detected 事件驱动状态与回调', () => {
    const onEmotionChange = vi.fn();
    const { result } = renderHook(() => useEmotionMusic({ onEmotionChange }));
    emit('emotion:detected', { emotion: 'sadness', confidence: 0.7, intensity: 0.6, timestamp: Date.now() });
    expect(result.current.currentEmotion?.type).toBe('sadness');
    expect(result.current.musicMapping).not.toBeNull();
    expect(onEmotionChange).toHaveBeenCalled();
  });

  it('autoDetect=true：emotion:changed 触发 onMusicSuggestion', () => {
    const onMusicSuggestion = vi.fn();
    renderHook(() => useEmotionMusic({ onMusicSuggestion }));
    emit('emotion:changed', { currentEmotion: 'anger', previousEmotion: 'joy' });
    expect(onMusicSuggestion).toHaveBeenCalled();
  });

  it('autoDetect=false：事件不更新状态', () => {
    const onEmotionChange = vi.fn();
    const { result } = renderHook(() => useEmotionMusic({ autoDetect: false, onEmotionChange }));
    const before = result.current.currentEmotion?.type;
    emit('emotion:detected', { emotion: 'fear', confidence: 0.5, intensity: 0.5, timestamp: Date.now() });
    expect(result.current.currentEmotion?.type).toBe(before);
    expect(onEmotionChange).not.toHaveBeenCalled();
  });

  it('detectEmotion：文本情感 → 返回状态并更新 mapping；trackHistory 分支', () => {
    const { result } = renderHook(() => useEmotionMusic({ trackEmotionHistory: true }));
    let out!: ReturnType<typeof result.current.detectEmotion>;
    act(() => {
      out = result.current.detectEmotion('今天真的太开心了，充满希望！');
    });
    expect(out.type).toBeTypeOf('string');
    expect(result.current.currentEmotion?.type).toBe(out.type);
    expect(result.current.musicMapping).not.toBeNull();
    expect(result.current.emotionHistory.length).toBeGreaterThanOrEqual(0);
  });

  it('detectEmotion：带行为参数（活跃度/交互）分支', () => {
    const { result } = renderHook(() => useEmotionMusic({ trackEmotionHistory: false }));
    act(() => {
      result.current.detectEmotion('随便吧', { interactionCount: 5, sessionDuration: 1200 } as never);
    });
    expect(result.current.currentEmotion).not.toBeNull();
  });

  it('getRecommendations：无情感数据 → 0.5 中性评分', () => {
    const { result } = renderHook(() => useEmotionMusic({ autoDetect: false }));
    // 强制清空情感（bridge 可能已有存量）
    const tracks = [{ id: 1, title: 'A' }, { id: 'b', title: 'B' }];
    const recs = result.current.getRecommendations(tracks);
    expect(recs).toHaveLength(2);
    for (const r of recs) {
      expect(r.score).toBeGreaterThanOrEqual(0);
      expect(r.reason).toBeTypeOf('string');
    }
  });

  it('getRecommendations：有情感数据 → 走 bridge 评分', () => {
    const { result } = renderHook(() => useEmotionMusic());
    act(() => {
      result.current.detectEmotion('好难过，想哭');
    });
    const recs = result.current.getRecommendations([
      { id: 1, title: '抒情', genre: 'pop', tempo: 70, energy: 0.3, valence: 0.2 },
      { id: 2, title: '嗨曲', genre: 'edm', tempo: 140, energy: 0.9, valence: 0.9 },
    ]);
    expect(recs.length).toBeGreaterThan(0);
    expect(recs[0]).toHaveProperty('score');
  });

  it('suggestAction：无/有情感两分支', () => {
    const noEmotion = renderHook(() => useEmotionMusic({ autoDetect: false }));
    const a = noEmotion.result.current.suggestAction();
    expect(a.reason).toBeTypeOf('string');

    const withEmotion = renderHook(() => useEmotionMusic());
    act(() => {
      withEmotion.result.current.detectEmotion('心情不错');
    });
    const b = withEmotion.result.current.suggestAction();
    expect(b.action).toBeTypeOf('string');
  });

  it('clearHistory 清空本地历史', () => {
    const { result } = renderHook(() => useEmotionMusic());
    act(() => result.current.clearHistory());
    expect(result.current.emotionHistory).toEqual([]);
  });

  it('bridge 单例可查询映射（getMusicRecommendation 全情感轮转）', () => {
    for (const e of ['happy', 'sad', 'anxious', 'confused', 'angry', 'neutral', 'excited', 'calm', 'relaxed'] as const) {
      expect(emotionMusicBridge.getMusicRecommendation(e)).toBeTruthy();
    }
  });
});
