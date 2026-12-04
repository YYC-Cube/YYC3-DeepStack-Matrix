/**
 * @file: coverage-boost.test.ts
 * @description: business 包覆盖率收口补测 — 学习引擎洞察/自动优化、酒店路由复杂度、面板交互分支
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-04
 * @status: active
 * @tags: [business],[coverage],[insights],[routing]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AILearningEngine, resetAILearningEngine } from '../hotel-engines/ai-learning-engine';
import type { InteractionFeedback } from '../hotel-engines/ai-learning-engine';
import { AIFamilyHotelManager } from '../hotel-engines/ai-family-hotel-manager';
import type { FamilyMessage, HotelStaffMember } from '../hotel-engines/ai-family-hotel.types';

type FeedbackInput = Omit<InteractionFeedback, 'id' | 'timestamp'>;
const fb = (over: Partial<FeedbackInput> = {}): FeedbackInput =>
  ({
    interactionId: 'i',
    staffId: 'staff-a',
    messageId: 'm',
    type: 'satisfaction',
    rating: 5,
    source: 'guest',
    ...over,
  }) as FeedbackInput;

/* ───────────── 学习引擎：洞察与自动优化 ───────────── */

describe('学习引擎洞察生成（generateInsights 三分支）', () => {
  let engine: AILearningEngine;

  beforeEach(() => {
    resetAILearningEngine();
    engine = new AILearningEngine({ minFeedbackForAnalysis: 2, autoOptimizationEnabled: false });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function boost(staffId: string) {
    // 先建立档案（generateInsights 只遍历已有档案）
    engine.getPersonalizationProfile(staffId);
  }

  it('高满意度 → strength 洞察', () => {
    boost('staff-high');
    for (let i = 0; i < 3; i++) {
      engine.recordFeedback(fb({ staffId: 'staff-high', rating: 5 }));
    }
    (engine as unknown as { generateInsights: () => void }).generateInsights();
    const insights = engine.getInsights({ type: 'strength' });
    expect(insights.length).toBeGreaterThan(0);
    expect(insights[0].affectedStaffIds).toContain('staff-high');
    expect(engine.getInsights({ impact: 'high', limit: 1 }).length).toBeLessThanOrEqual(1);
  });

  it('低满意度 → weakness 洞察', () => {
    boost('staff-low');
    for (let i = 0; i < 3; i++) {
      engine.recordFeedback(fb({ staffId: 'staff-low', rating: 1 }));
    }
    (engine as unknown as { generateInsights: () => void }).generateInsights();
    expect(engine.getInsights({ type: 'weakness' }).length).toBeGreaterThan(0);
  });

  it('满意度下滑 >10% → pattern 洞察（下降趋势）', () => {
    boost('staff-decline');
    // 第一次计算：100 分
    for (let i = 0; i < 2; i++) engine.recordFeedback(fb({ staffId: 'staff-decline', rating: 5 }));
    engine.calculateQualityMetrics('staff-decline');
    // 增加低分反馈：均值 (5+5+1+1)/4*20 = 60 → 相比 100 下降 40%
    for (let i = 0; i < 2; i++) engine.recordFeedback(fb({ staffId: 'staff-decline', rating: 1 }));
    (engine as unknown as { generateInsights: () => void }).generateInsights();
    expect(engine.getInsights({ type: 'pattern' }).length).toBeGreaterThan(0);
  });
});

describe('学习引擎：自动优化与模式识别', () => {
  let engine: AILearningEngine;

  beforeEach(() => {
    resetAILearningEngine();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('autoOptimization 开启 → 达标反馈触发异步个性化更新', async () => {
    engine = new AILearningEngine({ minFeedbackForAnalysis: 2, autoOptimizationEnabled: true });
    engine.getPersonalizationProfile('staff-auto');
    for (let i = 0; i < 2; i++) {
      engine.recordFeedback(fb({ staffId: 'staff-auto', rating: 5 }));
    }
    await vi.advanceTimersByTimeAsync(1);
    const profile = engine.getPersonalizationProfile('staff-auto');
    // 初始化 version=1;自动优化后 +1
    expect(profile.version).toBeGreaterThan(1);
  });

  it('高分带评论反馈 → 成功模式关键词提炼', () => {
    engine = new AILearningEngine({ minFeedbackForAnalysis: 2, autoOptimizationEnabled: false });
    engine.recordFeedback(
      fb({ staffId: 'staff-pat', rating: 9, comment: '耐心 专业 快速响应 耐心' }),
    );
    engine.recordFeedback(
      fb({ staffId: 'staff-pat', rating: 10, comment: '专业 细致 耐心' }),
    );
    const p = engine.updatePersonalizationFromLearning('staff-pat');
    expect(p.successfulPatterns.length).toBeGreaterThan(0);
    // 最高频词应排在前
    expect(['耐心', '专业']).toContain(p.successfulPatterns[0].pattern);
    expect(p.successfulPatterns[0].usageCount).toBeGreaterThan(1);
  });

  it('多指标低分 → 多个改进领域（含响应速度/升级率分支）', () => {
    engine = new AILearningEngine({ minFeedbackForAnalysis: 2, autoOptimizationEnabled: false });
    // 低分 + 超长响应时间
    for (let i = 0; i < 3; i++) {
      engine.recordFeedback(
        fb({
          staffId: 'staff-bad',
          type: 'satisfaction',
          rating: 1,
          context: { resolutionTimeMs: 9000 },
        }),
      );
    }
    const p = engine.updatePersonalizationFromLearning('staff-bad');
    expect(p.improvementAreas).toContain('客户满意度待提升');
    expect(p.improvementAreas).toContain('响应速度偏慢');
  });

  it('各类型反馈齐备 → 准确度/帮助性分支同时命中', () => {
    engine = new AILearningEngine({ minFeedbackForAnalysis: 2, autoOptimizationEnabled: false });
    engine.recordFeedback(fb({ staffId: 'staff-mix', type: 'satisfaction', rating: 5 }));
    engine.recordFeedback(fb({ staffId: 'staff-mix', type: 'accuracy', rating: 2 }));
    engine.recordFeedback(fb({ staffId: 'staff-mix', type: 'helpfulness', rating: 2 }));
    const m = engine.calculateQualityMetrics('staff-mix');
    expect(m.averageAccuracy).toBe(40);
    const p = engine.updatePersonalizationFromLearning('staff-mix');
    expect(p.improvementAreas).toContain('回答准确性需改进');
    expect(p.improvementAreas).toContain('帮助有效性不足');
  });

  it('表现平稳且指标正常 → "整体表现良好"', () => {
    engine = new AILearningEngine({ minFeedbackForAnalysis: 2, autoOptimizationEnabled: false });
    for (let i = 0; i < 3; i++) {
      engine.recordFeedback(fb({ staffId: 'staff-ok', type: 'satisfaction', rating: 4 }));
      engine.recordFeedback(fb({ staffId: 'staff-ok', type: 'accuracy', rating: 4 }));
      engine.recordFeedback(fb({ staffId: 'staff-ok', type: 'helpfulness', rating: 4 }));
    }
    const p = engine.updatePersonalizationFromLearning('staff-ok');
    expect(p.improvementAreas).toContain('整体表现良好');
  });
});

/* ───────────── 酒店管理器：路由 / 复杂度 / 模型响应分支 ───────────── */

type Private = {
  assessComplexity: (m: FamilyMessage) => string;
  selectBestModel: (s: HotelStaffMember, m: FamilyMessage) => { modelId: string };
  generateResponse: (
    s: HotelStaffMember,
    model: { modelId: string },
    m: FamilyMessage,
    c: unknown,
  ) => Promise<{ text: string }>;
  matchesRule: (cond: unknown, s: HotelStaffMember, m: FamilyMessage) => boolean;
};

function msg(text: string): FamilyMessage {
  return { content: { text } } as unknown as FamilyMessage;
}

describe('酒店管理器：复杂度评估四分档', () => {
  it('simple/moderate/complex/very-complex 全覆盖', () => {
    const m = new AIFamilyHotelManager() as unknown as Private;
    expect(m.assessComplexity(msg('你好'))).toBe('simple');
    expect(m.assessComplexity(msg('请帮我查一下入住时间'))).toBe('moderate');
    expect(m.assessComplexity(msg('请帮我看看数据库连接 API 是不是出问题了'))).toBe('complex');
    expect(
      m.assessComplexity(
        msg('紧急！请立即帮我处理数据库服务器部署失败的问题，另外还要检查 API 调试日志，这是一段很长的描述'.repeat(4)),
      ),
    ).toBe('very-complex');
  });

  it('多问号 → complex；长文本 → complex', () => {
    const m = new AIFamilyHotelManager() as unknown as Private;
    expect(m.assessComplexity(msg('几点入住?几点退房?'))).toBe('complex');
    expect(m.assessComplexity(msg('啊'.repeat(201)))).toBe('complex');
  });
});

describe('酒店管理器：模型路由与响应生成分支', () => {
  it('selectBestModel 对四位成员返回模型', () => {
    const manager = new AIFamilyHotelManager();
    const priv = manager as unknown as Private;
    for (const staff of manager.getAllStaffMembers()) {
      const chosen = priv.selectBestModel(staff, msg('请帮我处理一下客人投诉，比较紧急'));
      expect(chosen.modelId).toBeTypeOf('string');
    }
  });

  it('generateResponse 五模型分支均可产出文本', async () => {
    const manager = new AIFamilyHotelManager();
    const priv = manager as unknown as Private;
    const staff = manager.getAllStaffMembers()[0];
    // cogagent 分支会写 conversation.decisionLog，需要最小会话形状
    const fakeConversation = { decisionLog: [], messages: [], participants: [] };
    for (const modelId of ['chatglm3-6b', 'codegeex4-all-9b', 'cogagent', 'cogvideox-5b', 'unknown-model']) {
      const out = await priv.generateResponse(
        staff,
        { modelId },
        msg('帮我查一下入住和退房'),
        fakeConversation as never,
      );
      expect(out.text.length).toBeGreaterThan(0);
    }
  });

  it('matchesRule：能力/复杂度/时段条件', () => {
    const manager = new AIFamilyHotelManager();
    const priv = manager as unknown as Private;
    const staff = manager.getAllStaffMembers()[0];
    const simple = msg('你好');
    // 无附加条件 → 恒真
    expect(priv.matchesRule({}, staff, simple)).toBe(true);
    // 复杂度不匹配 → false
    expect(priv.matchesRule({ taskComplexity: 'very-complex' }, staff, simple)).toBe(false);
    // 能力具备 → true；不具备 → false
    expect(priv.matchesRule({ requiredCapabilities: ['chat'] }, staff, simple)).toBe(true);
    expect(priv.matchesRule({ requiredCapabilities: ['no-such-cap'] }, staff, simple)).toBe(false);
    // 时段条件：用一个必然不满足的方向断言（9-18 点外/内取决于当前时间，取反验证）
    const hour = new Date().getHours();
    const isBusiness = hour >= 9 && hour <= 18;
    if (isBusiness) {
      expect(priv.matchesRule({ timeOfDay: 'business-hours' }, staff, simple)).toBe(true);
      expect(priv.matchesRule({ timeOfDay: 'after-hours' }, staff, simple)).toBe(false);
    } else {
      expect(priv.matchesRule({ timeOfDay: 'business-hours' }, staff, simple)).toBe(false);
      expect(priv.matchesRule({ timeOfDay: 'after-hours' }, staff, simple)).toBe(true);
    }
  });

  it('全局 error 事件桥接为管理器 error 事件', () => {
    const m = new AIFamilyHotelManager();
    const onErr = vi.fn();
    m.on('error', onErr);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    window.dispatchEvent(new ErrorEvent('error', { error: new Error('global') }));
    expect(onErr).toHaveBeenCalledTimes(1);
    errSpy.mockRestore();
  });
});
