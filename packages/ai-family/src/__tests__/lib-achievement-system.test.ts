/**
 * @file: lib-achievement-system.test.ts
 * @description: AchievementSystem 单元测试 — 成就定义/进度/解锁/积分/导入导出（单例 resetUser 隔离）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[test],[lib],[achievement]
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import achievementSystem, { default as defaultSystem } from '../lib/AchievementSystem';
import type { AchievementCategory, AchievementTier } from '../lib/AchievementSystem';

const U = 'user-achievement-test';

describe('AchievementSystem', () => {
  beforeEach(() => {
    achievementSystem.resetUser(U);
  });

  it('成就注册表：27 个成就、含隐藏项', () => {
    const all = achievementSystem.getAllAchievements();
    expect(all.length).toBe(27);
    expect(achievementSystem.getAchievement('first-listen')).toMatchObject({
      tier: 'bronze', category: 'listening', requirement: { target: 1, metric: 'songs_played' },
    });
    expect(achievementSystem.getAchievement('nope')).toBeUndefined();
    expect(achievementSystem.getVisibleAchievements().some((a) => a.hidden)).toBe(false);
    expect(achievementSystem.getVisibleAchievements().length).toBeLessThan(all.length);
  });

  it('按分类与等级筛选', () => {
    expect(achievementSystem.getAchievementsByCategory('listening').length).toBe(7);
    expect(achievementSystem.getAchievementsByCategory('family').length).toBe(6);
    expect(achievementSystem.getAchievementsByTier('bronze').length).toBe(8);
    expect(achievementSystem.getAchievementsByTier('legendary').every((a) => a.id === 'legendary-listener')).toBe(true);
  });

  it('等级颜色与积分映射', () => {
    expect(achievementSystem.getTierColor('diamond')).toBe('#B9F2FF');
    expect(achievementSystem.getTierPoints('legendary')).toBe(10);
    expect(achievementSystem.getTierPoints('bronze')).toBe(1);
  });

  it('initializeUser：初始化全部成就进度且幂等', () => {
    const p1 = achievementSystem.initializeUser(U);
    expect(p1.achievements.size).toBe(27);
    expect(p1.totalPoints).toBe(0);
    expect(p1.unlockedCount).toBe(0);
    const p2 = achievementSystem.initializeUser(U);
    expect(p2).toBe(p1); // 同一引用
    expect(achievementSystem.getUserAchievements('unknown-user')).toEqual([]);
  });

  it('updateProgress：count 累加触发解锁并发事件', () => {
    const events: string[] = [];
    const unsub = achievementSystem.subscribe((e) => events.push(`${e.type}:${(e.payload.achievement as { id: string }).id}`));

    const unlocked = achievementSystem.updateProgress(U, 'songs_played', 1);
    expect(unlocked.map((a) => a.id)).toEqual(['first-listen']);
    expect(events).toEqual(['achievement_unlocked:first-listen']);

    // 重复更新已解锁成就不再发事件
    const again = achievementSystem.updateProgress(U, 'songs_played', 5);
    expect(again).toEqual([]);
    expect(events).toHaveLength(1);

    const progress = achievementSystem.getUserProgress(U)!;
    expect(progress.totalPoints).toBe(10);
    expect(progress.unlockedCount).toBe(1);
    unsub();
  });

  it('updateProgress：unique 按增量累加、streak 用绝对值覆盖', () => {
    achievementSystem.updateProgress(U, 'genres_listened', 4);
    achievementSystem.updateProgress(U, 'genres_listened', 6); // unique 累加 4+6=10 → genre-explorer 解锁
    expect(achievementSystem.getUnlockedAchievements(U).map((a) => a.id)).toContain('genre-explorer');

    achievementSystem.updateProgress(U2(), 'daily_usage', 3);
    achievementSystem.updateProgress(U2(), 'daily_usage', 7); // streak 覆盖为 7 → streak-7 解锁
    expect(achievementSystem.getUnlockedAchievements(U2()).map((a) => a.id)).toContain('streak-7');
    void achievementSystem.resetUser(U2());
  });

  it('getProgressPercentage 与总进度', () => {
    expect(achievementSystem.getProgressPercentage(U, 'music-lover')).toBe(0);
    achievementSystem.updateProgress(U, 'songs_played', 50); // music-lover target 100
    expect(achievementSystem.getProgressPercentage(U, 'music-lover')).toBe(50);
    expect(achievementSystem.getTotalProgressPercentage(U)).toBeCloseTo((1 / 27) * 100);
    expect(achievementSystem.getProgressPercentage('nobody', 'first-listen')).toBe(0);
    expect(achievementSystem.getTotalProgressPercentage('nobody')).toBe(0);
  });

  it('getStats：按等级与分类统计已解锁', () => {
    achievementSystem.updateProgress(U, 'voice_commands', 100); // voice-master gold + first-voice-command bronze
    const stats = achievementSystem.getStats(U);
    expect(stats.unlockedCount).toBe(2);
    expect(stats.totalPoints).toBe(320); // 300 + 20
    expect(stats.byTier.gold).toBe(1);
    expect(stats.byTier.bronze).toBe(1);
    expect(stats.byCategory.voice).toBe(2);
    expect(stats.byCategory.listening).toBe(0);
    expect(achievementSystem.getStats('nobody').unlockedCount).toBe(0);
    void ({} as AchievementCategory);
    void ({} as AchievementTier);
  });

  it('exportProgress / importProgress 往返', () => {
    achievementSystem.updateProgress(U, 'songs_played', 100); // first-listen + music-lover
    const exported = achievementSystem.exportProgress(U);
    const parsed = JSON.parse(exported);
    expect(parsed.totalPoints).toBe(110);
    expect(parsed.unlockedCount).toBe(2);

    achievementSystem.resetUser(U);
    expect(achievementSystem.exportProgress(U)).toBe('{}');

    expect(achievementSystem.importProgress(U, exported)).toBe(true);
    expect(achievementSystem.getUnlockedAchievements(U)).toHaveLength(2);

    expect(achievementSystem.importProgress(U, 'not-json')).toBe(false);
    expect(achievementSystem.importProgress(U2(), '{}')).toBe(true);
    void achievementSystem.resetUser(U2());
  });

  it('订阅监听器异常被捕获', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const unsub = achievementSystem.subscribe(() => { throw new Error('x'); });
    achievementSystem.updateProgress(U, 'songs_played', 1);
    expect(errSpy).toHaveBeenCalled();
    unsub();
    errSpy.mockRestore();
  });

  it('默认导出与具名导出是同一实例', () => {
    expect(defaultSystem).toBe(achievementSystem);
  });
});

function U2(): string {
  return 'user-achievement-test-2';
}
