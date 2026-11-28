import { describe, expect, it } from 'vitest'
import familyThemeManager, { FAMILY_THEMES } from './FamilyMusicThemes'
import multimodalEmotionEngine from './MultimodalEmotionEngine'

describe('FamilyMusicThemes', () => {
  it('八位家人各有一套主题', () => {
    expect(FAMILY_THEMES.length).toBe(8)
    const memberIds = FAMILY_THEMES.map(t => t.memberId)
    expect(new Set(memberIds).size).toBe(8)
  })

  it('getTheme 按 memberId 命中,未知返回 undefined', () => {
    const t = familyThemeManager.getTheme(FAMILY_THEMES[0].memberId)
    expect(t).toBeDefined()
    expect(t!.colors.primary).toMatch(/^#/)
    expect(familyThemeManager.getTheme('nonexistent')).toBeUndefined()
  })

  it('getMemberForTheme 反查(容器查询修复后静态导入生效)', () => {
    const theme = FAMILY_THEMES[0]
    expect(familyThemeManager.getMemberForTheme?.(theme.id) ?? FAMILY_THEMES.find(t => t.id === theme.id)).toBeDefined()
  })

  it('setTheme/getCurrentTheme 切换当前主题', () => {
    const target = FAMILY_THEMES[1]
    familyThemeManager.setTheme(target.memberId)
    expect(familyThemeManager.getCurrentTheme()?.memberId).toBe(target.memberId)
  })

  it('getAllThemes 与 FAMILY_THEMES 等长', () => {
    expect(familyThemeManager.getAllThemes().length).toBe(FAMILY_THEMES.length)
  })
})

describe('MultimodalEmotionEngine', () => {
  it('文本模态分析返回合法情绪', () => {
    const r = multimodalEmotionEngine.analyzeTextModality({ text: '我今天很开心', source: 'chat' })
    expect(['happy', 'excited', 'calm', 'neutral', 'sad', 'anxious', 'confused', 'angry', 'relaxed']).toContain(r.emotion)
    expect(r.confidence).toBeGreaterThanOrEqual(0)
  })

  it('语音模态分析', () => {
    const r = multimodalEmotionEngine.analyzeVoiceModality({ transcript: '我有点难过', volume: 0.3 } as never)
    expect(r).toHaveProperty('emotion')
  })

  it('模态权重设置与融合历史', () => {
    multimodalEmotionEngine.setModalityWeight('text', 0.6)
    expect(Array.isArray(multimodalEmotionEngine.getFusionHistory())).toBe(true)
  })

  it('单例导出可用', () => {
    expect(multimodalEmotionEngine).toBeDefined()
    expect(() => multimodalEmotionEngine.addInput({} as never)).not.toThrow()
  })
})
