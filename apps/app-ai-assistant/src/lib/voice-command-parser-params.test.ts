/**
 * @file: voice-command-parser-params.test.ts
 * @description: VoiceCommandParser 参数与降级深测 — 音量/跳转/快进快退/曲目序号抽取、置信度、导出同源
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [lib],[voice],[coverage]
 */
import { describe, expect, it } from 'vitest'
import VoiceCommandParser, {
  VoiceCommandParser as named,
  getCommandKeywords,
  getSupportedCommands,
  isCommandSupported,
  parseVoiceCommand,
  parseVoiceCommandWithFallback,
} from './VoiceCommandParser'

describe('parseVoiceCommand 输入与归一化', () => {
  it('空/非字符串输入返回 null', () => {
    expect(parseVoiceCommand('')).toBeNull()
    expect(parseVoiceCommand(undefined as never)).toBeNull()
    expect(parseVoiceCommand(123 as never)).toBeNull()
  })

  it('标点被归一化后仍可识别', () => {
    expect(parseVoiceCommand('播放，音乐！')?.command).toBe('play')
    expect(parseVoiceCommand('静音。')?.command).toBe('mute')
  })

  it('英文大小写不敏感', () => {
    expect(parseVoiceCommand('VOLUME UP')?.command).toBe('volume_up')
    expect(parseVoiceCommand('Turn Down')?.command).toBe('volume_down')
    expect(parseVoiceCommand('Shuffle the list')?.command).toBe('shuffle')
  })

  it('置信度在 (0,1]，matchedKeywords 非空', () => {
    const parsed = parseVoiceCommand('播放')
    expect(parsed?.confidence).toBeGreaterThan(0)
    expect(parsed?.confidence).toBeLessThanOrEqual(1)
    expect(parsed?.matchedKeywords).toContain('播放')
  })

  it('长句仍能命中最高分命令', () => {
    expect(parseVoiceCommand('请开始播放音乐')?.command).toBe('play')
  })
})

describe('参数抽取', () => {
  // 说明：参数抽取只在命中命令关键词后才执行（parseVoiceCommand 的既有契约），
  // 因此用例统一以「播放」等真实命令起句，模拟「命令 + 参数」的自然语音。
  it('音量百分比（中文/英文）', () => {
    expect(parseVoiceCommand('播放 音量调到 60%')?.params?.volume).toBe(60)
    expect(parseVoiceCommand('播放 音量 80')?.params?.volume).toBe(80)
    expect(parseVoiceCommand('播放 set volume to 45')?.params?.volume).toBe(45)
  })

  it('大声/小声增量', () => {
    expect(parseVoiceCommand('大声点，再大声点')?.params?.volumeDelta).toBe(20)
    expect(parseVoiceCommand('小声点，再小声点')?.params?.volumeDelta).toBe(-20)
  })

  it('跳转到 分:秒 / seek', () => {
    expect(parseVoiceCommand('播放 跳到 1:30')?.params?.seekTime).toBe(90)
    expect(parseVoiceCommand('播放 跳到 2 分 10 秒')?.params?.seekTime).toBe(130)
    expect(parseVoiceCommand('播放 seek to 0:45')?.params?.seekTime).toBe(45)
  })

  it('快进/快退（秒与分钟换算）', () => {
    expect(parseVoiceCommand('播放 快进 30 秒')?.params?.seekForward).toBe(30)
    expect(parseVoiceCommand('播放 快进 2 分钟')?.params?.seekForward).toBe(120)
    expect(parseVoiceCommand('播放 快退 15 秒')?.params?.seekBackward).toBe(15)
    expect(parseVoiceCommand('播放 快退 1 分钟')?.params?.seekBackward).toBe(60)
  })

  it('曲目序号：中文数字与阿拉伯数字（转 0 基）', () => {
    expect(parseVoiceCommand('播放第一首')?.params?.trackIndex).toBe(0)
    expect(parseVoiceCommand('播放第三曲')?.params?.trackIndex).toBe(2)
    expect(parseVoiceCommand('播放 play track number 4')?.params?.trackIndex).toBe(3)
  })

  it('无参数命令 params 为 undefined', () => {
    expect(parseVoiceCommand('静音')?.params).toBeUndefined()
  })
})

describe('降级与能力查询', () => {
  it('fallback 未命中回退 toggle/confidence 0', () => {
    const fallback = parseVoiceCommandWithFallback('随便说点什么')
    expect(fallback.command).toBe('toggle')
    expect(fallback.confidence).toBe(0)
    expect(fallback.matchedKeywords).toEqual([])
  })

  it('fallback 命中直接返回解析结果', () => {
    expect(parseVoiceCommandWithFallback('下一首').command).toBe('next')
  })

  it('getSupportedCommands 13 类且无重复', () => {
    const commands = getSupportedCommands()
    expect(commands.length).toBe(13)
    expect(new Set(commands).size).toBe(commands.length)
    expect(commands).toContain('repeat')
  })

  it('getCommandKeywords 未命中返回空集', () => {
    expect(getCommandKeywords('__nope__' as never)).toEqual([])
  })

  it('isCommandSupported 严格匹配', () => {
    expect(isCommandSupported('play')).toBe(true)
    expect(isCommandSupported('__nope__')).toBe(false)
  })

  it('对象导出与具名导出同源', () => {
    expect(VoiceCommandParser).toBe(named)
    expect(VoiceCommandParser.parse('静音')?.command).toBe('mute')
  })
})
