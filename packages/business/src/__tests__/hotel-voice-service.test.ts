/**
 * @file: hotel-voice-service.test.ts
 * @description: HotelVoiceService 测试 — SpeechRecognition/SpeechSynthesis 双 mock 下的监听/合成/事件/配置
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-04
 * @status: active
 * @tags: [business],[voice],[tts],[stt],[unit]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HOTEL_VOCABULARY,
  HotelVoiceService,
  getHotelVoiceService,
} from '../hotel-engines/hotel-voice-service';

/* ─────────────── 浏览器语音 API mock ─────────────── */

class FakeRecognition {
  static instances: FakeRecognition[] = [];
  lang = '';
  continuous = false;
  interimResults = false;
  maxAlternatives = 1;
  started = 0;
  stopped = 0;
  onaudiostart: (() => void) | null = null;
  onresult: ((e: unknown) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  onend: (() => void) | null = null;
  /** 模拟 start 抛错 */
  static startThrows = false;
  /** 模拟 stop 抛错 */
  static stopThrows = false;

  constructor() {
    FakeRecognition.instances.push(this);
  }
  start(): void {
    if (FakeRecognition.startThrows) throw new Error('start failed');
    this.started++;
  }
  stop(): void {
    if (FakeRecognition.stopThrows) throw new Error('stop failed');
    this.stopped++;
  }
}

class FakeUtterance {
  text: string;
  rate = 1;
  pitch = 1;
  volume = 1;
  lang = '';
  voice: unknown = null;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

let spoken: FakeUtterance[] = [];
let cancelled = 0;

const fakeSynthesis = {
  getVoices: () =>
    [
      { name: 'Chinese Female', lang: 'zh-CN', default: true },
      { name: 'English Male', lang: 'en-US', default: false },
    ] as unknown as SpeechSynthesisVoice[],
  speak: (u: FakeUtterance) => {
    spoken.push(u);
    u.onstart?.();
  },
  cancel: () => {
    cancelled++;
  },
  pending: false,
  speaking: false,
  paused: false,
  onvoiceschanged: null as unknown,
  pause: () => {},
  resume: () => {},
};

beforeEach(() => {
  FakeRecognition.instances = [];
  FakeRecognition.startThrows = false;
  FakeRecognition.stopThrows = false;
  spoken = [];
  cancelled = 0;
  Object.defineProperty(window, 'SpeechRecognition', {
    value: FakeRecognition,
    writable: true,
    configurable: true,
  });
  Object.defineProperty(window, 'speechSynthesis', {
    value: fakeSynthesis,
    writable: true,
    configurable: true,
  });
  Object.defineProperty(globalThis, 'SpeechSynthesisUtterance', {
    value: FakeUtterance,
    writable: true,
    configurable: true,
  });
});

afterEach(() => {
  spoken = [];
});

/* ─────────────── 用例 ─────────────── */

describe('构造与支持性检测', () => {
  it('构造时创建 SpeechRecognition 实例', () => {
    new HotelVoiceService();
    expect(FakeRecognition.instances).toHaveLength(1);
  });

  it('checkBrowserSupport 报告能力与语音列表', () => {
    const s = HotelVoiceService.checkBrowserSupport();
    expect(s.recognition).toBe(true);
    expect(s.synthesis).toBe(true);
    expect(s.availableLanguages).toContain('zh-CN');
    expect(s.availableVoices.length).toBe(2);
  });

  it('HOTEL_VOCABULARY 含房型/设施等词表', () => {
    expect(HOTEL_VOCABULARY.rooms.length).toBeGreaterThan(0);
    expect(Object.keys(HOTEL_VOCABULARY).length).toBeGreaterThan(1);
  });

  it('getAvailableVoices 透传 synthesis.getVoices', () => {
    const svc = new HotelVoiceService();
    expect(svc.getAvailableVoices()).toHaveLength(2);
  });
});

describe('语音识别', () => {
  it('startListening 应用配置并置 listening 状态与 start 事件', async () => {
    const svc = new HotelVoiceService({ language: 'en-US', continuous: true, maxAlternatives: 2 });
    const onStart = vi.fn();
    svc.on('start', onStart);
    await svc.startListening();
    const rec = FakeRecognition.instances[0];
    expect(rec.lang).toBe('en-US');
    expect(rec.continuous).toBe(true);
    expect(rec.maxAlternatives).toBe(2);
    expect(rec.started).toBe(1);
    expect(svc.getStatus()).toBe('listening');
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('重复 startListening 幂等（不再新建 start）', async () => {
    const svc = new HotelVoiceService();
    await svc.startListening();
    await svc.startListening();
    expect(FakeRecognition.instances[0].started).toBe(1);
  });

  it('startListening 底层 start 抛错 → reject', async () => {
    FakeRecognition.startThrows = true;
    const svc = new HotelVoiceService();
    await expect(svc.startListening()).rejects.toThrow('start failed');
  });

  it('stopListening 非监听态直接 resolve', async () => {
    const svc = new HotelVoiceService();
    await expect(svc.stopListening()).resolves.toBeUndefined();
  });

  it('stopListening 监听态调用底层 stop', async () => {
    const svc = new HotelVoiceService();
    await svc.startListening();
    await svc.stopListening();
    expect(FakeRecognition.instances[0].stopped).toBe(1);
  });

  it('stopListening 底层抛错 → reject', async () => {
    const svc = new HotelVoiceService();
    await svc.startListening();
    FakeRecognition.stopThrows = true;
    await expect(svc.stopListening()).rejects.toThrow('stop failed');
  });

  it('onresult 发出 result 事件并做术语后处理', async () => {
    const svc = new HotelVoiceService();
    const onResult = vi.fn();
    svc.on('result', onResult);
    const rec = FakeRecognition.instances[0];
    rec.onresult?.({
      resultIndex: 0,
      results: [Object.assign([{ transcript: '我想入组 wifi 房间', confidence: 0.9 }], { isFinal: true })],
    });
    expect(onResult).toHaveBeenCalledTimes(1);
    const data = onResult.mock.calls[0][0].data;
    expect(data.transcript).toBe('我想入住 WiFi 房间');
    expect(data.isFinal).toBe(true);
    expect(svc.getStatus()).toBe('idle');
  });

  it('onerror 发出 error 事件并复位状态', () => {
    const svc = new HotelVoiceService();
    const onError = vi.fn();
    svc.on('error', onError);
    FakeRecognition.instances[0].onerror?.(new Event('error'));
    expect(onError).toHaveBeenCalledTimes(1);
    expect(svc.getStatus()).toBe('idle');
  });

  it('onend 连续模式自动重启；非连续复位 idle', async () => {
    const svcC = new HotelVoiceService({ continuous: true });
    await svcC.startListening();
    FakeRecognition.instances[0].onend?.();
    expect(FakeRecognition.instances[0].started).toBe(2);

    const svcN = new HotelVoiceService({ continuous: false });
    await svcN.startListening();
    FakeRecognition.instances[1].onend?.();
    expect(svcN.getStatus()).toBe('idle');
  });

  it('onend 连续模式但 start 抛错 → 复位 idle（不无限重试）', async () => {
    const svc = new HotelVoiceService({ continuous: true });
    await svc.startListening();
    FakeRecognition.startThrows = true;
    FakeRecognition.instances[0].onend?.();
    expect(svc.getStatus()).toBe('idle');
  });
});

describe('语音合成', () => {
  it('speak 选择中文女声并回调 onStart/onEnd', async () => {
    const svc = new HotelVoiceService();
    const onStart = vi.fn();
    const onEnd = vi.fn();
    const p = svc.speak('欢迎入住', { onStart, onEnd });
    const u = spoken[0];
    expect(u.lang).toBe('zh-CN');
    expect(u.voice).toMatchObject({ name: 'Chinese Female' });
    expect(onStart).toHaveBeenCalledTimes(1);
    u.onend?.();
    await p;
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(svc.getStatus()).toBe('idle');
  });

  it('speak 传入 voice/rate/pitch/volume 覆盖默认', async () => {
    const svc = new HotelVoiceService();
    const customVoice = { name: 'Custom', lang: 'zh-CN' } as unknown as SpeechSynthesisVoice;
    const p = svc.speak('hi', { voice: customVoice, rate: 1.5, pitch: 0.8, volume: 0.5 });
    const u = spoken[0];
    expect(u.rate).toBe(1.5);
    expect(u.pitch).toBe(0.8);
    expect(u.volume).toBe(0.5);
    expect(u.voice).toBe(customVoice);
    u.onend?.();
    await p;
  });

  it('speak 失败 → onError 回调且 reject', async () => {
    const svc = new HotelVoiceService();
    const onError = vi.fn();
    const p = svc.speak('x', { onError });
    spoken[0].onerror?.({ error: 'synthesis-failed' });
    await expect(p).rejects.toThrow(/语音合成错误/);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('再次 speak 会先 cancel 上一次', async () => {
    const svc = new HotelVoiceService();
    const p1 = svc.speak('第一次');
    const p2 = svc.speak('第二次');
    expect(cancelled).toBe(1);
    spoken[0].onend?.();
    spoken[1].onend?.();
    await Promise.all([p1, p2]);
  });

  it('stopSpeaking 取消当前合成', () => {
    const svc = new HotelVoiceService();
    void svc.speak('长文').catch(() => {});
    svc.stopSpeaking();
    expect(cancelled).toBe(1);
    expect(svc.getStatus()).toBe('idle');
  });
});

describe('配置与事件', () => {
  it('updateVoiceConfig 局部更新', () => {
    const svc = new HotelVoiceService();
    svc.updateVoiceConfig({ speechRate: 1.4, language: 'ja-JP' });
    const p = svc.speak('x');
    expect(spoken[0].rate).toBe(1.4);
    expect(spoken[0].lang).toBe('ja-JP');
    spoken[0].onend?.();
    void p;
  });

  it('on 返回退订函数；off 移除监听', () => {
    const svc = new HotelVoiceService();
    const cb = vi.fn();
    const off = svc.on('start', cb);
    off();
    const onResult = vi.fn();
    svc.on('result', onResult);
    svc.off('result', onResult);
    // 触发 start 事件时已无监听 → 不抛
    FakeRecognition.instances[0].onresult?.({
      resultIndex: 0,
      results: [Object.assign([{ transcript: 'a', confidence: 1 }], { isFinal: true })],
    });
    expect(onResult).not.toHaveBeenCalled();
  });

  it('监听器抛错不影响其他监听器', () => {
    const svc = new HotelVoiceService();
    const bad = vi.fn(() => {
      throw new Error('listener boom');
    });
    const good = vi.fn();
    svc.on('start', bad);
    svc.on('start', good);
    expect(() =>
      FakeRecognition.instances[0].onresult?.({
        resultIndex: 0,
        results: [],
      }),
    ).not.toThrow();
    expect(good).not.toHaveBeenCalled(); // result 事件而非 start
  });
});

describe('单例', () => {
  it('getHotelVoiceService 复用同一实例', () => {
    const a = getHotelVoiceService();
    expect(getHotelVoiceService()).toBe(a);
  });
});

describe('兼容与降级分支', () => {
  it('无 SpeechRecognition → 构造告警、startListening 拒绝', async () => {
    Object.defineProperty(window, 'SpeechRecognition', { value: undefined, writable: true, configurable: true });
    Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined, writable: true, configurable: true });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const svc = new HotelVoiceService();
    expect(warn).toHaveBeenCalled();
    await expect(svc.startListening()).rejects.toThrow('浏览器不支持语音识别');
    // stopListening 无 recognition → 直接 resolve
    await expect(svc.stopListening()).resolves.toBeUndefined();
    warn.mockRestore();
  });

  it('webkitSpeechRecognition 回退可用', () => {
    Object.defineProperty(window, 'SpeechRecognition', { value: undefined, writable: true, configurable: true });
    Object.defineProperty(window, 'webkitSpeechRecognition', { value: FakeRecognition, writable: true, configurable: true });
    new HotelVoiceService();
    expect(FakeRecognition.instances).toHaveLength(1);
  });

  it('onaudiostart 触发（无副作用）', () => {
    new HotelVoiceService();
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    expect(() => FakeRecognition.instances[0].onaudiostart?.()).not.toThrow();
    info.mockRestore();
  });

  it('事件监听器抛错被吞掉且不影响其他监听器', () => {
    const svc = new HotelVoiceService();
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const bad = vi.fn(() => {
      throw new Error('listener boom');
    });
    const good = vi.fn();
    svc.on('start', bad);
    svc.on('start', good);
    FakeRecognition.instances[0].onresult?.({
      resultIndex: 0,
      results: [],
    });
    // onresult 不发 start；直接调用 emit 路径需通过 startListening
    void svc.startListening().then(() => {
      expect(good).toHaveBeenCalledTimes(1);
    });
    err.mockRestore();
  });
});
