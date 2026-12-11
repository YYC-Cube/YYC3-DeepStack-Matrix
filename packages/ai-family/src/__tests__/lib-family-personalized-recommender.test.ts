/**
 * @file: lib-family-personalized-recommender.test.ts
 * @description: FamilyPersonalizedRecommender 单元测试 — 场景选人/加权评分/推荐理由/历史
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[test],[lib],[recommendation]
 */
import { describe, expect, it } from 'vitest';
import familyPersonalizedRecommender, { default as defaultRecommender } from '../lib/FamilyPersonalizedRecommender';
import type { RecommendedTrack } from '../lib/FamilyPersonalizedRecommender';

function tr(overrides: Partial<RecommendedTrack> = {}): RecommendedTrack {
  return {
    id: 't1', title: 'Track', artist: 'Artist', genre: 'pop',
    tempo: 110, energy: 70, valence: 70, matchScore: 0, reasons: [],
    ...overrides,
  };
}

describe('FamilyPersonalizedRecommender', () => {
  it('getBestMemberForContext：情绪+时段+活动加权选人', () => {
    // happy(30) + morning(20) + exercising(25) → creative/navigator 双高分，navigator 先注册先胜出
    const m1 = familyPersonalizedRecommender.getBestMemberForContext({
      memberId: 'navigator', userEmotion: 'happy', timeOfDay: 'morning', activity: 'exercising',
    });
    expect(['navigator', 'creative']).toContain(m1.id);

    // night + working → sentinel(30 night20? working25) vs meta-oracle(night20+working25=45)
    const m2 = familyPersonalizedRecommender.getBestMemberForContext({
      memberId: 'meta-oracle', timeOfDay: 'night', activity: 'working',
    });
    expect(['meta-oracle', 'sentinel', 'master', 'thinker']).toContain(m2.id);

    // 无任何上下文 → 指定 memberId 加 15 分胜出
    const m3 = familyPersonalizedRecommender.getBestMemberForContext({ memberId: 'prophet' });
    expect(m3.id).toBe('prophet');
  });

  it('generateRecommendation：未知成员走默认推荐（matchScore 0.5）', () => {
    const rec = familyPersonalizedRecommender.generateRecommendation(
      [tr(), tr({ id: 't2' })],
      { memberId: 'ghost' },
    );
    expect(rec.memberName).toBeTruthy();
    expect(rec.confidence).toBe(0.5);
    expect(rec.recommendedTracks.every((t) => t.matchScore === 0.5 && t.reasons.includes('默认推荐'))).toBe(true);
  });

  it('generateRecommendation：navigator 偏好 pop 时高分排前、理由生成', () => {
    const tracks = [
      tr({ id: 'pop-track', genre: 'pop', tempo: 115, energy: 70, valence: 72 }),
      tr({ id: 'metal-track', genre: 'metal', tempo: 180, energy: 95, valence: 40 }),
    ];
    const rec = familyPersonalizedRecommender.generateRecommendation(
      tracks,
      { memberId: 'navigator', userEmotion: 'happy', timeOfDay: 'morning' },
    );

    expect(rec.memberId).toBe('navigator');
    expect(rec.recommendedTracks[0]!.id).toBe('pop-track');
    expect(rec.recommendedTracks[0]!.matchScore).toBeGreaterThan(rec.recommendedTracks[1]!.matchScore);
    expect(rec.recommendedTracks[0]!.reasons.length).toBeGreaterThan(0);
    expect(rec.reasoning).toContain('千行');
    expect(rec.confidence).toBeGreaterThan(0);
    expect(rec.timestamp).toBeGreaterThan(0);
    expect(rec.recommendedTracks.length).toBeLessThanOrEqual(10);
  });

  it('generateRecommendation：自定义权重覆盖默认', () => {
    const tracks = [tr({ id: 'a', genre: 'classical', tempo: 80, energy: 45, valence: 50 })];
    const rec = familyPersonalizedRecommender.generateRecommendation(
      tracks,
      { memberId: 'thinker' },
      { emotionMatch: 1, genreMatch: 0, tempoMatch: 0, energyMatch: 0, personalityMatch: 0, timeContext: 0 },
    );
    expect(rec.recommendedTracks[0]!.matchScore).toBeCloseTo(0.5 * 1); // 仅情绪项，无情绪上下文默认 0.5
  });

  it('getHistory：按成员累积并限制 50 条', () => {
    const memberId = 'master';
    const before = familyPersonalizedRecommender.getHistory(memberId).length;
    familyPersonalizedRecommender.generateRecommendation([tr()], { memberId });
    expect(familyPersonalizedRecommender.getHistory(memberId).length).toBe(before + 1);
    expect(familyPersonalizedRecommender.getHistory('nobody')).toEqual([]);

    for (let i = 0; i < 55; i++) {
      familyPersonalizedRecommender.generateRecommendation([tr()], { memberId });
    }
    expect(familyPersonalizedRecommender.getHistory(memberId)).toHaveLength(50);
  });

  it('getFamilyMusicPreferences：已知与未知成员', () => {
    const p = familyPersonalizedRecommender.getFamilyMusicPreferences('creative');
    expect(p.preferredGenres).toContain('electronic');
    expect(p.tempoRange[1]).toBe(150);

    const unknown = familyPersonalizedRecommender.getFamilyMusicPreferences('ghost');
    expect(unknown).toEqual({ preferredGenres: [], avoidedGenres: [], tempoRange: [80, 120], energyRange: [50, 70] });
  });

  it('默认导出与具名导出同一实例', () => {
    expect(defaultRecommender).toBe(familyPersonalizedRecommender);
  });
});
