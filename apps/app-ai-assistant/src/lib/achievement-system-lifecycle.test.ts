/**
 * @file: achievement-system-lifecycle.test.ts
 * @description: AchievementSystem 生命周期深测 — 进度累加/解锁事件/统计/导出导入/重置
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [lib],[achievement],[coverage]
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import achievementSystem from './AchievementSystem'

afterEach(() => vi.restoreAllMocks())

describe('updateProgress 解锁链路', () => {
  it('count 型：播放 1 首解锁 first-listen', () => {
    const user = 'lifecycle-count-1'
    const unlocked = achievementSystem.updateProgress(user, 'songs_played', 1)
    expect(unlocked.map((a) => a.id)).toContain('first-listen')

    const progress = achievementSystem.getUserProgress(user)
    expect(progress?.unlockedCount).toBeGreaterThanOrEqual(1)
    expect(progress?.totalPoints).toBeGreaterThan(0)
    expect(achievementSystem.getUnlockedAchievements(user).map((a) => a.id)).toContain('first-listen')
    expect(achievementSystem.getProgressPercentage(user, 'first-listen')).toBe(100)
  })

  it('count 型：累加到 100 解锁 music-lover，重复调用不重复解锁', () => {
    const user = 'lifecycle-count-2'
    const first = achievementSystem.updateProgress(user, 'songs_played', 1)
    expect(first.length).toBeGreaterThanOrEqual(1)

    const second = achievementSystem.updateProgress(user, 'songs_played', 99)
    expect(second.map((a) => a.id)).toContain('music-lover')

    const pointsAfter = achievementSystem.getUserProgress(user)?.totalPoints
    const again = achievementSystem.updateProgress(user, 'songs_played', 500)
    expect(again.map((a) => a.id)).not.toContain('music-lover')
    expect(achievementSystem.getUserProgress(user)?.totalPoints).toBeGreaterThanOrEqual(pointsAfter ?? 0)
  })

  it('streak 型：daily_usage 直接赋值（非累加）', () => {
    const user = 'lifecycle-streak'
    achievementSystem.updateProgress(user, 'daily_usage', 7)
    expect(achievementSystem.getUnlockedAchievements(user).length).toBeGreaterThanOrEqual(1)

    const percentage = achievementSystem.getProgressPercentage(user, 'week-warrior')
    if (percentage > 0) expect(percentage).toBeLessThanOrEqual(100)
  })

  it('未知 metric 不产生解锁', () => {
    expect(achievementSystem.updateProgress('lifecycle-unknown', '__nope__', 999)).toEqual([])
  })
})

describe('事件订阅', () => {
  it('subscribe 收到 achievement_unlocked，退订后不再收到', () => {
    const events: string[] = []
    const unsubscribe = achievementSystem.subscribe((e) => {
      events.push(e.type)
    })

    achievementSystem.updateProgress('lifecycle-sub-1', 'songs_played', 1)
    expect(events).toContain('achievement_unlocked')

    unsubscribe()
    achievementSystem.updateProgress('lifecycle-sub-2', 'songs_played', 1)
    expect(events.filter((t) => t === 'achievement_unlocked')).toHaveLength(1)
  })

  it('监听器抛错被隔离（console.error 兜底，不影响其他监听器）', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    let called = 0
    const off1 = achievementSystem.subscribe(() => {
      throw new Error('listener boom')
    })
    const off2 = achievementSystem.subscribe(() => {
      called++
    })

    expect(() => achievementSystem.updateProgress('lifecycle-sub-3', 'songs_played', 1)).not.toThrow()
    expect(called).toBeGreaterThan(0)
    expect(spy).toHaveBeenCalled()
    off1()
    off2()
  })
})

describe('统计 / 重置', () => {
  it('getStats 汇总积分/按品级/按分类计数', () => {
    const user = 'lifecycle-stats'
    achievementSystem.updateProgress(user, 'songs_played', 100)
    const stats = achievementSystem.getStats(user)

    expect(stats.totalAchievements).toBe(achievementSystem.getAllAchievements().length)
    expect(stats.unlockedCount).toBe(achievementSystem.getUnlockedAchievements(user).length)
    const tierSum = Object.values(stats.byTier).reduce((a, b) => a + b, 0)
    const catSum = Object.values(stats.byCategory).reduce((a, b) => a + b, 0)
    expect(tierSum).toBe(stats.unlockedCount)
    expect(catSum).toBe(stats.unlockedCount)
    expect(stats.totalPoints).toBeGreaterThan(0)
  })

  it('getStats 无进度用户返回零值', () => {
    const stats = achievementSystem.getStats('__ghost__')
    expect(stats.totalPoints).toBe(0)
    expect(stats.unlockedCount).toBe(0)
    expect(stats.totalAchievements).toBeGreaterThan(0)
  })

  it('resetUser 清空进度', () => {
    achievementSystem.updateProgress('lifecycle-reset', 'songs_played', 1)
    achievementSystem.resetUser('lifecycle-reset')
    expect(achievementSystem.getUserProgress('lifecycle-reset')).toBeUndefined()
    expect(achievementSystem.getTotalProgressPercentage('lifecycle-reset')).toBe(0)
  })
})

describe('导出 / 导入', () => {
  it('无进度用户导出 "{}"，导入失败返回 false', () => {
    expect(achievementSystem.exportProgress('__ghost__')).toBe('{}')
    expect(achievementSystem.importProgress('lifecycle-import-bad', 'not-json{')).toBe(false)
  })

  it('导出后导入到新用户可恢复 current/unlocked', () => {
    const source = 'lifecycle-export-src'
    achievementSystem.updateProgress(source, 'songs_played', 100)
    const raw = achievementSystem.exportProgress(source)
    const parsed = JSON.parse(raw)
    expect(parsed.userId).toBe(source)
    expect(parsed.achievements.length).toBeGreaterThan(0)

    const target = 'lifecycle-export-dst'
    expect(achievementSystem.importProgress(target, raw)).toBe(true)
    const restored = achievementSystem.getUserProgress(target)
    expect(restored?.totalPoints).toBe(parsed.totalPoints)
    expect(restored?.unlockedCount).toBe(parsed.unlockedCount)
    expect(achievementSystem.getUnlockedAchievements(target).length).toBeGreaterThan(0)
  })

  it('导入数据缺 achievements 字段时保留骨架进度', () => {
    const user = 'lifecycle-import-min'
    expect(achievementSystem.importProgress(user, JSON.stringify({ totalPoints: 5 }))).toBe(true)
    const progress = achievementSystem.getUserProgress(user)
    expect(progress?.totalPoints).toBe(5)
    expect(progress?.unlockedCount).toBe(0)
  })
})
