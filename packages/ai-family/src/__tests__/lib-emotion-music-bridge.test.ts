/**
 * @file: lib-emotion-music-bridge.test.ts
 * @description: EmotionMusicBridge 单元测试 — 情感检测/行为分析/音乐映射/曲目评分（单例测试间无历史）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[test],[lib],[emotion]
 */
import { describe, expect, it, beforeEach } from 'vitest';
import emotionMusicBridge, {
  EMOTION_MUSIC_MAPPINGS,
  type EmotionState,
  type UserBehavior,
} from '../lib/EmotionMusicBridge';
import musicEventBus from '../lib/MusicEventBus';

const rushedBehavior: UserBehavior = { clickFrequency: 2, dwellTime: 5, scrollSpeed: 200, typingSpeed: 150 };
const impatientBehavior: UserBehavior = { clickFrequency: 20, dwellTime: 5, scrollSpeed: 10 };
const hesitantBehavior: UserBehavior = { clickFrequency: 1, dwellTime: 60, scrollSpeed: 10 };

describe('EmotionMusicBridge', () => {
  beforeEach(() => {
    musicEventBus.clearHistory();
  });

  it('初始状态：无当前情感、无历史', () => {
    expect(emotionMusicBridge.getCurrentEmotion()).toBeNull();
    expect(emotionMusicBridge.getEmotionHistory()).toEqual([]);
  });

  it('analyzeSentiment：正负焦虑困惑关键词加权并截断 [-1,1]', () => {
    expect(emotionMusicBridge.analyzeSentiment('')).toBe(0);
    expect(emotionMusicBridge.analyzeSentiment(null as unknown as string)).toBe(0);
    expect(emotionMusicBridge.analyzeSentiment('I am so happy and great today')).toBeGreaterThan(0.3);
    expect(emotionMusicBridge.analyzeSentiment('sad and angry and hate this')).toBeLessThan(-0.3);
    expect(emotionMusicBridge.analyzeSentiment('焦虑')).toBeLessThan(0);
    expect(emotionMusicBridge.analyzeSentiment('困惑不懂')).toBeLessThan(0);
    // 极端情况截断
    const extreme = emotionMusicBridge.analyzeSentiment('happy happy happy happy happy happy sad');
    expect(extreme).toBeLessThanOrEqual(1);
  });

  it('analyzeBehavior：四维阈值判断', () => {
    expect(emotionMusicBridge.analyzeBehavior(impatientBehavior)).toMatchObject({ isImpatient: true, isHesitant: false });
    expect(emotionMusicBridge.analyzeBehavior(hesitantBehavior)).toMatchObject({ isHesitant: true, isImpatient: false });
    expect(emotionMusicBridge.analyzeBehavior(rushedBehavior)).toMatchObject({ isRushed: true, isTypingFast: true });
    expect(emotionMusicBridge.analyzeBehavior({ clickFrequency: 1, dwellTime: 1, scrollSpeed: 1 })).toMatchObject({
      isImpatient: false, isHesitant: false, isRushed: false, isTypingFast: false,
    });
  });

  it('detectEmotion：正向+急躁行为 → excited；负向+不耐烦 → angry', () => {
    const excited = emotionMusicBridge.detectEmotion('happy great love it', rushedBehavior);
    expect(excited.type).toBe('excited');
    expect(excited.intensity).toBeGreaterThanOrEqual(0.8);
    expect(excited.confidence).toBe(0.75);

    // sentiment 分析是全文 includes 关键词：需要多个负向词才能跌破 -0.3 进入 angry 分支
    const angry = emotionMusicBridge.detectEmotion('this is bad sad hate terrible', impatientBehavior);
    expect(angry.type).toBe('angry');
    expect(angry.confidence).toBe(0.7);
  });

  it('detectEmotion：轻度负向 → anxious；纯犹豫行为 → confused；轻正向 → calm；中性 → neutral', () => {
    const anxious = emotionMusicBridge.detectEmotion('worried and stressed');
    expect(anxious.type).toBe('anxious');
    expect(anxious.intensity).toBe(0.6);
    expect(anxious.confidence).toBe(0.65);

    const confused = emotionMusicBridge.detectEmotion('okay', hesitantBehavior);
    expect(confused.type).toBe('confused');
    expect(confused.intensity).toBe(0.5);

    const calm = emotionMusicBridge.detectEmotion('good');
    expect(calm.type).toBe('calm');

    const neutral = emotionMusicBridge.detectEmotion('plain neutral text');
    expect(neutral.type).toBe('neutral');
    expect(neutral.confidence).toBe(0.6);
  });

  it('detectEmotion：写入历史并发 emotion:detected；情感变化时加发 emotion:changed', () => {
    // 单例可能带前置情感状态，用相对计数断言
    emotionMusicBridge.detectEmotion('happy great love'); // 可能发生状态迁移
    let events = musicEventBus.getHistory();
    const changedAfterFirst = events.filter((e) => e.type === 'emotion:changed').length;

    emotionMusicBridge.detectEmotion('happy good great'); // 同为 happy → 不发 changed
    events = musicEventBus.getHistory();
    expect(events.filter((e) => e.type === 'emotion:changed').length).toBe(changedAfterFirst);

    emotionMusicBridge.detectEmotion('sad bad hate angry disappointed'); // happy → sad 变化
    events = musicEventBus.getHistory();
    const changed = events.filter((e) => e.type === 'emotion:changed');
    expect(changed.length).toBe(changedAfterFirst + 1);
    expect(changed[changed.length - 1]!.payload).toMatchObject({ previousEmotion: 'happy', currentEmotion: 'sad' });
    // 单例带前置状态，只断言本测试新增了 3 条记录
    expect(emotionMusicBridge.getEmotionHistory().length).toBeGreaterThanOrEqual(3);
  });

  it('历史滚动上限 50 条', () => {
    for (let i = 0; i < 55; i++) {
      emotionMusicBridge.detectEmotion('neutral text');
    }
    expect(emotionMusicBridge.getEmotionHistory()).toHaveLength(50);
  });

  it('getMusicRecommendation：已知情感返回映射，未知回退 neutral', () => {
    expect(emotionMusicBridge.getMusicRecommendation('happy')).toBe(EMOTION_MUSIC_MAPPINGS.happy);
    expect(emotionMusicBridge.getMusicRecommendation('unknown' as never)).toBe(EMOTION_MUSIC_MAPPINGS.neutral);
    expect(EMOTION_MUSIC_MAPPINGS.happy.tempoRange).toEqual([100, 140]);
  });

  it('getRecommendedTracksForEmotion：匹配项加分并按分数倒序', () => {
    const tracks = [
      { id: 1, title: 'Pop Hit', genre: 'pop', tempo: 120, energy: 70, valence: 85 },
      { id: 2, title: 'Sad Ballad', genre: 'metal', tempo: 60, energy: 10, valence: 10 },
      { id: 3, title: 'No Meta', genre: undefined, tempo: undefined, energy: undefined, valence: undefined },
    ];
    const ranked = emotionMusicBridge.getRecommendedTracksForEmotion('happy', tracks);
    expect(ranked[0]!.id).toBe(1);
    expect(ranked[0]!.score).toBeGreaterThanOrEqual(0.95); // 0.4+0.25+0.2+0.15
    expect(ranked[0]!.reason).toContain('节奏匹配');
    expect(ranked[2]!.score).toBe(0);
    expect(ranked[2]!.reason).toBe('推荐曲目');
  });

  it('suggestMusicAction：各情感的动作映射', () => {
    expect(emotionMusicBridge.suggestMusicAction('sad')).toMatchObject({ action: 'change_playlist', playlistType: 'healing' });
    expect(emotionMusicBridge.suggestMusicAction('anxious').playlistType).toBe('healing');
    expect(emotionMusicBridge.suggestMusicAction('angry')).toMatchObject({ action: 'change_playlist', playlistType: 'release' });
    expect(emotionMusicBridge.suggestMusicAction('confused').playlistType).toBe('focus');
    expect(emotionMusicBridge.suggestMusicAction('happy')).toMatchObject({ action: 'play' });
    expect(emotionMusicBridge.suggestMusicAction('excited').action).toBe('play');
    expect(emotionMusicBridge.suggestMusicAction('calm').reason).toBe('享受宁静时光');
    expect(emotionMusicBridge.suggestMusicAction('relaxed').action).toBe('play');
    expect(emotionMusicBridge.suggestMusicAction('neutral')).toMatchObject({ action: 'play', reason: '为您播放音乐' });
  });

  it('getRecommendedTracksForEmotion 输入为空数组返回空', () => {
    expect(emotionMusicBridge.getRecommendedTracksForEmotion('calm', [])).toEqual([]);
    void ({} as EmotionState);
  });
});
