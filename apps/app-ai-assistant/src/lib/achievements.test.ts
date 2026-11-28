import { beforeEach, describe, expect, it } from 'vitest'
import achievementSystem, { achievementSystem as system } from './AchievementSystem'

describe('AchievementSystem(成就系统)', () => {
  beforeEach(() => {
    // 单例内部 map 无法直接清空;查询类测试天然幂等
  })

  it('getAllAchievements 非空且含核心成就', () => {
    const all = achievementSystem.getAllAchievements()
    expect(all.length).toBeGreaterThan(0)
    expect(system.getAchievement('first-listen')).toBeDefined()
  })

  it('分类/品级过滤查询', () => {
    const byCat = achievementSystem.getAchievementsByCategory('listening')
    expect(byCat.length).toBeGreaterThan(0)
    const byTier = achievementSystem.getAchievementsByTier('bronze')
    expect(byTier.length).toBeGreaterThan(0)
    expect(achievementSystem.getVisibleAchievements().length).toBeGreaterThan(0)
  })

  it('品级颜色与积分映射', () => {
    expect(achievementSystem.getTierColor('gold')).toMatch(/^#|^rgba/)
    expect(achievementSystem.getTierPoints('bronze')).toBeGreaterThanOrEqual(0)
  })

  it('用户进度查询(未解锁用户返回 undefined/空)', () => {
    expect(achievementSystem.getUserProgress('ghost-user')).toBeUndefined()
    expect(Array.isArray(achievementSystem.getUserAchievements('ghost-user'))).toBe(true)
    expect(achievementSystem.getUnlockedAchievements('ghost-user')).toEqual([])
  })

  it('getProgressPercentage 对未知成就返回安全值', () => {
    const p = achievementSystem.getProgressPercentage('ghost-user', 'first-listen')
    expect(typeof p).toBe('number')
  })
})
