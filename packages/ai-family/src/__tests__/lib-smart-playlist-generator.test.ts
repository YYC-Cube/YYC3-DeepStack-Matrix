/**
 * @file: lib-smart-playlist-generator.test.ts
 * @description: SmartPlaylistGenerator 单元测试 — 情感权重/曲目评分/播放列表生成/过渡/心情提升/专注
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[test],[lib],[playlist]
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import smartPlaylistGenerator from '../lib/SmartPlaylistGenerator';
import type { TrackInfo } from '../lib/SmartPlaylistGenerator';
import type { EmotionState } from '../lib/EmotionMusicBridge';

function emotion(type: EmotionState['type'], intensity = 0.8, ageMs = 0): EmotionState {
  return { type, confidence: 0.9, intensity, timestamp: Date.now() - ageMs };
}

function track(overrides: Partial<TrackInfo> = {}): TrackInfo {
  return {
    id: Math.random().toString(36).slice(2),
    title: 'Track',
    artist: 'Artist',
    duration: '3:00',
    ...overrides,
  };
}

describe('SmartPlaylistGenerator', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('calculateEmotionWeights：时间衰减×强度×置信度并归一化；24h 外忽略', () => {
    const history = [
      emotion('happy', 1, 0), // 最强权重
      emotion('happy', 0.5, 1000),
      emotion('sad', 0.8, 1000),
      emotion('calm', 0.9, 25 * 60 * 60 * 1000), // 超 24h 忽略
    ];
    const weights = smartPlaylistGenerator.calculateEmotionWeights(history);
    const total = [...weights.values()].reduce((a, b) => a + b, 0);
    expect(weights.get('calm')).toBeUndefined();
    expect(total).toBeCloseTo(1);
    expect(weights.get('happy')!).toBeGreaterThan(weights.get('sad')!);
  });

  it('getDominantEmotion：空历史回退 neutral；非空取最高权重', () => {
    expect(smartPlaylistGenerator.getDominantEmotion([])).toBe('neutral');
    expect(smartPlaylistGenerator.getDominantEmotion([emotion('sad'), emotion('sad'), emotion('happy')])).toBe('sad');
  });

  it('scoreTrack：风格/节奏/能量/情感价各维度加分，情感权重加成后封顶 1', () => {
    const weights = new Map();
    // 四维全中 = 0.35 + 0.25 + 0.2 + 0.15 = 0.95（空权重无加成）
    const perfect = smartPlaylistGenerator.scoreTrack(
      track({ genre: 'pop', tempo: 120, energy: 75, valence: 85 }),
      'happy',
      weights,
    );
    expect(perfect).toBeCloseTo(0.95);

    // 情感历史权重命中风格再加成 weight*0.05，封顶 1
    const withWeights = new Map([['happy' as const, 1]]);
    expect(
      smartPlaylistGenerator.scoreTrack(track({ genre: 'pop', tempo: 120, energy: 75, valence: 85 }), 'happy', withWeights),
    ).toBe(1);

    const none = smartPlaylistGenerator.scoreTrack(track({}), 'happy', weights);
    expect(none).toBe(0);
  });

  it('generatePlaylist：空曲目返回空播放列表', () => {
    const pl = smartPlaylistGenerator.generatePlaylist([], [emotion('happy')]);
    expect(pl).toMatchObject({ name: '空播放列表', tracks: [], duration: 0 });
  });

  it('generatePlaylist：按主导情感选曲并在达到 minDuration 后停止', () => {
    const tracks = [
      track({ id: 'a', title: 'PopA', genre: 'pop', tempo: 120, energy: 80, valence: 90, duration: '4:00' }),
      track({ id: 'b', title: 'PopB', genre: 'dance', tempo: 130, energy: 85, valence: 95, duration: '4:00' }),
      track({ id: 'c', title: 'MetalC', genre: 'metal', tempo: 50, energy: 10, valence: 5, duration: '4:00' }),
    ];
    const pl = smartPlaylistGenerator.generatePlaylist(tracks, [emotion('happy')], { minDuration: 5 * 60 * 1000, maxDuration: 30 * 60 * 1000 });

    expect(pl.name).toBe('欢快时刻');
    expect(pl.targetEmotion).toBe('happy');
    expect(pl.tracks.map((t) => t.id)).toContain('a');
    expect(pl.tracks.map((t) => t.id)).toContain('b');
    expect(pl.tracks).not.toContain(pl.tracks.find((t) => t.id === 'c')); // 低分曲目被 minDuration 截断
    expect(pl.duration).toBe(8 * 60 * 1000); // 两首 4 分钟
    expect(pl.createdAt).toBeGreaterThan(0);
  });

  it('generatePlaylist：includeTransition 在能量落差 >20 时插入过渡曲', () => {
    const tracks = [
      track({ id: '1', duration: '3:00', energy: 50 }),
      track({ id: '2', duration: '3:00', energy: 50 }),
      track({ id: '3', duration: '3:00', energy: 50 }),
      track({ id: '4', duration: '3:00', energy: 5 }), // 排序后位于末位，与第3首落差 45
    ];
    const pl = smartPlaylistGenerator.generatePlaylist(tracks, [emotion('calm')], {
      minDuration: 11 * 60 * 1000, maxDuration: 60 * 60 * 1000, includeTransition: true,
    });
    const transition = pl.tracks.find((t) => String(t.id).startsWith('transition-'));
    expect(transition).toBeDefined();
    expect(transition!.title).toContain('过渡');
    expect(transition!.duration).toBe('0:30');
  });

  it('generatePlaylist：shuffle 选项不改变曲目集合', () => {
    const tracks = [
      track({ id: '1', duration: '3:00', energy: 90, tempo: 140 }),
      track({ id: '2', duration: '3:00', energy: 20, tempo: 60 }),
      track({ id: '3', duration: '3:00', energy: 55, tempo: 100 }),
    ];
    const pl = smartPlaylistGenerator.generatePlaylist(tracks, [emotion('neutral')], {
      minDuration: 8 * 60 * 1000, maxDuration: 60 * 60 * 1000, shuffle: true, includeTransition: false,
    });
    expect(pl.tracks.map((t) => String(t.id)).sort()).toEqual(['1', '2', '3']);
  });

  it('generatePlaylist：无时长字段的曲目按默认 3 分钟计', () => {
    const pl = smartPlaylistGenerator.generatePlaylist(
      [track({ id: 'x', duration: 'garbage' })],
      [emotion('calm')],
      { minDuration: 0, maxDuration: 4 * 60 * 1000, includeTransition: false },
    );
    expect(pl.duration).toBe(3 * 60 * 1000);
  });

  it('generateMoodBoostPlaylist：向目标情感靠拢排序', () => {
    const tracks = [
      track({ id: 'up', valence: 90, energy: 85, genre: 'electronic', duration: '3:00' }),
      track({ id: 'down', valence: 10, energy: 15, genre: 'metal', duration: '3:00' }),
    ];
    const pl = smartPlaylistGenerator.generateMoodBoostPlaylist(tracks, 'sad', 'excited');
    expect(pl.name).toContain('心情提升');
    expect(pl.targetEmotion).toBe('excited');
    expect(pl.tracks[0]!.id).toBe('up');
    expect(pl.description).toContain('音乐旅程');
  });

  it('generateFocusPlaylist：能量 30-60 + 低 speechiness + 高 instrumentalness', () => {
    const tracks = [
      track({ id: 'focus', energy: 45, tempo: 100, duration: '3:00', speechiness: 10, instrumentalness: 80 } as Partial<TrackInfo> & Record<string, unknown> as TrackInfo),
      track({ id: 'loud', energy: 90, duration: '3:00' }),
      track({ id: 'talky', energy: 45, duration: '3:00', speechiness: 80, instrumentalness: 50 } as Partial<TrackInfo> & Record<string, unknown> as TrackInfo),
      track({ id: 'empty', duration: '3:00' }), // 默认 energy=50, speechiness=20, instrumentalness=50 → 入选
    ];
    const pl = smartPlaylistGenerator.generateFocusPlaylist(tracks);
    expect(pl.name).toBe('专注时刻');
    expect(pl.targetEmotion).toBe('calm');
    // 稳定排序：tempo 同为默认 100 → 保持输入顺序 focus 在前
    expect(pl.tracks.map((t) => t.id)).toEqual(['focus', 'empty']);
  });
});
