/**
 * @file: hotel-knowledge-base.test.ts
 * @description: HotelKnowledgeBase 全 API 测试 — 检索/分类/增删改/统计/单例
 * 注:本测试驱动发现并修复了 tokenize 正则尾随 `]` 的产品 bug(检索曾恒为空)
 * @author: YanYuCloudCube Team
 * @version: v1.0.1
 * @created: 2026-12-04
 * @status: active
 * @tags: [business],[knowledge-base],[unit]
 */
import { afterEach, describe, expect, it } from 'vitest';
import {
  HOTEL_KNOWLEDGE_BASE,
  HotelKnowledgeBase,
  getHotelKnowledgeBase,
  resetHotelKnowledgeBase,
} from '../hotel-engines/hotel-knowledge-base';
import type { KnowledgeArticle } from '../hotel-engines/hotel-knowledge-base';

function article(over: Partial<KnowledgeArticle> & Pick<KnowledgeArticle, 'id' | 'title' | 'category'>): KnowledgeArticle {
  return {
    content: '',
    keywords: [],
    priority: 'medium',
    difficulty: 'easy',
    lastUpdated: '2026-01-01',
    version: 1,
    tags: [],
    relatedArticles: [],
    applicableRoles: ['all'],
    ...over,
  };
}

const ARTICLES: KnowledgeArticle[] = [
  article({
    id: 'kb-1',
    title: '如何办理入住',
    category: 'check-in-out',
    content: '客人到店后出示身份证,前台核对信息后办理入住手续,发放房卡。',
    tags: ['入住', '身份证', '房卡'],
    keywords: ['入住', '办理', '房卡'],
  }),
  article({
    id: 'kb-2',
    title: '早餐时间与地点',
    category: 'dining',
    content: '早餐时间为每日 07:00-10:00,地点在二楼自助餐厅。',
    tags: ['早餐', '餐厅'],
    keywords: ['早餐', '餐厅', '时间'],
  }),
  article({
    id: 'kb-3',
    title: '投诉处理升级流程',
    category: 'complaints',
    content: '前台接到投诉后先安抚,无法解决时升级至值班经理,重大投诉上报店长。',
    tags: ['投诉', '升级'],
    keywords: ['投诉', '升级', '经理'],
    applicableRoles: ['manager', 'front-desk'],
  }),
];

function makeKb() {
  return new HotelKnowledgeBase(ARTICLES);
}

describe('HotelKnowledgeBase 检索', () => {
  it('默认知识库非空且可通过构造函数装载', () => {
    const kb = new HotelKnowledgeBase();
    expect(kb.getStats().totalArticles).toBe(HOTEL_KNOWLEDGE_BASE.length);
  });

  it('关键词命中返回结果并附相关性分数（tokenize 修复回归）', () => {
    const kb = makeKb();
    const results = kb.search({ query: '房卡 入住' });
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].article.id).toBe('kb-1');
    expect(results[0].relevanceScore).toBeGreaterThan(0);
    expect(results[0].matchedKeywords.length).toBeGreaterThan(0);
  });

  it('中文标点分隔同样可分词', () => {
    const kb = makeKb();
    const results = kb.search({ query: '入住,房卡。身份证' });
    expect(results[0]?.article.id).toBe('kb-1');
  });

  it('分类过滤只返回该分类', () => {
    const kb = makeKb();
    const results = kb.search({ query: '时间', category: 'dining' });
    expect(results.every((r) => r.article.category === 'dining')).toBe(true);
  });

  it('角色过滤排除不适用文章', () => {
    const kb = makeKb();
    const asGuest = kb.search({ query: '投诉 经理', role: 'guest' });
    expect(asGuest.some((r) => r.article.id === 'kb-3')).toBe(false);
    const asManager = kb.search({ query: '投诉 经理', role: 'manager' });
    expect(asManager.some((r) => r.article.id === 'kb-3')).toBe(true);
  });

  it('threshold 过高时过滤全部结果', () => {
    const kb = makeKb();
    expect(kb.search({ query: '房卡', threshold: 1.1 })).toEqual([]);
  });

  it('limit 限制返回数量', () => {
    const kb = makeKb();
    const results = kb.search({ query: '早餐 餐厅 时间', limit: 1 });
    expect(results).toHaveLength(1);
  });

  it('无命中词返回空数组', () => {
    const kb = makeKb();
    expect(kb.search({ query: '量子力学' })).toEqual([]);
  });

  it('排序按相关度降序', () => {
    const kb = makeKb();
    const results = kb.search({ query: '早餐 餐厅', threshold: 0.01 });
    const scores = results.map((r) => r.relevanceScore);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });
});

describe('HotelKnowledgeBase 读写', () => {
  it('getArticle 命中/未命中', () => {
    const kb = makeKb();
    expect(kb.getArticle('kb-1')?.title).toBe('如何办理入住');
    expect(kb.getArticle('nope')).toBeUndefined();
  });

  it('getCategories 返回中文名与计数', () => {
    const kb = makeKb();
    const cats = kb.getCategories();
    const checkIn = cats.find((c) => c.id === 'check-in-out');
    expect(checkIn?.count).toBe(1);
    expect(checkIn?.name).toBe('入住退房');
  });

  it('getPopularSearches 按搜索次数排序', () => {
    const kb = makeKb();
    kb.search({ query: '入住' });
    kb.search({ query: '入住' });
    kb.search({ query: '早餐' });
    expect(kb.getPopularSearches(2)[0]).toBe('入住');
  });

  it('addArticle 生成 id/lastUpdated/version', () => {
    const kb = makeKb();
    const created = kb.addArticle({
      title: 'WiFi 连接方法',
      category: 'technical',
      content: '搜索酒店 WiFi 并输入房号及姓氏首字母。',
      tags: ['wifi'],
      applicableRoles: ['all'],
      keywords: ['wifi', '网络'],
      priority: 'low',
      difficulty: 'easy',
      relatedArticles: [],
    });
    expect(created.id).toMatch(/^kb-custom-/);
    expect(created.version).toBe(1);
    expect(created.lastUpdated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(kb.getStats().totalArticles).toBe(4);
  });

  it('updateArticle 递增版本；未命中返回 null', () => {
    const kb = makeKb();
    const updated = kb.updateArticle('kb-1', { content: '新内容' });
    expect(updated?.version).toBe(2);
    expect(updated?.content).toBe('新内容');
    expect(kb.updateArticle('nope', { content: 'x' })).toBeNull();
  });

  it('deleteArticle 命中 true / 未命中 false', () => {
    const kb = makeKb();
    expect(kb.deleteArticle('kb-2')).toBe(true);
    expect(kb.getArticle('kb-2')).toBeUndefined();
    expect(kb.deleteArticle('kb-2')).toBe(false);
  });

  it('getStats 汇总总数/分类数/平均版本/最近更新', () => {
    const kb = makeKb();
    const stats = kb.getStats();
    expect(stats.totalArticles).toBe(3);
    expect(stats.categories).toBe(3);
    expect(stats.averageVersion).toBe(1);
    expect(stats.lastUpdate).toBe('2026-01-01');
  });

  it('空库 getStats 平均版本 0', () => {
    const kb = new HotelKnowledgeBase([]);
    expect(kb.getStats()).toMatchObject({ totalArticles: 0, averageVersion: 0, lastUpdate: '' });
  });
});

describe('知识库单例', () => {
  afterEach(() => resetHotelKnowledgeBase());

  it('getHotelKnowledgeBase 复用同一实例', () => {
    expect(getHotelKnowledgeBase()).toBe(getHotelKnowledgeBase());
  });

  it('reset 后重建', () => {
    const a = getHotelKnowledgeBase();
    resetHotelKnowledgeBase();
    expect(getHotelKnowledgeBase()).not.toBe(a);
  });

  it('reset 时传入自定义文章 → 新实例装载自定义集', () => {
    resetHotelKnowledgeBase();
    const kb = getHotelKnowledgeBase(ARTICLES);
    expect(kb.getStats().totalArticles).toBe(3);
  });
});
