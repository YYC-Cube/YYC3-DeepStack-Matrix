/**
 * @file: ai-family-hotel-manager.test.ts
 * @description: AIFamilyHotelManager 测试 — 团队/会话/消息链/模型路由/协作任务/事件/性能统计
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-04
 * @status: active
 * @tags: [business],[hotel-manager],[multi-model],[unit]
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AIFamilyHotelManager,
  HOTEL_TEAM_MEMBERS,
} from '../hotel-engines/ai-family-hotel-manager';

const FRONT_DESK = 'staff-front-desk-001';
const CONCIERGE = 'staff-concierge-001';

function makeManager() {
  const m = new AIFamilyHotelManager();
  // 默认全部置 busy：阻断自动回复链，保证 sendMessage 单轮可断言
  for (const s of m.getAllStaffMembers()) {
    m.updateStaffStatus(s.id, 'busy');
  }
  return m;
}

describe('团队初始化与查询', () => {
  it('装载全部预设成员且可用', () => {
    const m = new AIFamilyHotelManager();
    const all = m.getAllStaffMembers();
    expect(all.length).toBe(HOTEL_TEAM_MEMBERS.length);
    expect(m.getAvailableStaff().length).toBe(all.length);
  });

  it('按 id / 角色 / 能力查询', () => {
    const m = new AIFamilyHotelManager();
    expect(m.getStaffMember(FRONT_DESK)?.name).toBe('小悦');
    expect(m.getStaffByRole('concierge').every((s) => s.role === 'concierge')).toBe(true);
    // 能力面来自模型 capabilities（chatglm3-6b 含 chat）
    const byCap = m.getStaffByCapability('chat');
    expect(byCap.length).toBeGreaterThan(0);
    expect(byCap.some((s) => s.id === FRONT_DESK)).toBe(true);
  });

  it('updateStaffStatus 更新状态并广播事件', () => {
    const m = new AIFamilyHotelManager();
    const onStatus = vi.fn();
    m.on('staff:status-changed', onStatus);
    m.updateStaffStatus(FRONT_DESK, 'busy', '接待中');
    expect(m.getStaffMember(FRONT_DESK)?.status).toBe('busy');
    expect(m.getStaffMember(FRONT_DESK)?.currentTask).toBe('接待中');
    expect(onStatus).toHaveBeenCalledTimes(1);
    expect(m.getAvailableStaff().some((s) => s.id === FRONT_DESK)).toBe(false);
  });

  it('updateStaffStatus 未知 id 静默忽略', () => {
    const m = new AIFamilyHotelManager();
    expect(() => m.updateStaffStatus('nope', 'busy')).not.toThrow();
  });

  it('getTeamOverview 汇总团队面', () => {
    const m = new AIFamilyHotelManager();
    m.updateStaffStatus(FRONT_DESK, 'busy');
    const o = m.getTeamOverview();
    expect(o.totalStaff).toBe(HOTEL_TEAM_MEMBERS.length);
    expect(o.busyStaff).toBe(1);
    expect(Array.isArray(o.modelsInUse)).toBe(true);
    expect(o.modelsInUse.length).toBeGreaterThan(0);
  });
});

describe('全局模型同步', () => {
  it('按分配表更新主模型（云端命中模型清单）', () => {
    const m = new AIFamilyHotelManager();
    const onSync = vi.fn();
    m.on('staff:models-synced', onSync);
    m.syncFromGlobalProviders(
      [{ id: 'zhipu', label: '智谱', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', models: ['glm-4.5'], isLocal: false }],
      { zhipu: 'sk-x' },
      [{ memberId: FRONT_DESK, providerId: 'zhipu', modelId: 'glm-4.5' }],
    );
    const member = m.getStaffMember(FRONT_DESK)!;
    expect(member.primaryModel.modelId).toBe('glm-4.5');
    expect(member.primaryModel.deploymentType).toBe('cloud');
    expect(member.primaryModel.apiKeyEnvVar).toBe('(configured)');
    expect(onSync).toHaveBeenCalledTimes(1);
  });

  it('本地 provider 即使模型不在清单也接受', () => {
    const m = new AIFamilyHotelManager();
    m.syncFromGlobalProviders(
      [{ id: 'ollama', label: 'Ollama', baseUrl: 'http://127.0.0.1:11434', models: [], isLocal: true }],
      {},
      [{ memberId: CONCIERGE, providerId: 'ollama', modelId: 'qwen2:7b' }],
    );
    const member = m.getStaffMember(CONCIERGE)!;
    expect(member.primaryModel.modelId).toBe('qwen2:7b');
    expect(member.primaryModel.deploymentType).toBe('local');
    expect(member.primaryModel.apiKeyEnvVar).toBeUndefined();
  });

  it('未分配的成员与未知 provider 保持不变', () => {
    const m = new AIFamilyHotelManager();
    const before = m.getStaffMember(CONCIERGE)!.primaryModel.modelId;
    m.syncFromGlobalProviders(
      [{ id: 'zhipu', label: 'z', baseUrl: 'u', models: ['m'], isLocal: false }],
      {},
      [
        { memberId: FRONT_DESK, providerId: 'nope', modelId: 'm' },
        { memberId: 'unknown', providerId: 'zhipu', modelId: 'm' },
      ],
    );
    expect(m.getStaffMember(CONCIERGE)!.primaryModel.modelId).toBe(before);
    expect(m.getStaffMember(FRONT_DESK)!.primaryModel.modelId).not.toBe('m');
  });
});

describe('会话与消息', () => {
  let manager: AIFamilyHotelManager;

  beforeEach(() => {
    manager = makeManager();
  });

  it('createConversation 过滤未知参与者并初始化上下文', async () => {
    const conv = await manager.createConversation([FRONT_DESK, 'ghost'], {
      currentSituation: '客人到店',
      guestInfo: { name: '张三' },
    } as never);
    expect(conv.participants).toHaveLength(1);
    expect(conv.participants[0].memberId).toBe(FRONT_DESK);
    expect(conv.sharedContext.currentSituation).toBe('客人到店');
    expect(manager.getConversation(conv.conversationId)).toBe(conv);
  });

  it('sendMessage 未找到会话 → 抛错', async () => {
    await expect(
      manager.sendMessage('nope', FRONT_DESK, [CONCIERGE], { text: 'hi' } as never),
    ).rejects.toThrow(/Conversation not found/);
  });

  it('sendMessage 未找到发送者 → 抛错', async () => {
    const conv = await manager.createConversation([FRONT_DESK]);
    await expect(
      manager.sendMessage(conv.conversationId, 'ghost', [CONCIERGE], { text: 'hi' } as never),
    ).rejects.toThrow(/Sender not found/);
  });

  it('sendMessage 记录消息/回执/发送者统计', async () => {
    const conv = await manager.createConversation([FRONT_DESK, CONCIERGE]);
    const onSent = vi.fn();
    manager.on('message:sent', onSent);
    const before = manager.getStaffMember(FRONT_DESK)!.performanceMetrics.totalInteractions;

    const msg = await manager.sendMessage(
      conv.conversationId,
      FRONT_DESK,
      [CONCIERGE],
      { text: '客人需要早退房' } as never,
      { messageType: 'text', priority: 'high', context: { currentSituation: '退房' } as never },
    );

    expect(msg.messageType).toBe('text');
    expect(msg.priority).toBe('high');
    expect(msg.senderName).toBe('小悦');
    expect(msg.receiverNames).toEqual(['阿明']);
    expect(msg.readReceipts.get(CONCIERGE)).toBeTypeOf('number');
    expect(msg.status).toBe('delivered');
    expect(manager.getStaffMember(FRONT_DESK)!.performanceMetrics.totalInteractions).toBe(before + 1);
    expect(onSent).toHaveBeenCalledTimes(1);
    expect(conv.messages).toContain(msg);
  });

  it('sendMessage 默认 context 语言/通道填充', async () => {
    const conv = await manager.createConversation([FRONT_DESK, CONCIERGE]);
    const msg = await manager.sendMessage(conv.conversationId, FRONT_DESK, [CONCIERGE], { text: 'x' } as never, {
      context: { currentSituation: 's' } as never,
    });
    expect(msg.context?.language).toBe('zh-CN');
    expect(msg.context?.channel).toBe('internal-chat');
    expect(msg.context?.previousContext).toEqual([]);
  });

  it('自动回复：receiver 可用且 autoRespond → 生成回复链并封顶 MAX_REPLY_DEPTH', async () => {
    const m = new AIFamilyHotelManager(); // 全 available → 自动回复链
    const conv = await m.createConversation([FRONT_DESK, CONCIERGE]);
    await m.sendMessage(conv.conversationId, FRONT_DESK, [CONCIERGE], { text: '请帮我查一下 3 天连住优惠' } as never);
    // 等待回复链异步收敛
    await new Promise((r) => setTimeout(r, 50));
    // 首条 + 至少一条回复
    expect(conv.messages.length).toBeGreaterThan(1);
    // 链深不超过 MAX_REPLY_DEPTH（初始消息 + 3 层回复）
    expect(conv.messages.length).toBeLessThanOrEqual(1 + AIFamilyHotelManager.MAX_REPLY_DEPTH);
    for (const msg of conv.messages) {
      expect(['sent', 'delivered', 'processing', 'responded']).toContain(msg.status);
    }
  });

  it('协作任务创建并挂到会话', async () => {
    const conv = await manager.createConversation([FRONT_DESK]);
    const task = manager.createCollaborativeTask(conv.conversationId, {
      title: '准备生日惊喜',
      description: '房间布置 + 蛋糕',
      assignedTo: [FRONT_DESK],
      createdBy: FRONT_DESK,
    } as never);
    expect(task.taskId).toMatch(/^task-/);
    expect(task.status).toBe('pending');
    expect(conv.activeTasks).toContain(task);
  });

  it('未知会话建任务不进会话但仍返回任务', () => {
    const task = manager.createCollaborativeTask('ghost', {
      title: 't',
      description: 'd',
      assignedTo: [],
      createdBy: FRONT_DESK,
    } as never);
    expect(task.taskId).toMatch(/^task-/);
  });
});

describe('模型性能与路由', () => {
  it('初始性能统计覆盖主/备模型，全零起步', () => {
    const m = new AIFamilyHotelManager();
    const all = m.getAllModelPerformance();
    expect(all.size).toBeGreaterThan(0);
    for (const stats of all.values()) {
      expect(stats.totalRequests).toBe(0);
    }
    const primaryId = m.getStaffMember(FRONT_DESK)!.primaryModel.modelId;
    expect(m.getModelPerformance(primaryId)?.totalRequests).toBe(0);
    expect(m.getModelPerformance('nope')).toBeUndefined();
  });

  it('自动回复成功后模型请求计数 +1', async () => {
    const m = new AIFamilyHotelManager();
    const conv = await m.createConversation([FRONT_DESK, CONCIERGE]);
    await m.sendMessage(conv.conversationId, FRONT_DESK, [CONCIERGE], { text: '你好' } as never);
    await new Promise((r) => setTimeout(r, 50));
    const totalReq = [...m.getAllModelPerformance().values()].reduce(
      (acc, s) => acc + s.totalRequests,
      0,
    );
    expect(totalReq).toBeGreaterThan(0);
  });
});

describe('事件系统与销毁', () => {
  it('on 返回退订；off 生效', () => {
    const m = new AIFamilyHotelManager();
    const cb = vi.fn();
    const off = m.on('custom', cb);
    off();
    m.updateStaffStatus(FRONT_DESK, 'busy');
    expect(cb).not.toHaveBeenCalled();
  });

  it('监听器抛错不影响其他监听器', () => {
    const m = new AIFamilyHotelManager();
    const bad = vi.fn(() => {
      throw new Error('boom');
    });
    const good = vi.fn();
    m.on('staff:status-changed', bad);
    m.on('staff:status-changed', good);
    expect(() => m.updateStaffStatus(FRONT_DESK, 'busy')).not.toThrow();
    expect(good).toHaveBeenCalledTimes(1);
  });

  it('destroy 清空团队/会话/监听', async () => {
    const m = new AIFamilyHotelManager();
    const conv = await m.createConversation([FRONT_DESK]);
    const cb = vi.fn();
    m.on('staff:status-changed', cb);
    m.destroy();
    expect(m.getAllStaffMembers()).toHaveLength(0);
    expect(m.getConversation(conv.conversationId)).toBeUndefined();
    expect(cb).not.toHaveBeenCalled();
  });
});
