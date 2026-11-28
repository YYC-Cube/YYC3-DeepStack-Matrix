/**
 * VoiceProfileManager + AchievementSystem 深测(两大 0/低覆盖逻辑块)
 * 注:synthesize(语音合成)依赖浏览器 SpeechSynthesisUtterance 生命周期,
 * jsdom 下挂起,不在此测;浏览器内由视觉链路覆盖。
 */
import { describe, expect, it } from 'vitest'
import voiceProfileManager from './VoiceProfileManager'
import achievementSystem, { achievementSystem as system } from './AchievementSystem'

describe('VoiceProfileManager(语音档案)', () => {
  it('getProfile 按 memberId 命中,未知返回 undefined', () => {
    const all = voiceProfileManager.getAllProfiles()
    expect(all.length).toBeGreaterThan(0)
    const first = all[0]
    expect(voiceProfileManager.getProfile(first.memberId)).toBeDefined()
    expect(voiceProfileManager.getProfile('__nope__')).toBeUndefined()
  })

  it('getMember 返回家人档案', () => {
    const all = voiceProfileManager.getAllProfiles()
    expect(voiceProfileManager.getMember(all[0].memberId)).toBeDefined()
  })

  it('getVoiceSettings 返回语音参数', () => {
    const all = voiceProfileManager.getAllProfiles()
    const s = voiceProfileManager.getVoiceSettings(all[0].memberId)
    expect(s).toBeTruthy()
  })

  it('selectVoiceForMember 返回可用语音或 null(环境相关)', () => {
    const all = voiceProfileManager.getAllProfiles()
    const v = voiceProfileManager.selectVoiceForMember(all[0].memberId)
    expect(v === null || typeof v?.name === 'string').toBe(true)
  })

  it('queueSynthesis/stop/pause/resume 受控降级', () => {
    expect(() => voiceProfileManager.queueSynthesis({ text: 'x', memberId: 'navigator' })).not.toThrow()
    expect(() => voiceProfileManager.stop()).not.toThrow()
    expect(() => voiceProfileManager.pause()).not.toThrow()
    expect(() => voiceProfileManager.resume()).not.toThrow()
  })

  it('isSpeaking/getCurrentSpeaker 受控状态', () => {
    expect(typeof voiceProfileManager.isSpeaking()).toBe('boolean')
    const speaker = voiceProfileManager.getCurrentSpeaker()
    expect(speaker === null || typeof speaker === 'string').toBe(true)
  })

  it('generateAnnouncement 按类型生成问候文案', () => {
    const memberId = voiceProfileManager.getAllProfiles()[0]?.memberId
    const text = voiceProfileManager.generateAnnouncement(memberId, 'greeting')
    expect(typeof text).toBe('string')
  })

  it('getAllProfiles 与 VOICE_PROFILES 一致(八位家人)', () => {
    expect(voiceProfileManager.getAllProfiles().length).toBe(8)
  })
})

describe('AchievementSystem 深测(进度/解锁链路)', () => {
  const userId = 'deep-test-user'

  it('initializeUser 生成全成就进度骨架', () => {
    const p = achievementSystem.initializeUser(userId)
    expect(p.achievements.size).toBeGreaterThan(0)
    expect(p.totalPoints).toBeGreaterThanOrEqual(0)
  })

  it('getUserProgress/getUserAchievements/getUnlocked', () => {
    expect(achievementSystem.getUserProgress(userId)).toBeDefined()
    expect(achievementSystem.getUserAchievements(userId).length).toBeGreaterThan(0)
    expect(achievementSystem.getUnlockedAchievements(userId)).toEqual([])
  })

  it('getProgressPercentage 安全返回数值', () => {
    const firstId = achievementSystem.getAllAchievements()[0].id
    expect(achievementSystem.getProgressPercentage(userId, firstId)).toBeGreaterThanOrEqual(0)
    expect(achievementSystem.getProgressPercentage(userId, '__nope__')).toBe(0)
  })

  it('品级积分单调递增(bronze≤silver≤gold≤diamond≤legendary)', () => {
    const pts = ['bronze', 'silver', 'gold', 'diamond', 'legendary'].map(t =>
      achievementSystem.getTierPoints(t as never),
    )
    for (let i = 1; i < pts.length; i++) expect(pts[i]).toBeGreaterThanOrEqual(pts[i - 1])
  })

  it('system 别名导出与 default 同实例', () => {
    expect(system).toBe(achievementSystem)
  })
})
