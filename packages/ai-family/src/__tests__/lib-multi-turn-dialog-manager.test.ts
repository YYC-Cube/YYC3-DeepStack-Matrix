/**
 * @file: lib-multi-turn-dialog-manager.test.ts
 * @description: MultiTurnDialogManager 单元测试 — 意图解析/实体抽取/多轮状态机/轮次上限（单例 reset 隔离）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[test],[lib],[dialog]
 */
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import multiTurnDialogManager, { default as defaultManager } from '../lib/MultiTurnDialogManager';
import type { EmotionType } from '../lib/EmotionMusicBridge';

const U = () => defaultManager; // 语义占位，保持可读

describe('MultiTurnDialogManager', () => {
  beforeEach(() => {
    multiTurnDialogManager.reset();
    vi.restoreAllMocks();
  });
  afterEach(() => {
    multiTurnDialogManager.reset();
    vi.restoreAllMocks();
  });

  it('start：激活对话、状态 greeting、清空历史', () => {
    multiTurnDialogManager.start();
    expect(multiTurnDialogManager.isDialogActive()).toBe(true);
    expect(multiTurnDialogManager.getState()).toBe('greeting');
    expect(multiTurnDialogManager.getTurnCount()).toBe(0);
    expect(multiTurnDialogManager.getHistory()).toEqual([]);
    expect(multiTurnDialogManager.getCurrentMember().id).toBe('navigator'); // 默认成员

    multiTurnDialogManager.start('thinker');
    expect(multiTurnDialogManager.getCurrentMember().id).toBe('thinker');
    multiTurnDialogManager.start('ghost-member'); // 未知成员回退第一个
    expect(multiTurnDialogManager.getCurrentMember().id).toBe('navigator');
  });

  it('processInput 未激活时自动 start', () => {
    const turn = multiTurnDialogManager.processInput('你好');
    expect(turn.turnNumber).toBe(1);
    expect(multiTurnDialogManager.isDialogActive()).toBe(true);
  });

  it('意图：问候/推荐/喜欢/不喜欢/结束', () => {
    multiTurnDialogManager.start();

    const greet = multiTurnDialogManager.processInput('你好呀');
    expect(greet.intent).toBe('greet');
    expect(greet.action!.type).toBe('none');
    expect(multiTurnDialogManager.getState()).toBe('collecting_preferences');

    const rec = multiTurnDialogManager.processInput('推荐几首流行歌');
    expect(rec.intent).toBe('request_recommendation');
    expect(rec.entities.genre).toBe('pop');
    expect(rec.action!.type).toBe('recommend');
    expect(rec.action!.payload!.recommendation).toBeDefined();
    expect(rec.systemResponse).toContain('为你推荐');
    expect(multiTurnDialogManager.getState()).toBe('making_recommendation');

    const like = multiTurnDialogManager.processInput('这首真好听');
    expect(like.intent).toBe('like_song');
    expect(like.action!.type).toBe('play');

    // 修复回归断言：意图按匹配分支数计分而非注册顺序——“不好听，换一首”
    // 命中 dislike_song 两个分支（不好听+换一首）胜过 like_song 的一个（好听），
    // 不再被误判为 like_song。
    const dislike = multiTurnDialogManager.processInput('不好听，换一首');
    expect(dislike.intent).toBe('dislike_song');
    expect(dislike.action!.type).toBe('next');

    // 否定句仍正确命中 dislike_song
    const dislike2 = multiTurnDialogManager.processInput('难听，跳过这首');
    expect(dislike2.intent).toBe('dislike_song');
    expect(dislike2.action!.type).toBe('next');
    expect(multiTurnDialogManager.getState()).toBe('refining_recommendation');

    const end = multiTurnDialogManager.processInput('再见');
    expect(end.intent).toBe('end_conversation');
    expect(multiTurnDialogManager.isDialogActive()).toBe(false);
    expect(multiTurnDialogManager.getState()).toBe('concluding');
  });

  it('实体抽取：风格与心情', () => {
    multiTurnDialogManager.start();
    const t = multiTurnDialogManager.processInput('想听爵士放松一下');
    expect(t.entities.genre).toBe('jazz');
    expect(t.entities.mood).toBe('relaxed');

    const t2 = multiTurnDialogManager.processInput('来点摇滚');
    expect(t2.entities.genre).toBe('rock');
    void U;
  });

  it('unknown 意图返回引导话术', () => {
    multiTurnDialogManager.start();
    const t = multiTurnDialogManager.processInput('xyzabc123');
    expect(t.intent).toBe('unknown');
    expect(['没太听懂', '换个方式帮你'].some((k) => t.systemResponse.includes(k))).toBe(true);
  });

  it('help 意图返回功能列表', () => {
    multiTurnDialogManager.start();
    // 修复回归断言：“怎么使用”命中 help 两个分支（怎么+使用）胜过
    // ask_about_recommendation 的一个（怎么），不再误路由。
    const routed = multiTurnDialogManager.processInput('怎么使用');
    expect(routed.intent).toBe('help');
    expect(routed.systemResponse).toContain('推荐音乐');

    const t = multiTurnDialogManager.processInput('帮助');
    expect(t.intent).toBe('help');
    expect(t.systemResponse).toContain('推荐音乐');
  });

  it('explain：无推荐时引导；有推荐时返回理由', () => {
    multiTurnDialogManager.start();
    // 注意：“为什么推荐”含“推荐”会先命中 request_recommendation，须避开
    const before = multiTurnDialogManager.processInput('为什么是这首');
    expect(before.systemResponse).toContain('还没有推荐');

    multiTurnDialogManager.processInput('来首电子乐');
    const after = multiTurnDialogManager.processInput('为什么是这首');
    expect(after.intent).toBe('ask_about_recommendation');
    expect(after.systemResponse).toBeTruthy();
  });

  it('similar：无推荐时先推荐；有推荐时按上次风格再推', () => {
    multiTurnDialogManager.start();
    const before = multiTurnDialogManager.processInput('有没有类似的');
    expect(before.systemResponse).toContain('先为你推荐');

    multiTurnDialogManager.processInput('推荐摇滚');
    const after = multiTurnDialogManager.processInput('再来一首类似的');
    expect(after.intent).toBe('request_similar');
    expect(after.systemResponse).toContain('为你推荐');
  });

  it('feedback：正负反馈打分', () => {
    multiTurnDialogManager.start();
    multiTurnDialogManager.processInput('推荐首歌');
    const pos = multiTurnDialogManager.processInput('非常满意');
    expect(pos.intent).toBe('provide_feedback');
    expect(multiTurnDialogManager.getContext().feedbackScore).toBe(1);

    const neg = multiTurnDialogManager.processInput('一般般吧');
    expect(multiTurnDialogManager.getContext().feedbackScore).toBe(0);
    void neg;
  });

  it('change_mood：记录情绪并重新推荐', () => {
    multiTurnDialogManager.start();
    // “心情不好想听放松的音乐”含“想听”会先命中 request_recommendation，避开之
    const t = multiTurnDialogManager.processInput('心情难过，换个心情吧');
    expect(t.intent).toBe('change_mood');
    expect(t.entities.mood).toBe('sad');
    expect(multiTurnDialogManager.getContext().currentEmotion).toBe('sad' as EmotionType);
  });

  it('setEmotion 写入上下文', () => {
    multiTurnDialogManager.start();
    multiTurnDialogManager.setEmotion('calm');
    expect(multiTurnDialogManager.getContext().currentEmotion).toBe('calm');
  });

  it('轮次上限：达到 maxTurns 后自动结束；达限后的输入被拒绝且不静默重开', () => {
    const mgr = new (Object.getPrototypeOf(multiTurnDialogManager).constructor)({ maxTurns: 2 });
    mgr.start();
    mgr.processInput('你好');
    mgr.processInput('推荐首歌'); // 第 2 轮后 currentTurn >= maxTurns → end()
    expect(mgr.isDialogActive()).toBe(false);

    // 修复回归断言：达 maxTurns 的 end() 不再被下次 processInput 的自动 start()
    // 静默重置——“对话已达最大轮次”保护分支现在可达，轮次计数不被重置。
    // （语义选择：达限为硬上限，须显式 start()/reset() 重开；未达限的用户主动
    // 结束（再见）仍自动重开，见 processInput 未激活时自动 start 用例。）
    const t3 = mgr.processInput('还想听');
    expect(t3.intent).toBe('unknown');
    expect(t3.systemResponse).toContain('已达最大轮次');
    expect(mgr.isDialogActive()).toBe(false);
    expect(mgr.getTurnCount()).toBe(2); // 不重置
    const t4 = mgr.processInput('再来一首');
    expect(t4.systemResponse).toContain('已达最大轮次'); // 持续拒绝直至显式重开
    expect(mgr.getTurnCount()).toBe(2);

    // 显式 start() 可重开新会话
    mgr.start();
    expect(mgr.isDialogActive()).toBe(true);
    expect(mgr.getTurnCount()).toBe(0);
  });

  it('reset：清空状态回到 idle', () => {
    multiTurnDialogManager.start();
    multiTurnDialogManager.processInput('你好');
    multiTurnDialogManager.reset();
    expect(multiTurnDialogManager.isDialogActive()).toBe(false);
    expect(multiTurnDialogManager.getState()).toBe('idle');
    expect(multiTurnDialogManager.getTurnCount()).toBe(0);
    expect(multiTurnDialogManager.getHistory()).toEqual([]);
    expect(multiTurnDialogManager.getContext().preferredGenres).toEqual([]);
  });

  it('getHistory 返回副本且包含完整轮次数据', () => {
    multiTurnDialogManager.start();
    multiTurnDialogManager.processInput('推荐流行歌');
    const history = multiTurnDialogManager.getHistory();
    expect(history).toHaveLength(1);
    expect(history[0]!.id).toMatch(/^turn-/);
    expect(history[0]!.timestamp).toBeGreaterThan(0);
    expect(history[0]!.context.preferredGenres).toContain('pop');
    // getHistory 返回新数组但元素引用共享（浅拷贝）
    const h2 = multiTurnDialogManager.getHistory();
    expect(history).not.toBe(h2);
    expect(history[0]).toBe(h2[0]);
  });

  it('默认导出与具名导出同一实例', () => {
    expect(defaultManager).toBe(multiTurnDialogManager);
  });
});
