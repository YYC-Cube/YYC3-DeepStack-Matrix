/**
 * @file: lib-voice-command-parser.test.ts
 * @description: VoiceCommandParser 单元测试 — 中英文命令识别/参数抽取/置信度/fallback
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[test],[lib],[voice]
 */
import { describe, expect, it } from 'vitest';
import {
  parseVoiceCommand,
  parseVoiceCommandWithFallback,
  getSupportedCommands,
  getCommandKeywords,
  isCommandSupported,
  VoiceCommandParser,
  default as defaultParser,
} from '../lib/VoiceCommandParser';

describe('parseVoiceCommand', () => {
  it('中文基础命令', () => {
    expect(parseVoiceCommand('播放音乐')!.command).toBe('play');
    expect(parseVoiceCommand('暂停播放')!.command).toBe('pause');
    expect(parseVoiceCommand('下一首')!.command).toBe('next');
    expect(parseVoiceCommand('上一首')!.command).toBe('previous');
    expect(parseVoiceCommand('大声点')!.command).toBe('volume_up');
    expect(parseVoiceCommand('小声点')!.command).toBe('volume_down');
    expect(parseVoiceCommand('静音')!.command).toBe('mute');
    expect(parseVoiceCommand('取消静音')!.command).toBe('unmute');
    expect(parseVoiceCommand('收藏这首歌')!.command).toBe('like');
    expect(parseVoiceCommand('取消收藏')!.command).toBe('unlike');
    expect(parseVoiceCommand('随机播放')!.command).toBe('shuffle');
    expect(parseVoiceCommand('单曲循环')!.command).toBe('repeat');
  });

  it('英文命令大小写不敏感', () => {
    expect(parseVoiceCommand('PLAY MUSIC')!.command).toBe('play');
    expect(parseVoiceCommand('please pause the song')!.command).toBe('pause');
    expect(parseVoiceCommand('Skip this one')!.command).toBe('next');
    expect(parseVoiceCommand('Volume UP please')!.command).toBe('volume_up');
  });

  it('音量参数抽取', () => {
    const r1 = parseVoiceCommand('调大音量到80');
    expect(r1!.command).toBe('volume_up'); // 命中"调大音量"关键词
    expect(r1!.params).toMatchObject({ volume: 80 });

    const r2 = parseVoiceCommand('turn up the volume to 65');
    expect(r2!.command).toBe('volume_up');
    expect(r2!.params).toMatchObject({ volume: 65 });
  });

  it('跳转参数抽取（中文分钟秒 / seek to m:s / 快进快退）——需伴随命令关键词', () => {
    const r1 = parseVoiceCommand('播放并跳到3分20秒');
    expect(r1!.command).toBe('play');
    expect(r1!.params).toMatchObject({ seekTime: 200 });

    const r2 = parseVoiceCommand('play and seek to 2:30');
    expect(r2!.command).toBe('play');
    expect(r2!.params).toMatchObject({ seekTime: 150 });

    const r3 = parseVoiceCommand('继续播放，快进30秒');
    expect(r3!.params).toMatchObject({ seekForward: 30 });

    const r4 = parseVoiceCommand('继续播放，快退2分钟');
    expect(r4!.params).toMatchObject({ seekBackward: 120 });
  });

  it('曲目序号抽取（中文数字与阿拉伯数字）', () => {
    const r1 = parseVoiceCommand('播放第三首');
    expect(r1!.command).toBe('play');
    expect(r1!.params).toMatchObject({ trackIndex: 2 });

    const r2 = parseVoiceCommand('play track number 5');
    expect(r2!.params).toMatchObject({ trackIndex: 4 });
  });

  it('无匹配返回 null；空输入返回 null', () => {
    expect(parseVoiceCommand('今天天气怎么样')).toBeNull();
    expect(parseVoiceCommand('')).toBeNull();
    expect(parseVoiceCommand(null as unknown as string)).toBeNull();
  });

  it('标点归一化不影响匹配', () => {
    expect(parseVoiceCommand('下一首，拜托了！')!.command).toBe('next');
  });
});

describe('parseVoiceCommandWithFallback', () => {
  it('命中返回解析结果', () => {
    const r = parseVoiceCommandWithFallback('暂停');
    expect(r.command).toBe('pause');
    expect(r.confidence).toBeGreaterThan(0);
  });

  it('未命中返回 toggle + confidence 0', () => {
    const r = parseVoiceCommandWithFallback('无关内容');
    expect(r).toMatchObject({ command: 'toggle', confidence: 0, matchedKeywords: [] });
    expect(r.rawTranscript).toBe('无关内容');
  });
});

describe('注册表查询工具', () => {
  it('getSupportedCommands 包含全部 13 个命令', () => {
    const cmds = getSupportedCommands();
    expect(cmds).toHaveLength(13);
    expect(cmds).toContain('play');
    expect(cmds).toContain('repeat');
    expect(cmds).not.toContain('seek'); // seek 由参数正则承载，无独立映射
  });

  it('getCommandKeywords：已知命令返回关键词，未知命令返回空数组', () => {
    expect(getCommandKeywords('play').length).toBeGreaterThan(3);
    expect(getCommandKeywords('not-a-command' as never)).toEqual([]);
  });

  it('isCommandSupported 类型守卫', () => {
    expect(isCommandSupported('next')).toBe(true);
    expect(isCommandSupported('stop-it')).toBe(false);
  });

  it('默认导出与聚合对象一致', () => {
    expect(defaultParser.parse).toBe(VoiceCommandParser.parse);
    expect(defaultParser.getSupportedCommands()).toEqual(VoiceCommandParser.getSupportedCommands());
  });
});
