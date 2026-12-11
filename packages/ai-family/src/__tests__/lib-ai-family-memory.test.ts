/**
 * @file: lib-ai-family-memory.test.ts
 * @description: AIFamilyMemoryManager 单元测试 — CRUD/版本控制/搜索/统计/导入导出/持久化
 *   fake timers 全链路（自动保存 30s interval）；localStorage 测试间清零
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[test],[lib],[memory]
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  AIFamilyMemoryManager,
  getMemoryInstance,
  destroyMemoryInstance,
} from '../lib/ai-family-memory';
import type { MemoryArchive } from '../lib/ai-family.types';

function textContent(data: string): { type: 'text'; data: string } {
  return { type: 'text', data };
}

function mkManager(): AIFamilyMemoryManager {
  return new AIFamilyMemoryManager();
}

describe('AIFamilyMemoryManager', () => {
  let mgr: AIFamilyMemoryManager;

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    mgr = mkManager();
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it('createMemory：完整字段 + 时间线 + 文本情感分析', () => {
    const created = vi.fn();
    mgr.on('memory:created', created);

    const mem = mgr.createMemory('navigator', {
      title: '第一次家庭旅行',
      description: '去海边',
      category: 'moment',
      content: textContent('we were so happy and the view was wonderful'),
      tags: ['travel', 'family'],
      emotion: 'joy',
      relatedMembers: ['creative'],
      sourceDevice: 'dev-mac',
    });

    expect(mem.id).toMatch(/^mem-\d+-/);
    expect(mem.ownerId).toBe('navigator');
    expect(mem.isEncrypted).toBe(true);
    expect(mem.isPermanent).toBe(false);
    expect(mem.version).toBe(1);
    expect(mem.viewCount).toBe(0);
    expect(mem.timeline).toHaveLength(1);
    expect(mem.timeline![0]!.type).toBe('created');
    expect(mem.emotion!.primary).toBe('joy');
    expect(mem.emotion!.emojis).toContain('😊');
    expect(mem.sentiment!.overall).toBe('positive');
    expect(created).toHaveBeenCalledTimes(1);
  });

  it('createMemory：非文本内容不做情感分析；image 元数据生成', () => {
    const mem = mgr.createMemory('thinker', {
      title: '照片',
      category: 'moment',
      content: { type: 'image', data: { blob: 'raw' } },
    });
    expect(mem.sentiment).toBeUndefined();
    expect(mem.content.metadata).toMatchObject({ dimensions: { width: 0, height: 0 } });

    const audio = mgr.createMemory('thinker', {
      title: '语音',
      category: 'conversation',
      content: { type: 'voice-note', data: 'hello sad day' },
    });
    expect(audio.content.metadata).toHaveProperty('durationMs', 0);
    expect(audio.sentiment!.overall).toBe('negative');
  });

  it('getMemory：viewCount 递增 + viewed 时间线事件', () => {
    const viewed = vi.fn();
    mgr.on('memory:viewed', viewed);
    const mem = mgr.createMemory('u1', { title: 'T', category: 'moment', content: textContent('body') });

    mgr.getMemory(mem.id);
    expect(mem.viewCount).toBe(1);
    expect(mem.timeline!.some((e) => e.type === 'viewed')).toBe(true);
    expect(viewed).toHaveBeenCalledTimes(1);
    expect(mgr.getMemory('mem-nope')).toBeUndefined();
  });

  it('setMemberContext：时间线事件记录操作者', () => {
    mgr.setMemberContext('creative');
    const mem = mgr.createMemory('u1', { title: 'T', category: 'moment', content: textContent('x') });
    mgr.updateMemory(mem.id, { title: 'T2' });
    const edited = mem.timeline!.find((e) => e.type === 'edited');
    expect(edited!.byMemberId).toBe('creative');
  });

  it('updateMemory：版本快照 + version/editCount 递增', () => {
    const mem = mgr.createMemory('u1', { title: 'V1', category: 'moment', content: textContent('happy day') });
    const updated = mgr.updateMemory(mem.id, {
      title: 'V2',
      content: textContent('sad night'),
    });

    expect(updated!.version).toBe(2);
    expect(updated!.editCount).toBe(1);
    expect(updated!.title).toBe('V2');
    expect(updated!.previousVersions).toHaveLength(1);
    expect(JSON.parse(updated!.previousVersions![0]!).title).toBe('V1');
    expect(updated!.sentiment!.overall).toBe('negative');
    expect(mgr.updateMemory('mem-nope', { title: 'X' })).toBeNull();
  });

  it('deleteMemory：永久记忆拒删，普通记忆可删', () => {
    const denied = vi.fn();
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mgr.on('memory:delete-denied', denied);

    const perm = mgr.createMemory('u1', { title: 'P', category: 'legacy', content: textContent('x'), isPermanent: true });
    const normal = mgr.createMemory('u1', { title: 'N', category: 'moment', content: textContent('y') });

    expect(mgr.deleteMemory(perm.id)).toBe(false);
    expect(denied).toHaveBeenCalledTimes(1);

    expect(mgr.deleteMemory(normal.id)).toBe(true);
    expect(mgr.getMemory(normal.id)).toBeUndefined();
    expect(mgr.deleteMemory('mem-nope')).toBe(false);
    warnSpy.mockRestore();
  });

  it('restoreMemory：回滚到上一版本并继续递增版本号', () => {
    const mem = mgr.createMemory('u1', { title: 'V1', category: 'moment', content: textContent('a') });
    mgr.updateMemory(mem.id, { title: 'V2' });

    const restored = mgr.restoreMemory(mem.id)!;
    expect(restored.title).toBe('V1');
    expect(restored.version).toBe(3); // restore 也 +1
    expect(mem.timeline!.some((e) => e.type === 'restored')).toBe(true);
    expect(mgr.restoreMemory('mem-nope')).toBeNull();
  });

  it('getAllMemories/ByCategory/ByTag：按时间倒序与 owner 过滤', () => {
    const m1 = mgr.createMemory('u1', { title: 'A', category: 'moment', content: textContent('1'), tags: ['music'] });
    vi.advanceTimersByTime(10);
    const m2 = mgr.createMemory('u2', { title: 'B', category: 'achievement', content: textContent('2'), tags: ['Music'] });
    vi.advanceTimersByTime(10);
    const m3 = mgr.createMemory('u1', { title: 'C', category: 'moment', content: textContent('3'), tags: ['sports'] });

    expect(mgr.getAllMemories().map((m) => m.id)).toEqual([m3.id, m2.id, m1.id]);
    expect(mgr.getAllMemories('u1')).toHaveLength(2);
    expect(mgr.getMemoriesByCategory('moment')).toHaveLength(2);
    expect(mgr.getMemoriesByTag('MUSIC')).toHaveLength(2); // 大小写不敏感子串匹配
    expect(mgr.getMemoriesByTag('sports', 'u1')).toHaveLength(1);
  });

  it('searchMemories：文本命中 + 过滤器 + 相关性排序 + limit', () => {
    vi.advanceTimersByTime(1000);
    const titleHit = mgr.createMemory('u1', { title: '量子力学笔记', category: 'learning', content: textContent('nothing here'), tags: ['physics'] });
    const contentHit = mgr.createMemory('u1', { title: '随手记', category: 'reflection', content: textContent('studying 量子 today') });
    mgr.createMemory('u2', { title: '别人的量子', category: 'learning', content: textContent('x') });

    const r1 = mgr.searchMemories('量子', { ownerId: 'u1' });
    expect(r1.map((m) => m.id)).toEqual([titleHit.id, contentHit.id]); // 标题命中权重更高排前

    const r2 = mgr.searchMemories('量子', { categories: ['learning'], ownerId: 'u1' });
    expect(r2.map((m) => m.id)).toEqual([titleHit.id]);

    expect(mgr.searchMemories('nomatch')).toHaveLength(0);
    expect(mgr.searchMemories('量子', { limit: 1 })).toHaveLength(1);
  });

  it('getRelatedMemories：按关联成员与标签查找并去重', () => {
    vi.advanceTimersByTime(10);
    const main = mgr.createMemory('u1', { title: '主', category: 'moment', content: textContent('x'), tags: ['beach'], relatedMembers: ['u2'] });
    vi.advanceTimersByTime(10);
    const byMember = mgr.createMemory('u2', { title: '成员', category: 'moment', content: textContent('y') });
    vi.advanceTimersByTime(10);
    const byTag = mgr.createMemory('u3', { title: '标签', category: 'moment', content: textContent('z'), tags: ['beach'] });
    vi.advanceTimersByTime(10);
    mgr.createMemory('u4', { title: '无关', category: 'moment', content: textContent('w'), tags: ['city'] });

    const related = mgr.getRelatedMemories(main.id);
    expect(related.map((m) => m.id)).toContain(byMember.id);
    expect(related.map((m) => m.id)).toContain(byTag.id);
    expect(related).toHaveLength(2);
    expect(mgr.getRelatedMemories('mem-nope')).toEqual([]);
  });

  it('getMemoryStats：分布/月度趋势/存储估算', () => {
    mgr.createMemory('u1', { title: 'A', category: 'moment', content: textContent('a'), emotion: 'joy' });
    mgr.createMemory('u1', { title: 'B', category: 'moment', content: textContent('b'), emotion: 'joy' });
    mgr.createMemory('u1', { title: 'C', category: 'dream', content: textContent('c'), isPermanent: true });
    mgr.updateMemory(mgr.getAllMemories('u1')[0]!.id, { title: 'A2' });

    const stats = mgr.getMemoryStats('u1');
    expect(stats.totalMemories).toBe(3);
    expect(stats.permanentMemories).toBe(1);
    expect(stats.categoryDistribution.moment).toBe(2);
    expect(stats.categoryDistribution.dream).toBe(1);
    expect(stats.emotionDistribution.joy).toBe(2);
    expect(stats.monthlyTrend).toHaveLength(1);
    expect(stats.storageUsedBytes).toBeGreaterThan(0);
    expect(stats.averageVersionCount).toBeCloseTo(4 / 3);
    expect(mgr.getMemoryStats('nobody').totalMemories).toBe(0);
  });

  it('getTimeline：成员过滤 + 日期范围 + 正序 + limit', () => {
    const start = Date.now();
    const m1 = mgr.createMemory('u1', { title: 'A', category: 'moment', content: textContent('a'), relatedMembers: ['u2'] });
    vi.advanceTimersByTime(100);
    const m2 = mgr.createMemory('u2', { title: 'B', category: 'moment', content: textContent('b') });
    vi.advanceTimersByTime(100);
    const m3 = mgr.createMemory('u3', { title: 'C', category: 'moment', content: textContent('c') });

    const t1 = mgr.getTimeline('u2');
    expect(t1.map((m) => m.id)).toEqual([m1.id, m2.id]); // m1 关联了 u2

    const t2 = mgr.getTimeline(undefined, { startDate: start + 50 });
    expect(t2.map((m) => m.id)).toEqual([m2.id, m3.id]);

    const t3 = mgr.getTimeline(undefined, { endDate: start + 150 });
    expect(t3.map((m) => m.id)).toEqual([m1.id, m2.id]);

    const t4 = mgr.getTimeline(undefined, { limit: 2 });
    expect(t4.map((m) => m.id)).toEqual([m2.id, m3.id]); // 最近 2 条
  });

  it('exportMemories：json 与 csv 两种格式', () => {
    mgr.createMemory('u1', { title: '标题,含逗号', category: 'moment', content: textContent('a'), tags: ['t1', 't2'], emotion: 'joy' });

    const json = mgr.exportMemories('u1');
    const parsed = JSON.parse(json);
    expect(parsed.count).toBe(1);
    expect(parsed.memories[0].title).toBe('标题,含逗号');

    const csv = mgr.exportMemories('u1', 'csv');
    const lines = csv.split('\n');
    expect(lines[0]).toBe('ID,Title,Category,Tags,Emotion,Timestamp,Is Permanent');
    expect(lines[1]).toContain('"标题,含逗号"');
    expect(lines[1]).toContain('joy');
    expect(mgr.exportMemories('nobody')).toContain('"count": 0');
  });

  it('importMemories：合法/缺字段/坏 JSON 三条路径', () => {
    const good = mgr.createMemory('u1', { title: 'G', category: 'moment', content: textContent('a') });
    const exported = JSON.parse(mgr.exportMemories());

    // 缺字段
    const result = mgr.importMemories(JSON.stringify({
      memories: [
        { ...exported.memories[0], id: 'imported-1' },
        { ownerId: 'x', title: 'no-id' },
      ],
    }));
    expect(result.success).toBe(1);
    expect(result.failed).toBe(1);
    expect(result.errors).toHaveLength(1);
    expect(mgr.getMemory('imported-1')).toBeDefined();

    expect(mgr.importMemories(JSON.stringify({ nope: true })).errors).toEqual(['Invalid format']);
    expect(mgr.importMemories('not-json{').errors[0]).toContain('Parse error');
    void good;
  });

  it('自动保存：30s interval 触发 localStorage 写入', async () => {
    mgr.createMemory('u1', { title: 'A', category: 'moment', content: textContent('x') });
    localStorage.removeItem('yyc3_ai_family_memories');
    vi.advanceTimersByTime(30000);
    expect(localStorage.getItem('yyc3_ai_family_memories')).toBeTruthy();
    expect(JSON.parse(localStorage.getItem('yyc3_ai_family_memories')!)).toHaveLength(1);
  });

  it('持久化恢复：新实例从 localStorage 读取', () => {
    mgr.createMemory('u1', { title: 'A', category: 'moment', content: textContent('x') });
    const mgr2 = mkManager();
    expect(mgr2.getAllMemories()).toHaveLength(1);
  });

  it('事件系统：退订与监听器异常容错', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const boom = vi.fn(() => { throw new Error('x'); });
    const unsub = mgr.on('memory:created', boom);
    mgr.createMemory('u1', { title: 'A', category: 'moment', content: textContent('x') });
    expect(errSpy).toHaveBeenCalled();
    unsub();
    errSpy.mockRestore();
  });

  it('destroy：保存后清空内存', () => {
    mgr.createMemory('u1', { title: 'A', category: 'moment', content: textContent('x') });
    mgr.destroy();
    expect(mgr.getAllMemories()).toHaveLength(0);
    expect(localStorage.getItem('yyc3_ai_family_memories')).toBeTruthy(); // 先保存再清
    mgr.destroy(); // 幂等
  });

  it('单例：getMemoryInstance 复用，destroy 后重建', () => {
    destroyMemoryInstance();
    const a = getMemoryInstance();
    const b = getMemoryInstance();
    expect(a).toBe(b);
    destroyMemoryInstance();
    const c = getMemoryInstance();
    expect(c).not.toBe(a);
    c.destroy();
    destroyMemoryInstance();
    void ({} as MemoryArchive);
  });
});
