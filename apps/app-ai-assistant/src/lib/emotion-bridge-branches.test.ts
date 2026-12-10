/**
 * @file: emotion-bridge-branches.test.ts
 * @description: EmotionMusicBridge 分支矩阵 — 情感极性/行为模式/九类情绪判定/推荐打分/音乐动作建议
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [lib],[emotion],[branches]
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import emotionMusicBridge from './EmotionMusicBridge'
import musicEventBus from './MusicEventBus'

const FAST = { clickFrequency: 50, dwellTime: 5, scrollSpeed: 200, typingSpeed: 150 }
const CALM = { clickFrequency: 1, dwellTime: 5, scrollSpeed: 10, typingSpeed: 10 }
const HESITANT = { clickFrequency: 5, dwellTime: 60, scrollSpeed: 50, typingSpeed: 50 }
const IMPATIENT = { clickFrequency: 20, dwellTime: 5, scrollSpeed: 50, typingSpeed: 50 }

beforeEach(() => {
  // 通过一次中性调用刷新单例当前情感，避免用例间串扰
  emotionMusicBridge.detectEmotion('普通文本')
})

describe('analyzeSentiment 关键词极性', () => {
  it('空/非字符串返回 0', () => {
    expect(emotionMusicBridge.analyzeSentiment('')).toBe(0)
    expect(emotionMusicBridge.analyzeSentiment(undefined as never)).toBe(0)
  })

  it('正向/负向/焦虑/困惑词叠加并夹在 [-1,1]', () => {
    expect(emotionMusicBridge.analyzeSentiment('开心 快乐 喜欢')).toBeGreaterThan(0)
    expect(emotionMusicBridge.analyzeSentiment('难过 失望')).toBeLessThan(0)
    expect(emotionMusicBridge.analyzeSentiment('焦虑 紧张')).toBeLessThan(0)
    expect(emotionMusicBridge.analyzeSentiment('困惑 迷茫')).toBeLessThan(0)

    const long = '开心 快乐 高兴 喜欢 满意 期待 幸福 兴奋 温暖 感动 Happy great excellent'
    expect(emotionMusicBridge.analyzeSentiment(long)).toBeLessThanOrEqual(1)
    expect(emotionMusicBridge.analyzeSentiment(long)).toBeGreaterThan(0)
  })

  it('中性文本为 0', () => {
    expect(emotionMusicBridge.analyzeSentiment('今天处理了一批任务')).toBe(0)
  })
})

describe('analyzeBehavior 行为标记', () => {
  it('四项阈值标记', () => {
    expect(emotionMusicBridge.analyzeBehavior(FAST)).toEqual({
      isImpatient: true,
      isHesitant: false,
      isRushed: true,
      isTypingFast: true,
    })
    expect(emotionMusicBridge.analyzeBehavior(CALM)).toEqual({
      isImpatient: false,
      isHesitant: false,
      isRushed: false,
      isTypingFast: false,
    })
    expect(emotionMusicBridge.analyzeBehavior(HESITANT).isHesitant).toBe(true)
  })

  it('typingSpeed 缺省 → isTypingFast=false', () => {
    const { typingSpeed: _omit, ...rest } = CALM
    expect(emotionMusicBridge.analyzeBehavior(rest as never).isTypingFast).toBe(false)
  })
})

describe('detectEmotion 判定矩阵', () => {
  it('强正向 + 急促 → excited；强正向平稳 → happy', () => {
    expect(emotionMusicBridge.detectEmotion('开心 高兴 快乐', FAST as never).type).toBe('excited')
    const happy = emotionMusicBridge.detectEmotion('开心 高兴', CALM as never)
    expect(happy.type).toBe('happy')
    expect(happy.confidence).toBe(0.75)
  })

  it('强负向 + 急躁 → angry；强负向平稳 → sad', () => {
    expect(emotionMusicBridge.detectEmotion('非常难过失望透顶', IMPATIENT as never).type).toBe('angry')
    expect(emotionMusicBridge.detectEmotion('非常难过失望透顶', CALM as never).type).toBe('sad')
  })

  it('轻度负向 → anxious；轻度正向 → calm', () => {
    const anxious = emotionMusicBridge.detectEmotion('有点焦虑')
    expect(anxious.type).toBe('anxious')
    expect(anxious.intensity).toBe(0.6)

    const calm = emotionMusicBridge.detectEmotion('开心', CALM as never)
    expect(calm.type).toBe('calm')
  })

  it('无极性但行为迟疑 → confused；全无信号 → neutral', () => {
    const confused = emotionMusicBridge.detectEmotion('处理任务', HESITANT as never)
    expect(confused.type).toBe('confused')
    expect(confused.confidence).toBe(0.6)

    const neutral = emotionMusicBridge.detectEmotion('处理任务')
    expect(neutral.type).toBe('neutral')
  })

  it('情感类型变化时广播 emotion:changed', () => {
    const changes: string[] = []
    const off = musicEventBus.subscribe('emotion:changed', (e) => {
      changes.push(String((e.payload as { currentEmotion?: string }).currentEmotion))
    })

    emotionMusicBridge.detectEmotion('非常开心满意')
    emotionMusicBridge.detectEmotion('非常难过失望')
    expect(changes.length).toBeGreaterThan(0)
    off()
  })

  it('历史超过 50 条滚动裁剪', () => {
    for (let i = 0; i < 55; i++) {
      emotionMusicBridge.detectEmotion(`第${i}条`)
    }
    expect(emotionMusicBridge.getEmotionHistory().length).toBeLessThanOrEqual(50)
    expect(emotionMusicBridge.getCurrentEmotion()).not.toBeNull()
  })
})

describe('推荐与动作建议', () => {
  it('未知情感回退 neutral 映射', () => {
    const mapping = emotionMusicBridge.getMusicRecommendation('__nope__' as never)
    expect(mapping.emotion).toBe('neutral')
  })

  it('逐曲打分：全命中 > 部分命中 > 全不命中，理由文案递进', () => {
    const full = emotionMusicBridge.getRecommendedTracksForEmotion('happy', [
      { id: 1, title: 'pop', genre: 'pop', tempo: 120, energy: 75, valence: 85 },
      { id: 2, title: 'bare', genre: 'metal', tempo: 40, energy: 5, valence: 5 },
      { id: 3, title: 'meta-less' },
    ])
    expect(full[0].id).toBe(1)
    expect(full[0].score).toBeCloseTo(1, 5)
    expect(full[0].reason).toContain('音乐风格')
    expect(full[2].score).toBe(0)
    expect(full[2].reason).toBe('推荐曲目')
  })

  it('仅节奏/能量/效价命中各自加分', () => {
    const r = emotionMusicBridge.getRecommendedTracksForEmotion('sad', [
      { id: 'tempo', title: 't', tempo: 75 },
      { id: 'energy', title: 'e', energy: 35 },
      { id: 'valence', title: 'v', valence: 30 },
    ])
    const byId = Object.fromEntries(r.map((x) => [String(x.id), x.score]))
    expect(byId.tempo).toBeCloseTo(0.25, 5)
    expect(byId.energy).toBeCloseTo(0.2, 5)
    expect(byId.valence).toBeCloseTo(0.15, 5)
  })

  it('suggestMusicAction 覆盖 sad/anxious/angry/happy/excited/neutral 六类', () => {
    expect(emotionMusicBridge.suggestMusicAction('sad')).toMatchObject({ action: 'change_playlist', playlistType: 'healing' })
    expect(emotionMusicBridge.suggestMusicAction('anxious')).toMatchObject({ action: 'change_playlist', playlistType: 'healing' })
    expect(emotionMusicBridge.suggestMusicAction('angry')).toMatchObject({ action: 'change_playlist', playlistType: 'release' })
    expect(emotionMusicBridge.suggestMusicAction('happy').action).toBe('play')
    expect(emotionMusicBridge.suggestMusicAction('excited').action).toBe('play')

    const neutral = emotionMusicBridge.suggestMusicAction('neutral')
    expect(['play', 'pause', 'change_playlist']).toContain(neutral.action)
    expect(neutral.reason).toBeTypeOf('string')
  })

  it('getCurrentEmotion/getEmotionHistory 返回快照（外部修改不影响内部）', () => {
    const history = emotionMusicBridge.getEmotionHistory()
    history.push({ type: 'happy', confidence: 1, intensity: 1, timestamp: 0 })
    expect(emotionMusicBridge.getEmotionHistory().length).not.toBe(history.length)
    vi.restoreAllMocks()
  })
})
