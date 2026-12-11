/**
 * @file: voice-settings-emotion-cd.test.tsx
 * @description: CD 批次 C3 — VoiceProfileManager(合成/队列/播报) + familyThemeManager
 *   + useSettingsStore(开关/值/导入导出/广播) + useEmotionMusic(事件流/推荐/建议)
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [lib],[hooks],[voice],[settings],[emotion],[cd-coverage]
 */
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import voiceProfileManager from '../lib/VoiceProfileManager'
import familyThemeManager from '../lib/FamilyMusicThemes'
import { useSettingsStore } from '../hooks/useSettingsStore'
import { useEmotionMusic } from '../hooks/useEmotionMusic'
import musicEventBus from '@yyc3/ai-family/lib/MusicEventBus'
import emotionMusicBridge from '@yyc3/ai-family/lib/EmotionMusicBridge'
import { getSharedChannel } from '@yyc3-deepstack/core/broadcast-channel'

/* ============================================================
 * VoiceProfileManager
 * ============================================================ */

type UtteranceLike = {
  text: string
  pitch: number
  rate: number
  volume: number
  voice: unknown
  onend: (() => void) | null
  onerror: ((e: { error: string }) => void) | null
}

const created: UtteranceLike[] = []

class FakeUtterance implements UtteranceLike {
  text: string
  pitch = 1
  rate = 1
  volume = 1
  voice: unknown = null
  onend: (() => void) | null = null
  onerror: ((e: { error: string }) => void) | null = null
  constructor(text = '') {
    this.text = text
    created.push(this)
  }
}

const speak = vi.fn((u: FakeUtterance) => {
  setTimeout(() => u.onend?.(), 0)
})

function stubSpeech(voices: Array<{ name: string; lang: string }> = []): void {
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
  vi.stubGlobal('speechSynthesis', {
    getVoices: () => voices,
    speak,
    cancel: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    speaking: false,
  })
}

describe('VoiceProfileManager', () => {
  beforeEach(() => {
    created.length = 0
    speak.mockClear()
    stubSpeech()
    voiceProfileManager.stop()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    voiceProfileManager.stop()
  })

  it('八位家人档案齐全；未知成员安全回退', () => {
    expect(voiceProfileManager.getAllProfiles()).toHaveLength(8)
    expect(voiceProfileManager.getProfile('navigator')).toBeDefined()
    expect(voiceProfileManager.getProfile('__nope__')).toBeUndefined()
    expect(voiceProfileManager.getMember('navigator')).toBeDefined()
    expect(voiceProfileManager.getMember('__nope__')).toBeUndefined()
    expect(voiceProfileManager.getVoiceSettings('__nope__')).toEqual({ pitch: 1, rate: 1, volume: 1 })
    expect(voiceProfileManager.selectVoiceForMember('__nope__')).toBeNull()
  })

  it('语音选择：性别关键词命中/无中文回退 voices[0]/无语音 null', () => {
    const voices = [
      { name: 'Alice', lang: 'en-US' },
      { name: 'Girl Wang', lang: 'zh-CN' },
      { name: 'Boy Li', lang: 'zh-CN' },
    ]
    stubSpeech(voices)
    expect(voiceProfileManager.selectVoiceForMember('navigator')?.name).toBe('Girl Wang')
    expect(voiceProfileManager.selectVoiceForMember('master')?.name).toBe('Boy Li')

    stubSpeech([{ name: 'Alice', lang: 'en-US' }])
    expect(voiceProfileManager.selectVoiceForMember('navigator')?.name).toBe('Alice')

    stubSpeech([])
    expect(voiceProfileManager.selectVoiceForMember('navigator')).toBeNull()
  })

  it('synthesize：档案参数套用、显式参数优先、onend 复位说话人', async () => {
    const profile = voiceProfileManager.getProfile('navigator')!
    await voiceProfileManager.synthesize({ text: '你好', memberId: 'navigator' })
    const u1 = created.at(-1)!
    expect(u1.pitch).toBe(profile.pitch)
    expect(u1.rate).toBe(profile.rate)
    expect(voiceProfileManager.getCurrentSpeaker()).toBeNull()

    await voiceProfileManager.synthesize({ text: 'x', memberId: 'navigator', pitch: 0.1, rate: 0.2, volume: 0.3 })
    expect([created.at(-1)!.pitch, created.at(-1)!.rate, created.at(-1)!.volume]).toEqual([0.1, 0.2, 0.3])

    await voiceProfileManager.synthesize({ text: 'y' })
    expect([created.at(-1)!.pitch, created.at(-1)!.rate, created.at(-1)!.volume]).toEqual([1, 1, 1])
  })

  it('synthesize：onerror reject 复位；环境缺失 reject', async () => {
    const promise = voiceProfileManager.synthesize({ text: 'z', memberId: 'navigator' })
    created.at(-1)!.onerror?.({ error: 'interrupted' })
    await expect(promise).rejects.toThrow('Speech synthesis error')

    vi.stubGlobal('window', {})
    await expect(voiceProfileManager.synthesize({ text: 'n' })).rejects.toThrow('Speech synthesis not supported')
  })

  it('队列串行消费；stop/pause/resume/isSpeaking', async () => {
    voiceProfileManager.queueSynthesis({ text: 'a', memberId: 'navigator' })
    voiceProfileManager.queueSynthesis({ text: 'b', memberId: 'navigator' })
    await new Promise((r) => setTimeout(r, 20))
    expect(speak).toHaveBeenCalledTimes(2)

    voiceProfileManager.stop()
    expect(voiceProfileManager.getCurrentSpeaker()).toBeNull()
    expect(voiceProfileManager.isSpeaking()).toBe(false)

    const pause = vi.fn()
    const resume = vi.fn()
    vi.stubGlobal('speechSynthesis', {
      getVoices: () => [],
      speak,
      cancel: vi.fn(),
      pause,
      resume,
      speaking: true,
    })
    voiceProfileManager.pause()
    voiceProfileManager.resume()
    expect(pause).toHaveBeenCalled()
    expect(resume).toHaveBeenCalled()
    expect(voiceProfileManager.isSpeaking()).toBe(true)
  })

  it('generateAnnouncement：custom/三类模板/未知成员/未知类型', () => {
    expect(voiceProfileManager.generateAnnouncement('__nope__', 'greeting')).toBe('')
    expect(voiceProfileManager.generateAnnouncement('__nope__', 'custom', '自定义')).toBe('自定义')
    expect(voiceProfileManager.generateAnnouncement('navigator', 'custom', '你好呀')).toBe('你好呀')
    for (const type of ['greeting', 'farewell', 'encouragement'] as const) {
      expect(voiceProfileManager.generateAnnouncement('navigator', type).length).toBeGreaterThan(0)
    }
    expect(voiceProfileManager.generateAnnouncement('navigator', 'unknown' as never)).toBe('')
  })

  it('getMusicRecommendationContext：命中档案与未知回退', () => {
    const ctx = voiceProfileManager.getMusicRecommendationContext('navigator')
    expect(ctx.genres.length).toBeGreaterThan(0)
    expect(ctx.tempo).toHaveLength(2)
    expect(ctx.energy).toHaveLength(2)
    expect(ctx.style).toBeTypeOf('string')

    const fallback = voiceProfileManager.getMusicRecommendationContext('__nope__')
    expect(fallback).toEqual({ genres: ['pop'], tempo: [80, 120], energy: [50, 70], style: 'standard' })
  })
})

/* ============================================================
 * familyThemeManager
 * ============================================================ */

describe('familyThemeManager', () => {
  it('八套主题齐全；getTheme 命中与未知', () => {
    expect(familyThemeManager.getAllThemes()).toHaveLength(8)
    const first = familyThemeManager.getAllThemes()[0]
    expect(familyThemeManager.getTheme(first.memberId)?.memberId).toBe(first.memberId)
    expect(familyThemeManager.getTheme('__nope__')).toBeUndefined()
  })

  it('setTheme 切换当前主题并通知订阅者；未知返回 null', () => {
    const seen: string[] = []
    const off = familyThemeManager.subscribe((t) => seen.push(t.memberId))
    const theme = familyThemeManager.setTheme('navigator')
    expect(theme?.memberId).toBe('navigator')
    expect(familyThemeManager.getCurrentTheme()?.memberId).toBe('navigator')
    expect(seen).toEqual(['navigator'])

    expect(familyThemeManager.setTheme('__nope__')).toBeNull()
    off()
    familyThemeManager.setTheme('thinker')
    expect(seen).toEqual(['navigator'])
  })

  it('主题视觉字段完整（颜色/动画/背景/排版/播放器样式）', () => {
    const theme = familyThemeManager.getTheme('navigator')!
    expect(theme.colors.primary).toMatch(/^#/)
    expect(theme.animation.duration).toBeGreaterThan(0)
    expect(['gradient', 'image', 'animated']).toContain(theme.background.type)
    expect(theme.typography.fontFamily).toBeTypeOf('string')
    expect(theme.playerStyle.borderRadius).toBeTypeOf('string')
  })
})

/* ============================================================
 * useSettingsStore
 * ============================================================ */

describe('useSettingsStore', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('初始默认开关与值', () => {
    const { result } = renderHook(() => useSettingsStore())
    expect(result.current.settings).toHaveProperty('autoScale')
    expect(result.current.values).toHaveProperty('systemName')
    expect(typeof result.current.values.systemName).toBe('string')
  })

  it('toggleSetting/updateValue/updateValues 落盘', () => {
    const { result } = renderHook(() => useSettingsStore())
    const key = Object.keys(result.current.settings)[0]!
    const before = result.current.settings[key as keyof typeof result.current.settings]
    act(() => result.current.toggleSetting(key as never))
    expect(result.current.settings[key as keyof typeof result.current.settings]).toBe(!before)
    expect(localStorage.getItem('yyc3_system_settings')).not.toBeNull()

    act(() => result.current.updateValue('systemName', 'CD 系统'))
    expect(result.current.values.systemName).toBe('CD 系统')

    act(() => result.current.updateValues({ language: 'en-US', timezone: 'UTC' }))
    expect(result.current.values.language).toBe('en-US')
    expect(result.current.values.timezone).toBe('UTC')
  })

  it('resetSettings 恢复默认；导出/导入往返；非法 JSON false', () => {
    const { result } = renderHook(() => useSettingsStore())
    const defaultName = result.current.values.systemName
    act(() => result.current.updateValue('systemName', '临时'))
    act(() => result.current.resetSettings())
    expect(result.current.values.systemName).toBe(defaultName)

    act(() => result.current.updateValue('clusterId', 'CL-CD-1'))
    const json = result.current.exportSettings()
    expect(JSON.parse(json).version).toBeTypeOf('number')

    let ok = false
    act(() => {
      ok = result.current.importSettings(json)
    })
    expect(ok).toBe(true)
    expect(result.current.values.clusterId).toBe('CL-CD-1')

    let bad = true
    act(() => {
      bad = result.current.importSettings('broken{')
    })
    expect(bad).toBe(false)
  })

  it('跨标签页 settings_update 广播同步；其他类型忽略', () => {
    const ch = getSharedChannel('yyc3_settings_sync')!
    let handler: ((e: { data?: unknown }) => void) | undefined
    vi.spyOn(ch, 'addEventListener').mockImplementation(((type: string, h: (e: { data?: unknown }) => void) => {
      if (type === 'message') handler = h
    }) as never)

    const { result } = renderHook(() => useSettingsStore())
    act(() => {
      handler!({
        data: {
          type: 'settings_update',
          state: { toggles: { ...result.current.settings, darkMode: !result.current.settings.darkMode }, values: result.current.values },
        },
      })
    })
    const toggles = result.current.settings as unknown as Record<string, unknown>
    expect(Object.values(toggles).some((v) => v === true)).toBe(true)

    const snapshot = { ...result.current.values }
    act(() => {
      handler!({ data: { type: 'other', state: { toggles: {}, values: {} } } })
    })
    expect(result.current.values).toEqual(snapshot)
  })
})

/* ============================================================
 * useEmotionMusic
 * ============================================================ */

function emitEmotion(type: 'emotion:detected' | 'emotion:changed', payload: Record<string, unknown>): void {
  act(() => {
    musicEventBus.emit({ type, payload, timestamp: Date.now() } as never)
  })
}

describe('useEmotionMusic', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.restoreAllMocks())

  it('初始化形状：无情感/空历史/mapping 空', () => {
    const { result } = renderHook(() => useEmotionMusic({ autoDetect: false }))
    expect(result.current.currentEmotion).toBeNull()
    expect(result.current.emotionHistory).toEqual([])
    expect(result.current.musicMapping).toBeNull()
  })

  it('autoDetect：emotion:detected 驱动状态与 onEmotionChange', () => {
    const onEmotionChange = vi.fn()
    const { result } = renderHook(() => useEmotionMusic({ onEmotionChange }))
    emitEmotion('emotion:detected', { emotion: 'happy', confidence: 0.9, intensity: 0.7, timestamp: Date.now() })
    expect(result.current.currentEmotion?.type).toBe('happy')
    expect(result.current.musicMapping).not.toBeNull()
    expect(onEmotionChange).toHaveBeenCalled()
  })

  it('autoDetect=false：事件不更新状态', () => {
    const onEmotionChange = vi.fn()
    const { result } = renderHook(() => useEmotionMusic({ autoDetect: false, onEmotionChange }))
    emitEmotion('emotion:detected', { emotion: 'sad', confidence: 0.8, intensity: 0.6, timestamp: Date.now() })
    expect(result.current.currentEmotion).toBeNull()
    expect(onEmotionChange).not.toHaveBeenCalled()
  })

  it('emotion:changed 触发 onMusicSuggestion', () => {
    const onMusicSuggestion = vi.fn()
    renderHook(() => useEmotionMusic({ onMusicSuggestion }))
    emitEmotion('emotion:changed', { currentEmotion: 'angry', previousEmotion: 'happy' })
    expect(onMusicSuggestion).toHaveBeenCalled()
  })

  it('detectEmotion：文本驱动并写入历史；clearHistory 清空', () => {
    const { result } = renderHook(() => useEmotionMusic({ trackEmotionHistory: true }))
    let out!: { type: string }
    act(() => {
      out = result.current.detectEmotion('今天真的太开心了！') as never
    })
    expect(out.type).toBeTypeOf('string')
    expect(result.current.currentEmotion?.type).toBe(out.type)
    expect(result.current.emotionHistory.length).toBeGreaterThan(0)

    act(() => result.current.clearHistory())
    expect(result.current.emotionHistory).toEqual([])
  })

  it('getRecommendations：无情感中性评分、有情感走桥接', () => {
    const { result } = renderHook(() => useEmotionMusic())
    const tracks = [
      { id: 1, title: '抒情', genre: 'pop', tempo: 70, energy: 0.3, valence: 0.2 },
      { id: 2, title: '嗨曲', genre: 'edm', tempo: 140, energy: 0.9, valence: 0.9 },
    ]
    const bare = result.current.getRecommendations(tracks as never)
    expect(bare).toHaveLength(2)
    for (const r of bare) {
      expect(r.score).toBeGreaterThanOrEqual(0)
      expect(r.reason).toBeTypeOf('string')
    }

    act(() => result.current.detectEmotion('好难过，想哭'))
    const scored = result.current.getRecommendations(tracks as never)
    expect(scored.length).toBeGreaterThan(0)
    expect(scored[0]).toHaveProperty('score')
  })

  it('suggestAction：无/有情感两分支', () => {
    const bare = renderHook(() => useEmotionMusic({ autoDetect: false }))
    expect(bare.result.current.suggestAction().reason).toBeTypeOf('string')

    const withE = renderHook(() => useEmotionMusic())
    act(() => withE.result.current.detectEmotion('心情不错'))
    expect(withE.result.current.suggestAction().action).toBeTypeOf('string')
  })

  it('桥接单例全情感映射可查询', () => {
    for (const e of ['happy', 'sad', 'anxious', 'confused', 'angry', 'neutral', 'excited', 'calm', 'relaxed'] as const) {
      expect(emotionMusicBridge.getMusicRecommendation(e)).toBeTruthy()
    }
  })
})
