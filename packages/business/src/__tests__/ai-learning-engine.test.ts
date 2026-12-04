/**
 * @file: ai-learning-engine.test.ts
 * @description: AILearningEngine 全 API 测试 — 反馈记录/质量指标/个性化学习/洞察/摘要/单例
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-04
 * @status: active
 * @tags: [business],[learning-engine],[unit]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AILearningEngine,
  getAILearningEngine,
  resetAILearningEngine,
} from '../hotel-engines/ai-learning-engine';
import type { InteractionFeedback } from '../hotel-engines/ai-learning-engine';

type FeedbackInput = Omit<InteractionFeedback, 'id' | 'timestamp'>;

function fb(over: Partial<FeedbackInput> = {}): FeedbackInput {
  return {
    interactionId: 'int-1',
    staffId: 'staff-a',
    messageId: 'msg-1',
    type: 'satisfaction',
    rating: 5,
    source: 'guest',
    ...over,
  } as FeedbackInput;
}

describe('AILearningEngine', () => {
  let engine: AILearningEngine;

  beforeEach(() => {
    resetAILearningEngine();
    engine = new AILearningEngine({ minFeedbackForAnalysis: 3, autoOptimizationEnabled: false });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('反馈记录', () => {
    it('recordFeedback 生成 id/timestamp 并返回完整记录', () => {
      const r = engine.recordFeedback(fb());
      expect(r.id).toMatch(/^feedback-/);
      expect(typeof r.timestamp).toBe('number');
      expect(r.staffId).toBe('staff-a');
    });

    it('recordFeedbackBatch 批量记录', () => {
      const rs = engine.recordFeedbackBatch([fb(), fb({ messageId: 'msg-2' })]);
      expect(rs).toHaveLength(2);
      expect(engine.getLearningSummary().totalFeedbackRecords).toBe(2);
    });
  });

  describe('质量指标', () => {
    it('反馈不足阈值 → 返回默认指标', () => {
      engine.recordFeedback(fb());
      const m = engine.calculateQualityMetrics('staff-a');
      expect(m.staffId).toBe('staff-a');
      expect(m.totalInteractions).toBe(0);
      expect(m.trend).toBe('stable');
    });

    it('足量反馈 → 计算满意度/准确度/分布', () => {
      engine.recordFeedback(fb({ type: 'satisfaction', rating: 5 }));
      engine.recordFeedback(fb({ type: 'satisfaction', rating: 4 }));
      engine.recordFeedback(fb({ type: 'accuracy', rating: 5 }));
      engine.recordFeedback(fb({ type: 'helpfulness', rating: 3 }));
      const m = engine.calculateQualityMetrics('staff-a');
      expect(m.totalInteractions).toBe(4);
      expect(m.averageSatisfaction).toBe(90); // (5+4)/2*20
      expect(m.averageAccuracy).toBe(100);
      expect(m.averageHelpfulness).toBe(60);
      // 10分制→5星: 5→3星, 4→2星
      expect(m.satisfactionDistribution[3]).toBe(1);
      expect(m.satisfactionDistribution[2]).toBe(1);
    });

    it('空反馈类型的平均值回落 0', () => {
      engine.recordFeedback(fb({ type: 'satisfaction' }));
      engine.recordFeedback(fb({ type: 'satisfaction' }));
      engine.recordFeedback(fb({ type: 'satisfaction' }));
      const m = engine.calculateQualityMetrics('staff-a');
      expect(m.averageAccuracy).toBe(0);
      expect(m.averageHelpfulness).toBe(0);
    });

    it('不同员工互不串数据', () => {
      for (let i = 0; i < 3; i++) engine.recordFeedback(fb({ staffId: 'staff-a', rating: 5 }));
      for (let i = 0; i < 3; i++) engine.recordFeedback(fb({ staffId: 'staff-b', rating: 2 }));
      expect(engine.calculateQualityMetrics('staff-a').averageSatisfaction).toBe(100);
      expect(engine.calculateQualityMetrics('staff-b').averageSatisfaction).toBe(40);
    });
  });

  describe('个性化档案', () => {
    it('首次获取 → 初始化默认档案', () => {
      const p = engine.getPersonalizationProfile('staff-x');
      expect(p.staffId).toBe('staff-x');
      expect(p.version).toBe(1);
      expect(p.adjustedResponseLength).toBe('moderate');
      expect(Array.isArray(p.successfulPatterns)).toBe(true);
    });

    it('低满意度 → 降低 temperature（保守化）', () => {
      for (let i = 0; i < 3; i++) engine.recordFeedback(fb({ rating: 2 }));
      const p = engine.updatePersonalizationFromLearning('staff-a');
      expect(p.adjustedTemperature).toBeLessThan(0.7);
      expect(p.version).toBe(2);
    });

    it('高满意度 → 提升 temperature（创意化）', () => {
      for (let i = 0; i < 4; i++) engine.recordFeedback(fb({ rating: 5 }));
      const p = engine.updatePersonalizationFromLearning('staff-a');
      expect(p.adjustedTemperature).toBeGreaterThan(0.7);
    });

    it('improvementAreas 由低分指标生成', () => {
      engine.recordFeedback(fb({ type: 'satisfaction', rating: 2 }));
      engine.recordFeedback(fb({ type: 'accuracy', rating: 2 }));
      engine.recordFeedback(fb({ type: 'helpfulness', rating: 2 }));
      const p = engine.updatePersonalizationFromLearning('staff-a');
      expect(p.improvementAreas.length).toBeGreaterThan(0);
    });

    it('applyPersonalizationToRequest 注入 temperature 并保留 maxTokens', () => {
      const out = engine.applyPersonalizationToRequest('staff-a', { maxTokens: 256 });
      expect(out.temperature).toBeTypeOf('number');
      expect(out.maxTokens).toBe(256);
    });
  });

  describe('洞察与摘要', () => {
    it('getInsights 支持 type/impact/limit 过滤', () => {
      expect(engine.getInsights()).toEqual([]);
      expect(engine.getInsights({ type: 'strength', impact: 'high', limit: 5 })).toEqual([]);
    });

    it('getLearningSummary 汇总全体数据', () => {
      for (let i = 0; i < 3; i++) engine.recordFeedback(fb({ staffId: 'staff-a', rating: 5 }));
      for (let i = 0; i < 3; i++) engine.recordFeedback(fb({ staffId: 'staff-b', rating: 3 }));
      const s = engine.getLearningSummary();
      expect(s.totalFeedbackRecords).toBe(6);
      expect(s.totalStaffTracked).toBe(2);
      expect(s.averageSatisfactionAcrossAllStaff).toBe(80); // (100+60)/2
      expect(s.topPerformers[0]).toBe('staff-a');
      expect(s.mostCommonImprovementArea).toBeTypeOf('string');
    });

    it('无满意反馈员工不计入平均', () => {
      engine.recordFeedback(fb({ staffId: 'staff-c', type: 'speed', rating: 5 }));
      const s = engine.getLearningSummary();
      expect(s.averageSatisfactionAcrossAllStaff).toBe(0);
    });
  });
});

describe('单例工厂', () => {
  afterEach(() => {
    resetAILearningEngine();
  });

  it('getAILearningEngine 返回同一实例', () => {
    const a = getAILearningEngine();
    const b = getAILearningEngine();
    expect(a).toBe(b);
  });

  it('resetAILearningEngine 后新建实例', () => {
    const a = getAILearningEngine();
    resetAILearningEngine();
    const b = getAILearningEngine();
    expect(a).not.toBe(b);
  });
});
