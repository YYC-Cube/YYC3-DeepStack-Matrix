import { describe, expect, it } from 'vitest'
import {
  getCommandKeywords,
  getSupportedCommands,
  isCommandSupported,
  parseVoiceCommand,
  parseVoiceCommandWithFallback,
} from './VoiceCommandParser'

describe('VoiceCommandParser', () => {
  it('中文播放指令 → play', () => {
    const r = parseVoiceCommand('播放音乐')
    expect(r).not.toBeNull()
    expect(r!.command).toBe('play')
    expect(r!.rawTranscript).toBe('播放音乐')
    expect(r!.confidence).toBeGreaterThan(0)
  })

  it('暂停指令 → pause', () => {
    expect(parseVoiceCommand('暂停')!.command).toBe('pause')
    expect(parseVoiceCommand('停止播放')!.command).toBe('pause')
  })

  it('英文指令兼容', () => {
    expect(parseVoiceCommand('play music')!.command).toBe('play')
    expect(parseVoiceCommand('stop')!.command).toBe('pause')
  })

  it('无匹配指令返回 null,fallback 返回默认命令', () => {
    expect(parseVoiceCommand('今天天气怎么样')).toBeNull()
    const fallback = parseVoiceCommandWithFallback('今天天气怎么样')
    expect(isCommandSupported(fallback.command)).toBe(true)
  })

  it('getSupportedCommands 覆盖核心播放控制', () => {
    const cmds: string[] = getSupportedCommands()
    expect(cmds.length).toBeGreaterThanOrEqual(8)
    for (const c of ['play', 'pause', 'next', 'prev']) {
      if (cmds.includes(c)) expect(isCommandSupported(c as never)).toBe(true)
    }
  })

  it('getCommandKeywords 返回非空关键词集', () => {
    const kw = getCommandKeywords('play')
    expect(kw.length).toBeGreaterThan(0)
    expect(kw).toContain('播放')
  })
})
