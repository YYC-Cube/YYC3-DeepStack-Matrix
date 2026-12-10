/**
 * @file: voice-profile-branches.test.ts
 * @description: VoiceProfileManager 分支矩阵 — 参数缺省/语音选择/合成成功失败/队列串行/播报模板
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [lib],[voice],[branches]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import voiceProfileManager from './VoiceProfileManager'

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

beforeEach(() => {
  created.length = 0
  speak.mockClear()
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
  vi.stubGlobal('speechSynthesis', {
    getVoices: () => [],
    speak,
    cancel: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    speaking: false,
  })
  voiceProfileManager.stop()
})

afterEach(() => {
  vi.unstubAllGlobals()
  voiceProfileManager.stop()
})

describe('参数与语音选择', () => {
  it('未知成员语音参数回退 1/1/1；已知成员取档案值', () => {
    expect(voiceProfileManager.getVoiceSettings('__nope__')).toEqual({ pitch: 1, rate: 1, volume: 1 })
    const known = voiceProfileManager.getVoiceSettings('navigator')
    expect(known.pitch).toBeTypeOf('number')
  })

  it('未知成员不选语音；无可用语音时返回 null', () => {
    expect(voiceProfileManager.selectVoiceForMember('__nope__')).toBeNull()
    expect(voiceProfileManager.selectVoiceForMember('navigator')).toBeNull()
  })

  it('按性别关键词命中中文语音；无性别词命中回退首个中文语音', () => {
    const voices = [
      { name: 'Alice', lang: 'en-US' },
      { name: 'Girl Wang', lang: 'zh-CN' },
      { name: 'Boy Li', lang: 'zh-CN' },
    ]
    vi.stubGlobal('speechSynthesis', {
      getVoices: () => voices,
      speak,
      cancel: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      speaking: false,
    })
    expect(voiceProfileManager.selectVoiceForMember('navigator')?.name).toBe('Girl Wang')
    expect(voiceProfileManager.selectVoiceForMember('master')?.name).toBe('Boy Li')

    // neutral 性别（无关键词）→ 回退 langMatch[0]
    vi.stubGlobal('speechSynthesis', {
      getVoices: () => voices,
      speak,
      cancel: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      speaking: false,
    })
    const all = voiceProfileManager.getAllProfiles()
    const neutral = all.find((p) => p.gender === 'neutral')
    if (neutral) {
      expect(voiceProfileManager.selectVoiceForMember(neutral.memberId)?.name).toBe('Girl Wang')
    }
  })

  it('无中文语音时回退 voices[0]', () => {
    const voices = [{ name: 'Alice', lang: 'en-US' }]
    vi.stubGlobal('speechSynthesis', {
      getVoices: () => voices,
      speak,
      cancel: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      speaking: false,
    })
    expect(voiceProfileManager.selectVoiceForMember('navigator')?.name).toBe('Alice')
  })
})

describe('synthesize 合成链路', () => {
  it('带成员：套用档案 pitch/rate/volume 并设置 currentSpeaker', async () => {
    const promise = voiceProfileManager.synthesize({ text: '你好', memberId: 'navigator' })
    expect(voiceProfileManager.getCurrentSpeaker()).toBe('navigator')
    await promise
    const u = created.at(-1)!
    const profile = voiceProfileManager.getProfile('navigator')!
    expect(u.pitch).toBe(profile.pitch)
    expect(u.rate).toBe(profile.rate)
    expect(u.volume).toBe(profile.volume)
    expect(voiceProfileManager.getCurrentSpeaker()).toBeNull()
  })

  it('带成员但显式参数优先于档案', async () => {
    await voiceProfileManager.synthesize({ text: 'x', memberId: 'navigator', pitch: 0.1, rate: 0.2, volume: 0.3 })
    const u = created.at(-1)!
    expect([u.pitch, u.rate, u.volume]).toEqual([0.1, 0.2, 0.3])
  })

  it('无成员：使用显式参数或默认 1', async () => {
    await voiceProfileManager.synthesize({ text: 'y' })
    const u = created.at(-1)!
    expect([u.pitch, u.rate, u.volume]).toEqual([1, 1, 1])
  })

  it('onerror 触发 reject 并复位说话人', async () => {
    const promise = voiceProfileManager.synthesize({ text: 'z', memberId: 'navigator' })
    const u = created.at(-1)!
    u.onerror?.({ error: 'interrupted' })
    await expect(promise).rejects.toThrow('Speech synthesis error')
    expect(voiceProfileManager.getCurrentSpeaker()).toBeNull()
  })

  it('环境无 speechSynthesis 时 reject', async () => {
    vi.stubGlobal('window', {})
    await expect(voiceProfileManager.synthesize({ text: 'n' })).rejects.toThrow('Speech synthesis not supported')
  })
})

describe('队列与生命周期', () => {
  it('queueSynthesis 串行消费：首个完成后自动处理下一个', async () => {
    voiceProfileManager.queueSynthesis({ text: 'a', memberId: 'navigator' })
    voiceProfileManager.queueSynthesis({ text: 'b', memberId: 'navigator' })
    await new Promise((r) => setTimeout(r, 20))
    expect(speak).toHaveBeenCalledTimes(2)
  })

  it('stop 清空队列并复位状态', () => {
    voiceProfileManager.queueSynthesis({ text: 'a' })
    voiceProfileManager.stop()
    expect(voiceProfileManager.getCurrentSpeaker()).toBeNull()
    expect(voiceProfileManager.isSpeaking()).toBe(false)
  })

  it('pause/resume 在支持环境调用底层 API', () => {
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
})

describe('generateAnnouncement 模板', () => {
  it('未知成员：无自定义文本返回空串，有则原样返回', () => {
    expect(voiceProfileManager.generateAnnouncement('__nope__', 'greeting')).toBe('')
    expect(voiceProfileManager.generateAnnouncement('__nope__', 'custom', '自定义')).toBe('自定义')
  })

  it('custom 类型优先返回自定义文本', () => {
    expect(voiceProfileManager.generateAnnouncement('navigator', 'custom', '你好呀')).toBe('你好呀')
  })

  it('greeting/farewell/encouragement 均返回非空文案', () => {
    for (const type of ['greeting', 'farewell', 'encouragement'] as const) {
      const text = voiceProfileManager.generateAnnouncement('navigator', type)
      expect(text.length).toBeGreaterThan(0)
    }
  })

  it('未知 type 返回空串（模板表无键）', () => {
    expect(voiceProfileManager.generateAnnouncement('navigator', 'unknown' as never)).toBe('')
  })
})
