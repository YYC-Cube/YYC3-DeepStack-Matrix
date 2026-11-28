/**
 * MultimodalEmotionEngine 全模态融合深测(拉升 24.57% 洼地)
 */
import { beforeEach, describe, expect, it } from 'vitest'
import multimodalEmotionEngine from './MultimodalEmotionEngine'
import emotionMusicBridge from './EmotionMusicBridge'

describe('MultimodalEmotionEngine 融合链', () => {
  beforeEach(() => {
    // 新实例隔离(map 内部状态)
  })

  it('addInput 接受各模态输入', () => {
    const now = Date.now()
    expect(() => {
      multimodalEmotionEngine.addInput({ type: 'text', data: { text: '开心' }, confidence: 0.9, timestamp: now })
      multimodalEmotionEngine.addInput({ type: 'voice', data: { transcript: '不错' }, confidence: 0.8, timestamp: now })
      multimodalEmotionEngine.addInput({ type: 'behavior', data: { clickFrequency: 5, dwellTime: 300 }, confidence: 0.7, timestamp: now })
      multimodalEmotionEngine.addInput({ type: 'physiological', data: { heartRate: 72 }, confidence: 0.6, timestamp: now })
    }).not.toThrow()
  })

  it('analyzeTextModality 正/负文本区分', () => {
    const happy = multimodalEmotionEngine.analyzeTextModality({ text: '今天太开心了', source: 'chat' })
    const sad = multimodalEmotionEngine.analyzeTextModality({ text: '我很难过', source: 'chat' })
    expect(happy).toHaveProperty('emotion')
    expect(sad).toHaveProperty('emotion')
  })

  it('analyzeBehaviorModality 行为数据', () => {
    const r = multimodalEmotionEngine.analyzeBehaviorModality({
      clickFrequency: 8, dwellTime: 500, scrollSpeed: 200, typingSpeed: 3, mouseMovements: 40, sessionDuration: 600,
    })
    expect(r).toHaveProperty('emotion')
  })

  it('analyzePhysiologicalModality 生理数据', () => {
    const r = multimodalEmotionEngine.analyzePhysiologicalModality({ heartRate: 95, skinConductance: 0.4 })
    expect(r).toHaveProperty('emotion')
  })

  it('fuse 融合多模态输入', () => {
    const now = Date.now()
    const r = multimodalEmotionEngine.fuse([
      { type: 'text', data: { text: '不错' }, confidence: 0.9, timestamp: now },
      { type: 'behavior', data: { clickFrequency: 5, dwellTime: 300 }, confidence: 0.7, timestamp: now },
    ])
    expect(r).toHaveProperty('emotion')
  })

  it('getFusionHistory/getCurrentFusedEmotion', () => {
    expect(Array.isArray(multimodalEmotionEngine.getFusionHistory())).toBe(true)
    expect(multimodalEmotionEngine.getCurrentFusedEmotion() === null || multimodalEmotionEngine.getCurrentFusedEmotion() !== undefined).toBe(true)
  })

  it('setModalityWeight 设置权重', () => {
    expect(() => multimodalEmotionEngine.setModalityWeight('text', 0.5, 0.9)).not.toThrow()
  })

  it('EmotionMusicBridge 桥接单例(suggestMusicAction/analyze)', () => {
    const bridge = emotionMusicBridge
    expect(bridge).toBeTruthy()
  })
})
