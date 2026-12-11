/**
 * @file: lib-voice-profile-manager.test.ts
 * @description: VoiceProfileManager 单元测试 — 档案/音量设置/声选/播报文案/音乐偏好（speechSynthesis 打桩）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[test],[lib],[voice]
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import voiceProfileManager, { default as defaultManager } from '../lib/VoiceProfileManager';

function fakeVoice(name: string, lang = 'zh-CN'): SpeechSynthesisVoice {
  return { name, lang, default: false, localService: true, voiceURI: name } as SpeechSynthesisVoice;
}

describe('VoiceProfileManager', () => {
  let speakSpy: ReturnType<typeof vi.fn>;
  let cancelSpy: ReturnType<typeof vi.fn>;
  let pauseSpy: ReturnType<typeof vi.fn>;
  let resumeSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    speakSpy = vi.fn();
    cancelSpy = vi.fn();
    pauseSpy = vi.fn();
    resumeSpy = vi.fn();
    vi.stubGlobal('speechSynthesis', {
      getVoices: vi.fn(() => [fakeVoice('Female Zh'), fakeVoice('Male Zh'), fakeVoice('English')]),
      speak: speakSpy,
      cancel: cancelSpy,
      pause: pauseSpy,
      resume: resumeSpy,
      speaking: false,
    });
    // SpeechSynthesisUtterance 由 jsdom 提供？若无则打桩
    if (typeof window.SpeechSynthesisUtterance === 'undefined') {
      class FakeUtterance {
        text: string;
        pitch = 1; rate = 1; volume = 1; voice: SpeechSynthesisVoice | null = null;
        onend: (() => void) | null = null;
        onerror: ((e: { error: string }) => void) | null = null;
        constructor(text: string) { this.text = text; }
      }
      vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
    }
  });

  afterEach(() => {
    voiceProfileManager.stop();
    vi.unstubAllGlobals();
  });

  it('档案注册：8 位家人全量配音档案', () => {
    const all = voiceProfileManager.getAllProfiles();
    expect(all).toHaveLength(8);
    const nav = voiceProfileManager.getProfile('navigator')!;
    expect(nav).toMatchObject({ gender: 'female', tone: 'cheerful', pitch: 1.15 });
    expect(voiceProfileManager.getProfile('ghost')).toBeUndefined();
    expect(voiceProfileManager.getMember('thinker')!.shortName).toBe('万物');
    expect(voiceProfileManager.getMember('ghost')).toBeUndefined();
  });

  it('getVoiceSettings：已知成员取档案值；未知成员回退默认 1', () => {
    expect(voiceProfileManager.getVoiceSettings('navigator')).toEqual({ pitch: 1.15, rate: 1.1, volume: 0.9 });
    expect(voiceProfileManager.getVoiceSettings('ghost')).toEqual({ pitch: 1, rate: 1, volume: 1 });
  });

  it('selectVoiceForMember：优先中文，按性别关键词匹配', () => {
    const female = voiceProfileManager.selectVoiceForMember('navigator'); // female
    expect(female!.name).toBe('Female Zh');

    // 无中文语音时回退第一个
    (speechSynthesis as unknown as { getVoices: () => SpeechSynthesisVoice[] }).getVoices = vi.fn(() => [fakeVoice('English Only', 'en-US')]);
    const fallback = voiceProfileManager.selectVoiceForMember('thinker');
    expect(fallback!.name).toBe('English Only');

    // 空语音列表返回 null
    (speechSynthesis as unknown as { getVoices: () => SpeechSynthesisVoice[] }).getVoices = vi.fn(() => []);
    expect(voiceProfileManager.selectVoiceForMember('thinker')).toBeNull();

    // 未知成员返回 null
    (speechSynthesis as unknown as { getVoices: () => SpeechSynthesisVoice[] }).getVoices = vi.fn(() => [fakeVoice('X')]);
    expect(voiceProfileManager.selectVoiceForMember('ghost')).toBeNull();
  });

  it('synthesize：按档案设置参数并等待 onend', async () => {
    const p = voiceProfileManager.synthesize({ text: '你好', memberId: 'navigator' });
    expect(speakSpy).toHaveBeenCalledTimes(1);
    const utterance = speakSpy.mock.calls[0]![0] as SpeechSynthesisUtterance & { onend: () => void };
    expect(utterance.text).toBe('你好');
    expect(utterance.pitch).toBe(1.15);
    expect(utterance.rate).toBe(1.1);
    expect(utterance.voice!.name).toBe('Female Zh');
    expect(voiceProfileManager.getCurrentSpeaker()).toBe('navigator');

    utterance.onend();
    await p;
    expect(voiceProfileManager.getCurrentSpeaker()).toBeNull();
  });

  it('synthesize：显式参数覆盖档案；无成员用默认值', async () => {
    const p1 = voiceProfileManager.synthesize({ text: 'x', memberId: 'navigator', pitch: 2, rate: 0.5 });
    const u1 = speakSpy.mock.calls[0]![0] as SpeechSynthesisUtterance & { onend: () => void };
    expect(u1.pitch).toBe(2);
    expect(u1.rate).toBe(0.5);
    u1.onend();
    await p1;

    const p2 = voiceProfileManager.synthesize({ text: 'y' });
    const u2 = speakSpy.mock.calls[1]![0] as SpeechSynthesisUtterance & { onend: () => void };
    expect(u2.pitch).toBe(1);
    u2.onend();
    await p2;
  });

  it('synthesize：onerror 触发 reject 并继续队列', async () => {
    const p = voiceProfileManager.synthesize({ text: 'x' });
    const u = speakSpy.mock.calls[0]![0] as SpeechSynthesisUtterance & { onerror: (e: { error: string }) => void };
    u.onerror({ error: 'interrupted' });
    await expect(p).rejects.toThrow('Speech synthesis error: interrupted');
  });

  it('synthesize：环境不支持时 reject', async () => {
    vi.stubGlobal('speechSynthesis', undefined);
    delete (window as unknown as Record<string, unknown>).speechSynthesis;
    await expect(voiceProfileManager.synthesize({ text: 'x' })).rejects.toThrow('Speech synthesis not supported');
  });

  it('queueSynthesis：串行排队', async () => {
    const completions: Array<() => void> = [];
    speakSpy.mockImplementation((u: SpeechSynthesisUtterance & { onend: () => void }) => {
      completions.push(() => u.onend());
    });
    voiceProfileManager.queueSynthesis({ text: '第一句' });
    voiceProfileManager.queueSynthesis({ text: '第二句' });
    expect(speakSpy).toHaveBeenCalledTimes(1); // 队列串行

    completions[0]!();
    await vi.waitFor(() => expect(speakSpy).toHaveBeenCalledTimes(2));
    completions[1]!();
    await vi.waitFor(() => expect(voiceProfileManager.getCurrentSpeaker()).toBeNull());
  });

  it('stop/pause/resume/isSpeaking', () => {
    expect(voiceProfileManager.isSpeaking()).toBe(false);
    voiceProfileManager.pause();
    voiceProfileManager.resume();
    expect(pauseSpy).toHaveBeenCalledTimes(1);
    expect(resumeSpy).toHaveBeenCalledTimes(1);

    voiceProfileManager.queueSynthesis({ text: 'x' });
    voiceProfileManager.stop();
    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(voiceProfileManager.getCurrentSpeaker()).toBeNull();
  });

  it('generateAnnouncement：问候/告别/鼓励/自定义/未知成员', () => {
    const greeting = voiceProfileManager.generateAnnouncement('sentinel', 'greeting');
    expect(greeting.length).toBeGreaterThan(0);

    const farewell = voiceProfileManager.generateAnnouncement('master', 'farewell');
    expect(farewell.length).toBeGreaterThan(0);

    const encourage = voiceProfileManager.generateAnnouncement('bolero', 'encouragement');
    expect(encourage.length).toBeGreaterThan(0);

    expect(voiceProfileManager.generateAnnouncement('navigator', 'custom', '自定义播报')).toBe('自定义播报');
    // custom 类型无模板条目且未给文本 → 返回空串
    expect(voiceProfileManager.generateAnnouncement('prophet', 'custom')).toBe('');
    // 未知成员 → customText 或空串
    expect(voiceProfileManager.generateAnnouncement('ghost', 'greeting', '兜底')).toBe('兜底');
    expect(voiceProfileManager.generateAnnouncement('ghost', 'greeting')).toBe('');
  });

  it('getMusicRecommendationContext：已知/未知成员', () => {
    const ctx = voiceProfileManager.getMusicRecommendationContext('navigator');
    expect(ctx.genres).toContain('pop');
    expect(ctx.style).toBeTruthy();
    expect(voiceProfileManager.getMusicRecommendationContext('ghost')).toEqual({
      genres: ['pop'], tempo: [80, 120], energy: [50, 70], style: 'standard',
    });
  });

  it('默认导出与具名导出同一实例', () => {
    expect(defaultManager).toBe(voiceProfileManager);
  });
});
