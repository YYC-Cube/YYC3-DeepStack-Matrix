/**
 * @file: lib-multimodal-emotion-engine.test.ts
 * @description: MultimodalEmotionEngine 单元测试 — 四模态分析/权重/融合/历史（adjustEmotion 含随机分支用固定 mock）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[test],[lib],[emotion],[multimodal]
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import multimodalEmotionEngine, { default as defaultEngine } from '../lib/MultimodalEmotionEngine';
import musicEventBus from '../lib/MusicEventBus';

describe('MultimodalEmotionEngine', () => {
  beforeEach(() => {
    musicEventBus.clearHistory();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('analyzeTextModality：正向文本', () => {
    const r = multimodalEmotionEngine.analyzeTextModality({ text: 'happy great love', source: 'chat' });
    expect(['happy', 'excited']).toContain(r.emotion);
    expect(r.confidence).toBeGreaterThan(0);
  });

  it('analyzeVoiceModality：转写 + 音高/语速/停顿调整（固定 Math.random 使 adjustEmotion 恒转目标）', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0); // < threshold → 恒调整
    const r = multimodalEmotionEngine.analyzeVoiceModality({
      transcript: 'happy great love it',
      pitch: 1.5, // >1.2 → excited 调整
      rate: 1.5, // >1.3 → anxious 调整
      pauses: [1, 2, 3, 4], // >3 → confused 调整
    });
    // 多次调整后最终情感取决于最后命中的调整分支（confused 概率覆盖）
    expect(['excited', 'anxious', 'confused', 'happy']).toContain(r.emotion);
    expect(r.confidence).toBeLessThanOrEqual(1);

    // 低音高 + 慢语速
    const r2 = multimodalEmotionEngine.analyzeVoiceModality({ transcript: '', pitch: 0.5, rate: 0.5 });
    expect(['sad', 'calm', 'neutral']).toContain(r2.emotion);
  });

  it('analyzeBehaviorModality：点击频率/停留/滚动阈值', () => {
    // 2026-12-12 CI 修复: scrollSpeed<30 走 adjustEmotion('calm', 0.1)，真实随机 ~10% 概率把
    // anxious 翻成 calm——钉死 random=0.99 使 adjustEmotion 恒不转换，断言确定性
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const anxious = multimodalEmotionEngine.analyzeBehaviorModality({ clickFrequency: 20, dwellTime: 2, scrollSpeed: 10 });
    expect(anxious.emotion).toBe('anxious');
    expect(anxious.confidence).toBeGreaterThan(0.4);

    const calm = multimodalEmotionEngine.analyzeBehaviorModality({ clickFrequency: 1, dwellTime: 30, scrollSpeed: 10 });
    expect(calm.emotion).toBe('calm');
    randSpy.mockRestore();
  });

  it('analyzePhysiologicalModality：心率/皮电/表情', () => {
    const excited = multimodalEmotionEngine.analyzePhysiologicalModality({ heartRate: 120 });
    expect(excited.emotion).toBe('excited');

    const calm = multimodalEmotionEngine.analyzePhysiologicalModality({ heartRate: 50 });
    expect(calm.emotion).toBe('calm');

    const happy = multimodalEmotionEngine.analyzePhysiologicalModality({ heartRate: 70, facialExpression: 'smile' });
    expect(happy.emotion).toBe('happy');

    const angry = multimodalEmotionEngine.analyzePhysiologicalModality({ facialExpression: 'anger' });
    expect(angry.emotion).toBe('angry');

    const unknownExpr = multimodalEmotionEngine.analyzePhysiologicalModality({ facialExpression: 'grimace' });
    expect(unknownExpr.emotion).toBe('neutral');
  });

  it('setModalityWeight：覆盖权重与可靠性', () => {
    multimodalEmotionEngine.setModalityWeight('text', 0.5, 0.99);
    const r = multimodalEmotionEngine.processText('happy great');
    expect(r.contributions.text).toBeGreaterThan(0);
    multimodalEmotionEngine.setModalityWeight('text', 0.35, 0.8); // 还原默认
  });

  it('fuse：空输入回退 neutral/confidence 0.5 且不 emit', () => {
    const r = multimodalEmotionEngine.fuse([]);
    expect(r.emotion.type).toBe('neutral');
    expect(r.confidence).toBe(0.5);
    expect(r.emotion.intensity).toBe(0);
    // fuse 无论有无输入都会 emit 一次 emotion:detected（空输入也发 neutral）
    expect(musicEventBus.getHistory().filter((e) => e.type === 'emotion:detected')).toHaveLength(1);
  });

  it('processText：融合 + 写历史 + emit emotion:detected', () => {
    const r = multimodalEmotionEngine.processText('happy great love today', 'chat');
    expect(r.emotion.confidence).toBeGreaterThan(0);
    expect(r.contributions.text).toBeGreaterThan(0);
    expect(r.contributions.voice).toBe(0); // 未输入的模态贡献为 0
    expect(multimodalEmotionEngine.getCurrentFusedEmotion()!.timestamp).toBe(r.timestamp);
    // processText 产生 2 次事件：emotionMusicBridge.detectEmotion + fuse 自身各 1 次
    expect(musicEventBus.getHistory().filter((e) => e.type === 'emotion:detected')).toHaveLength(2);
  });

  it('processVoice / processBehavior 通路', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99); // adjustEmotion 恒不触发
    const v = multimodalEmotionEngine.processVoice({ transcript: '', pitch: 1, rate: 1 });
    expect(v.emotion.type).toBe('neutral');
    const b = multimodalEmotionEngine.processBehavior({ clickFrequency: 1, dwellTime: 30, scrollSpeed: 10 });
    expect(b.emotion.type).toBe('calm');
  });

  it('processMultimodal：文本主导时融合文本情感', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const r = multimodalEmotionEngine.processMultimodal(
      'happy great love wonderful awesome',
      { transcript: '', pitch: 1, rate: 1 },
      { clickFrequency: 1, dwellTime: 30, scrollSpeed: 10 },
    );
    expect(['happy', 'excited']).toContain(r.emotion.type);
    expect(r.contributions.text).toBeGreaterThan(r.contributions.behavior);
    expect(multimodalEmotionEngine.getFusionHistory().length).toBeGreaterThanOrEqual(1);
  });

  it('历史滚动上限 50；默认导出为同一实例', () => {
    for (let i = 0; i < 55; i++) {
      multimodalEmotionEngine.processText('neutral text');
    }
    expect(multimodalEmotionEngine.getFusionHistory()).toHaveLength(50);
    expect(defaultEngine).toBe(multimodalEmotionEngine);
  });
});
