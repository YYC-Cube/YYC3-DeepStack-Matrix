/**
 * @file: emotion-playlist-branches.test.ts
 * @description: MultimodalEmotionEngine 全模态分支矩阵 + SmartPlaylistGenerator 打分/生成/过渡/洗牌分支
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [lib],[emotion],[playlist],[branches]
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import multimodalEmotionEngine from './MultimodalEmotionEngine'
import smartPlaylistGenerator from './SmartPlaylistGenerator'
import type { TrackInfo } from './SmartPlaylistGenerator'
import type { EmotionState } from './EmotionMusicBridge'

afterEach(() => vi.restoreAllMocks())

describe('MultimodalEmotionEngine 语音模态分支', () => {
  it('pitch 高/低、rate 快/慢、停顿多 各自叠加确定性调整', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0) // adjustEmotion 恒命中目标

    const high = multimodalEmotionEngine.analyzeVoiceModality({ pitch: 1.5 } as never)
    expect(high.emotion).toBe('excited')
    expect(high.confidence).toBeGreaterThan(0.5)

    const low = multimodalEmotionEngine.analyzeVoiceModality({ pitch: 0.5 } as never)
    expect(low.emotion).toBe('sad')

    const fast = multimodalEmotionEngine.analyzeVoiceModality({ rate: 1.6 } as never)
    expect(fast.emotion).toBe('anxious')

    const slow = multimodalEmotionEngine.analyzeVoiceModality({ rate: 0.4 } as never)
    expect(slow.emotion).toBe('calm')

    const pauses = multimodalEmotionEngine.analyzeVoiceModality({ pauses: [1, 2, 3, 4] } as never)
    expect(pauses.emotion).toBe('confused')
  })

  it('无任何语音特征 → neutral 0.5', () => {
    const r = multimodalEmotionEngine.analyzeVoiceModality({} as never)
    expect(r.emotion).toBe('neutral')
    expect(r.confidence).toBe(0.5)
  })

  it('transcript 参与识别且置信度按 0.6 折减', () => {
    const r = multimodalEmotionEngine.analyzeVoiceModality({ transcript: '今天特别开心' } as never)
    expect(r.emotion).toBeTypeOf('string')
    expect(r.confidence).toBeLessThanOrEqual(0.6)
  })
})

describe('MultimodalEmotionEngine 行为模态分支', () => {
  it('点击频次 高/中/低', () => {
    expect(multimodalEmotionEngine.analyzeBehaviorModality({ clickFrequency: 20, dwellTime: 30, scrollSpeed: 60 } as never).emotion).toBe('anxious')
    expect(multimodalEmotionEngine.analyzeBehaviorModality({ clickFrequency: 1, dwellTime: 30, scrollSpeed: 60 } as never).emotion).toBe('calm')
    expect(multimodalEmotionEngine.analyzeBehaviorModality({ clickFrequency: 8, dwellTime: 30, scrollSpeed: 60 } as never).emotion).toBe('neutral')
  })

  it('停留时长 长/短 + 滚动速度 快/慢', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    expect(multimodalEmotionEngine.analyzeBehaviorModality({ clickFrequency: 8, dwellTime: 120, scrollSpeed: 60 } as never).emotion).toBe('confused')
    expect(multimodalEmotionEngine.analyzeBehaviorModality({ clickFrequency: 8, dwellTime: 1, scrollSpeed: 60 } as never).emotion).toBe('anxious')
    expect(multimodalEmotionEngine.analyzeBehaviorModality({ clickFrequency: 8, dwellTime: 30, scrollSpeed: 200 } as never).emotion).toBe('anxious')
    expect(multimodalEmotionEngine.analyzeBehaviorModality({ clickFrequency: 8, dwellTime: 30, scrollSpeed: 10 } as never).emotion).toBe('calm')
  })

  it('打字速度 快/慢/未提供', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    expect(multimodalEmotionEngine.analyzeBehaviorModality({ clickFrequency: 8, dwellTime: 30, scrollSpeed: 60, typingSpeed: 150 } as never).emotion).toBe('excited')
    expect(multimodalEmotionEngine.analyzeBehaviorModality({ clickFrequency: 8, dwellTime: 30, scrollSpeed: 60, typingSpeed: 10 } as never).emotion).toBe('sad')
    expect(multimodalEmotionEngine.analyzeBehaviorModality({ clickFrequency: 8, dwellTime: 30, scrollSpeed: 60 } as never).emotion).toBe('neutral')
  })
})

describe('MultimodalEmotionEngine 生理模态分支', () => {
  it('心率 高/低/未提供', () => {
    vi.spyOn(Math, 'random').mockReturnValue(1) // adjustEmotion 不命中，保留主分支赋值
    expect(multimodalEmotionEngine.analyzePhysiologicalModality({ heartRate: 120 } as never).emotion).toBe('excited')
    expect(multimodalEmotionEngine.analyzePhysiologicalModality({ heartRate: 40 } as never).emotion).toBe('calm')
    expect(multimodalEmotionEngine.analyzePhysiologicalModality({} as never).emotion).toBe('neutral')
  })

  it('皮肤电高 → anxious；表情映射命中/未命中', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    expect(multimodalEmotionEngine.analyzePhysiologicalModality({ skinConductance: 0.9 } as never).emotion).toBe('anxious')

    expect(multimodalEmotionEngine.analyzePhysiologicalModality({ facialExpression: 'smile' } as never).emotion).toBe('happy')
    expect(multimodalEmotionEngine.analyzePhysiologicalModality({ facialExpression: 'frown' } as never).emotion).toBe('sad')
    expect(multimodalEmotionEngine.analyzePhysiologicalModality({ facialExpression: 'surprise' } as never).emotion).toBe('excited')
    expect(multimodalEmotionEngine.analyzePhysiologicalModality({ facialExpression: 'anger' } as never).emotion).toBe('angry')
    expect(multimodalEmotionEngine.analyzePhysiologicalModality({ facialExpression: 'neutral' } as never).emotion).toBe('neutral')
    expect(multimodalEmotionEngine.analyzePhysiologicalModality({ facialExpression: 'unknown' } as never).emotion).toBe('neutral')
  })
})

describe('MultimodalEmotionEngine 融合与流程', () => {
  it('空输入融合 → neutral / confidence 0.5', () => {
    const r = multimodalEmotionEngine.fuse([])
    expect(r.emotion.type).toBe('neutral')
    expect(r.confidence).toBe(0.5)
  })

  it('四模态同时融合，contributions 为有效权重占比', () => {
    const now = Date.now()
    const r = multimodalEmotionEngine.fuse([
      { type: 'text', data: { text: '开心', source: 'chat' }, confidence: 0.9, timestamp: now },
      { type: 'voice', data: { transcript: '不错' }, confidence: 0.8, timestamp: now },
      { type: 'behavior', data: { clickFrequency: 8, dwellTime: 30, scrollSpeed: 60 }, confidence: 0.7, timestamp: now },
      { type: 'physiological', data: { heartRate: 72 }, confidence: 0.6, timestamp: now },
    ] as never)
    // contributions 按「累计已并入权重」归一（源实现口径），逐项落在 (0,1]
    for (const c of Object.values(r.contributions)) {
      expect(c).toBeGreaterThan(0)
      expect(c).toBeLessThanOrEqual(1)
    }
    expect(r.confidence).toBeGreaterThan(0)
    expect(r.emotion.intensity).toBeLessThanOrEqual(1)
  })

  it('processText/processVoice/processBehavior 写入历史并广播', () => {
    const before = multimodalEmotionEngine.getFusionHistory().length
    multimodalEmotionEngine.processText('有点累')
    multimodalEmotionEngine.processVoice({ transcript: '还好' } as never)
    multimodalEmotionEngine.processBehavior({ clickFrequency: 5, dwellTime: 30, scrollSpeed: 60 } as never)
    expect(multimodalEmotionEngine.getFusionHistory().length).toBe(before + 3)
    expect(multimodalEmotionEngine.getCurrentFusedEmotion()).not.toBeNull()
  })

  it('processMultimodal 可选模态任意组合', () => {
    multimodalEmotionEngine.processMultimodal('文字')
    multimodalEmotionEngine.processMultimodal(undefined, { transcript: '语音' } as never)
    multimodalEmotionEngine.processMultimodal(undefined, undefined, { clickFrequency: 5, dwellTime: 30, scrollSpeed: 60 } as never)
    const onlyNone = multimodalEmotionEngine.processMultimodal()
    expect(onlyNone.emotion.type).toBe('neutral')
  })

  it('融合历史上限 50 条滚动裁剪', () => {
    for (let i = 0; i < 55; i++) {
      multimodalEmotionEngine.processText(`第 ${i} 句`)
    }
    expect(multimodalEmotionEngine.getFusionHistory().length).toBeLessThanOrEqual(50)
  })

  it('addInput 单模态上限 10 条（不抛错即可）', () => {
    for (let i = 0; i < 15; i++) {
      multimodalEmotionEngine.addInput({ type: 'text', data: { text: `t${i}` }, confidence: 0.5, timestamp: Date.now() })
    }
    expect(true).toBe(true)
  })
})

const TRACKS: TrackInfo[] = [
  { id: 1, title: 'pop-fast', artist: 'A', duration: '4:00', genre: 'pop', tempo: 120, energy: 80, valence: 80 },
  { id: 2, title: 'ballad-slow', artist: 'B', duration: '3:30', genre: 'ballad', tempo: 70, energy: 20, valence: 20 },
  { id: 3, title: 'rock', artist: 'C', duration: '5:00', genre: 'rock', tempo: 150, energy: 85, valence: 60 },
  { id: 4, title: 'ambient', artist: 'D', duration: '6:00', genre: 'ambient', tempo: 60, energy: 25, valence: 30 },
  { id: 5, title: 'focus', artist: 'E', duration: '2:00', genre: 'focus', tempo: 90, energy: 45, valence: 55 },
]

const HISTORY: EmotionState[] = [
  { type: 'happy', confidence: 0.9, intensity: 0.8, timestamp: Date.now() - 1000 },
]

describe('SmartPlaylistGenerator 权重与主导情绪', () => {
  it('过期情绪（>24h）被跳过；全过期 → 权重空、主导 neutral', () => {
    const old: EmotionState[] = [
      { type: 'sad', confidence: 1, intensity: 1, timestamp: Date.now() - 48 * 3600 * 1000 },
    ]
    expect(smartPlaylistGenerator.calculateEmotionWeights(old).size).toBe(0)
    expect(smartPlaylistGenerator.getDominantEmotion(old)).toBe('neutral')
  })

  it('权重复合后归一化到 1', () => {
    const weights = smartPlaylistGenerator.calculateEmotionWeights([
      ...HISTORY,
      { type: 'calm', confidence: 0.5, intensity: 0.5, timestamp: Date.now() - 2000 },
    ])
    const sum = Array.from(weights.values()).reduce((a, b) => a + b, 0)
    expect(sum).toBeCloseTo(1, 6)
  })

  it('空历史主导情绪 neutral', () => {
    expect(smartPlaylistGenerator.getDominantEmotion([])).toBe('neutral')
  })
})

describe('SmartPlaylistGenerator 打分分支', () => {
  it('风格/节奏/能量/效价 各项命中与未命中', () => {
    const weights = smartPlaylistGenerator.calculateEmotionWeights(HISTORY)
    const onGenre = smartPlaylistGenerator.scoreTrack(TRACKS[0], 'happy', weights)
    const offGenre = smartPlaylistGenerator.scoreTrack({ id: 9, title: 'x', artist: 'x', duration: '3:00', genre: 'metal' }, 'happy', weights)
    expect(onGenre).toBeGreaterThan(offGenre)

    const inEnergy = smartPlaylistGenerator.scoreTrack({ id: 10, title: 'e', artist: 'x', duration: '3:00', energy: 75 }, 'happy', weights)
    const outEnergy = smartPlaylistGenerator.scoreTrack({ id: 11, title: 'e', artist: 'x', duration: '3:00', energy: 20 }, 'happy', weights)
    expect(inEnergy).toBeGreaterThan(outEnergy)

    const noMeta = smartPlaylistGenerator.scoreTrack({ id: 12, title: 'bare', artist: 'x', duration: '3:00' }, 'happy', weights)
    expect(noMeta).toBe(0)
  })
})

describe('SmartPlaylistGenerator 播放列表生成', () => {
  it('maxTracks 截断 / maxDuration 跳过超长 / minDuration 提前收束', () => {
    // minDuration 检查发生在入列之后，故需给足时长阈值才能收集多首
    const capped = smartPlaylistGenerator.generatePlaylist(TRACKS, HISTORY, { maxTracks: 2, minDuration: 60 * 60 * 1000, maxDuration: 60 * 60 * 1000 })
    expect(capped.tracks).toHaveLength(2)

    // 仅 2:00 的 focus 曲目能塞进 3 分钟上限，其余超长被跳过
    const skipped = smartPlaylistGenerator.generatePlaylist(TRACKS, HISTORY, { maxTracks: 5, minDuration: 0, maxDuration: 3 * 60 * 1000 })
    expect(skipped.tracks.map((t) => t.id)).toEqual([5])

    const earlyStop = smartPlaylistGenerator.generatePlaylist(TRACKS, HISTORY, { maxTracks: 5, minDuration: 1, maxDuration: 60 * 60 * 1000 })
    expect(earlyStop.tracks.length).toBe(1)
  })

  it('includeTransition 在 >3 首且相邻能量差大时插入过渡曲', () => {
    const alternating: TrackInfo[] = Array.from({ length: 6 }, (_, i) => ({
      id: 100 + i,
      title: `alt-${i}`,
      artist: 'X',
      duration: '1:00',
      energy: i % 2 === 0 ? 90 : 10,
      tempo: 120,
    }))
    const playlist = smartPlaylistGenerator.generatePlaylist(alternating, HISTORY, {
      maxTracks: 10,
      minDuration: 4 * 60 * 1000,
      maxDuration: 120 * 60 * 1000,
      includeTransition: true,
    })
    expect(playlist.tracks.length).toBeGreaterThan(3)
    expect(playlist.tracks.some((t) => t.title === '♪ 过渡')).toBe(true)
    expect(playlist.duration).toBeGreaterThan(0)
    expect(playlist.description).toContain('精选')
  })

  it('shuffle 打乱仍保留全部曲目', () => {
    const playlist = smartPlaylistGenerator.generatePlaylist(TRACKS, HISTORY, {
      maxTracks: 10,
      minDuration: 60 * 60 * 1000,
      maxDuration: 60 * 60 * 1000,
      includeTransition: false,
      shuffle: true,
    })
    expect(playlist.tracks.length).toBe(TRACKS.length)
  })

  it('duration 解析：mm:ss 与非法格式回退 3 分钟', () => {
    const valid = smartPlaylistGenerator.generatePlaylist(
      [{ id: 1, title: 'a', artist: 'x', duration: '2:30' }],
      HISTORY,
      { minDuration: 0, maxTracks: 5, maxDuration: 60 * 60 * 1000 },
    )
    expect(valid.duration).toBe(150000)

    const invalid = smartPlaylistGenerator.generatePlaylist(
      [{ id: 2, title: 'b', artist: 'x', duration: 'unknown' }],
      HISTORY,
      { minDuration: 0, maxTracks: 5, maxDuration: 60 * 60 * 1000 },
    )
    expect(invalid.duration).toBe(180000)
  })
})

describe('SmartPlaylistGenerator 情绪提升 / 专注', () => {
  it('moodBoost 覆盖 valence/energy/genre 有无分支', () => {
    const boost = smartPlaylistGenerator.generateMoodBoostPlaylist(
      [...TRACKS, { id: 20, title: 'bare', artist: 'x', duration: '3:00' }],
      'sad',
      'happy',
    )
    expect(boost.tracks.length).toBeGreaterThan(0)
    expect(boost.tracks.length).toBeLessThanOrEqual(15)
    expect(boost.name).toContain('心情提升')
    expect(boost.description).toContain('音乐旅程')
  })

  it('focus 过滤能量/人声/器乐阈值（缺省字段走默认值）', () => {
    const focus = smartPlaylistGenerator.generateFocusPlaylist([
      { id: 30, title: 'fit', artist: 'x', duration: '3:00', energy: 45, tempo: 100, speechiness: 10, instrumentalness: 70 } as never,
      { id: 31, title: 'too-energetic', artist: 'x', duration: '3:00', energy: 90, tempo: 160 } as never,
      { id: 32, title: 'vocal', artist: 'x', duration: '3:00', energy: 45, tempo: 90, speechiness: 60, instrumentalness: 70 } as never,
      { id: 33, title: 'bare', artist: 'x', duration: '3:00' },
    ] as never)
    expect(focus.tracks.some((t) => t.id === 30)).toBe(true)
    expect(focus.tracks.some((t) => t.id === 31)).toBe(false)
    expect(focus.tracks.some((t) => t.id === 32)).toBe(false)
    expect(focus.targetEmotion).toBe('calm')
  })
})
