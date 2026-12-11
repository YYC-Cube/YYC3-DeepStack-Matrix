/**
 * @file: components-FamilyVoiceSystem.test.tsx
 * @description: FamilyVoiceSystem 组件测试 — TTS 打桩（speechSynthesis/Utterance）/默认音色种子/8 张语音卡
 *   （播报徽标/停止/参数调节写入 store/恢复默认/试听）/语音对话面板（SR 缺失走文字输入 → 回复→对话入库→onend 收尾）
 *   /全家播报串行链路
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[voice-system],[component],[tts-stub],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from './rtl';
import { FamilyVoiceSystem } from '../components/FamilyVoiceSystem';
import { useFamilySettingsSlice, type VoiceConversation } from '../store/family-settings-slice';
import { DEFAULT_VOICE_PROFILES } from '../components/shared';

// ── Web Speech API 打桩 ──
class FakeUtterance {
  static spoken: FakeUtterance[] = [];
  text: string;
  pitch = 1;
  rate = 1;
  volume = 1;
  lang = '';
  voice: unknown = null;
  onend: (() => void) | null = null;
  constructor(text: string) {
    this.text = text;
    FakeUtterance.spoken.push(this);
  }
}
const synth = {
  cancel: vi.fn(),
  speak: vi.fn((_u: FakeUtterance) => {}),
  getVoices: vi.fn(() => [{ name: 'Zh-Female', lang: 'zh-CN' }]),
};
class FakeSR { lang = ''; start = vi.fn(); stop = vi.fn(); abort = vi.fn(); }

function resetSlices() {
  useFamilySettingsSlice.setState({
    voiceProfiles: [], voiceConversations: [], commMessages: [],
    uiConfig: useFamilySettingsSlice.getState().uiConfig,
    modelAssignments: useFamilySettingsSlice.getState().modelAssignments,
    providerKeys: {}, musicWorks: [],
  });
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  localStorage.clear();
  resetSlices();
  cleanup();
  FakeUtterance.spoken = [];
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  vi.stubGlobal('speechSynthesis', synth);
  // 语音识别保持缺席（SR 不可用分支）
  vi.stubGlobal('SpeechRecognition', undefined);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** 指定家人的语音卡片根节点（GlassCard p-0） */
function voiceCard(shortName: string): HTMLElement {
  return screen.getByText(shortName).closest('.p-0') as HTMLElement;
}

/** 卡片操作按钮：[语音对话, 播放/停止, 参数] */
function cardButtons(shortName: string): HTMLButtonElement[] {
  return Array.from(voiceCard(shortName).querySelectorAll('button'));
}

describe('FamilyVoiceSystem', () => {
  it('默认渲染：头部状态（TTS 就绪/SR 不可用/0 条记录）/API 徽标/8 张卡片含音色参数', () => {
    render(<FamilyVoiceSystem />);
    expect(screen.getByText('AI Family 语音系统')).toBeTruthy();
    expect(screen.getByText(/TTS 就绪/)).toBeTruthy();
    expect(screen.getByText(/语音识别不可用/)).toBeTruthy();
    expect(screen.getByText('Speech Synthesis OK')).toBeTruthy();
    expect(screen.getByText('Speech Recognition N/A (use text)')).toBeTruthy();
    // 挂载即种子默认音色
    expect(useFamilySettingsSlice.getState().voiceProfiles).toHaveLength(8);
    // 8 张卡片：千行 1.20/1.10/90%
    expect(screen.getByText(/音高 1\.2 · 语速 1\.1 · 音量 90%/)).toBeTruthy();
    expect(screen.getByText(/音高 1\.3 · 语速 1\.1 · 音量 95%/)).toBeTruthy();
    // 操作按钮
    expect(screen.getAllByTitle('语音对话')).toHaveLength(8);
    expect(screen.getByText('整点关爱')).toBeTruthy();
    expect(screen.getByText('全家播报')).toBeTruthy();
  });

  it('播放问候：播报中徽标 + 停止按钮；停止后徽标消失并 cancel', () => {
    render(<FamilyVoiceSystem />);
    const [, playBtn] = cardButtons('千行');
    fireEvent.click(playBtn);
    expect(screen.getByText('播报中')).toBeTruthy();
    expect(screen.getByText('停止')).toBeTruthy();
    // TTS 收到问候语 + 默认音色参数（1.2/1.1/0.9）+ 中文音色
    expect(FakeUtterance.spoken).toHaveLength(1);
    const u = FakeUtterance.spoken[0];
    expect(u.text).toContain('嗨～我是千行');
    expect(u.pitch).toBe(1.2);
    expect(u.rate).toBe(1.1);
    expect(u.lang).toBe('zh-CN');
    expect(u.voice).toBeTruthy();
    // 停止
    fireEvent.click(screen.getByText('停止'));
    expect(synth.cancel).toHaveBeenCalled();
    expect(screen.queryByText('播报中')).toBeNull();
    expect(screen.queryByText('停止')).toBeNull();
  });

  it('卡片参数调节：pitch/rate/volume 写入 store；恢复默认回滚', () => {
    render(<FamilyVoiceSystem />);
    const settingsBtn = cardButtons('千行')[2];
    fireEvent.click(settingsBtn);
    expect(screen.getByText('音高 (Pitch)')).toBeTruthy();
    const ranges = Array.from(voiceCard('千行').querySelectorAll('input[type="range"]')) as HTMLInputElement[];
    expect(ranges).toHaveLength(3);
    fireEvent.change(ranges[0], { target: { value: '1.5' } });
    fireEvent.change(ranges[1], { target: { value: '0.8' } });
    fireEvent.change(ranges[2], { target: { value: '0.5' } });
    const profile = useFamilySettingsSlice.getState().voiceProfiles.find((p) => p.memberId === 'navigator');
    expect(profile?.pitch).toBe(1.5);
    expect(profile?.rate).toBe(0.8);
    expect(profile?.volume).toBe(0.5);
    // 恢复默认
    fireEvent.click(screen.getByText('恢复默认'));
    const restored = useFamilySettingsSlice.getState().voiceProfiles.find((p) => p.memberId === 'navigator');
    expect(restored?.pitch).toBe(1.2);
    expect(restored?.rate).toBe(1.1);
    expect(restored?.volume).toBe(0.9);
    // 快速试听：问候语 → speak 再次调用
    const count = synth.speak.mock.calls.length;
    fireEvent.click(screen.getByText('问候语'));
    expect(synth.speak.mock.calls.length).toBe(count + 1);
    expect(FakeUtterance.spoken[FakeUtterance.spoken.length - 1].text).toContain('嗨～我是千行');
  });

  it('语音对话面板：SR 缺失提示/文字输入 → 回复 → 对话入库 → onend 收尾', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5); // 回复延迟固定 400+300=700ms
    render(<FamilyVoiceSystem />);
    fireEvent.click(screen.getAllByTitle('语音对话')[0]);
    expect(screen.getByText(/与 千行 语音对话/)).toBeTruthy();
    expect(screen.getByText('语音识别不可用，请使用文字输入')).toBeTruthy();
    // SR 麦克风按钮不存在
    expect(screen.queryByTitle('录音中')).toBeNull();
    // 输入文字并发送（handleRespond 延迟 400+random*600）
    const input = screen.getByPlaceholderText('对 千行 说点什么...');
    fireEvent.change(input, { target: { value: '今天有点累' } });
    fireEvent.click(input.closest('.flex')!.querySelector('button') as HTMLButtonElement);
    expect(screen.getByText('回复中')).toBeTruthy();
    await advance(800);
    // 对话入库 + 历史渲染
    const convs = useFamilySettingsSlice.getState().voiceConversations;
    expect(convs).toHaveLength(1);
    expect(convs[0].userText).toBe('今天有点累');
    expect(convs[0].memberId).toBe('navigator');
    expect(screen.getByText('今天有点累')).toBeTruthy();
    // speak 已触发（带 onend）；手动触发 onend → 回复中消失
    const u = FakeUtterance.spoken[FakeUtterance.spoken.length - 1];
    expect(u.onend).toBeTruthy();
    act(() => { u.onend?.(); });
    expect(screen.queryByText('回复中')).toBeNull();
  });

  it('语音对话历史：既有对话按 member 过滤展示', () => {
    const seed: VoiceConversation[] = [
      { id: 'vc1', memberId: 'navigator', userText: '早上好', aiText: '早上好呀！', timestamp: '2026-12-01T08:00:00' },
      { id: 'vc2', memberId: 'thinker', userText: '分析数据', aiText: '好的。', timestamp: '2026-12-01T09:00:00' },
    ];
    useFamilySettingsSlice.setState({ voiceConversations: seed });
    render(<FamilyVoiceSystem />);
    expect(document.body.textContent || '').toContain('2 条对话记录');
    fireEvent.click(screen.getAllByTitle('语音对话')[0]);
    expect(screen.getByText('早上好')).toBeTruthy();
    expect(screen.getByText('早上好呀！')).toBeTruthy();
    expect(screen.queryByText('分析数据')).toBeNull();
    // 关闭面板
    fireEvent.click(screen.getByText(/与 千行 语音对话/).closest('.p-0')!.querySelector('button') as HTMLButtonElement);
    expect(screen.queryByText(/与 千行 语音对话/)).toBeNull();
  });

  it('全家播报：8 位家人串行播报（onend 推进）后停止按钮消失', async () => {
    render(<FamilyVoiceSystem />);
    fireEvent.click(screen.getByText('全家播报'));
    expect(screen.getByText('停止')).toBeTruthy();
    for (let i = 0; i < 8; i++) {
      const u = FakeUtterance.spoken[FakeUtterance.spoken.length - 1];
      act(() => { u.onend?.(); });
      await advance(350);
    }
    expect(synth.speak).toHaveBeenCalledTimes(8);
    expect(FakeUtterance.spoken[0].text).toContain('千行：');
    expect(FakeUtterance.spoken[7].text).toContain('灵韵：');
    expect(screen.queryByText('停止')).toBeNull();
  });

  it('整点关爱：播报当日值守家人的关爱语', () => {
    render(<FamilyVoiceSystem />);
    fireEvent.click(screen.getByText('整点关爱'));
    expect(screen.getByText('停止')).toBeTruthy();
    expect(FakeUtterance.spoken).toHaveLength(1);
    expect(FakeUtterance.spoken[0].text.length).toBeGreaterThan(0);
  });

  it('默认音色与 shared 常量一致（8 位）', () => {
    expect(DEFAULT_VOICE_PROFILES).toHaveLength(8);
  });
});
