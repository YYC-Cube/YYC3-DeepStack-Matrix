/**
 * @file: lib-hotel-bridge.test.ts
 * @description: hotel-bridge + family-data-accessor + family-db-bridge 单元测试
 *   角色/状态双向映射、员工卡片转换、服务层数据注入、DB Proxy fetch 打桩
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[test],[lib],[hotel],[db-bridge]
 */
import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  FAMILY_TO_HOTEL_ROLE,
  HOTEL_ROLE_LABELS,
  HOTEL_ROLE_SKILLS,
  toHotelStatus,
  fromHotelStatus,
  toHotelStaffCard,
  toHotelStaffCards,
} from '../lib/hotel-bridge';
import { FamilyDataAccessor } from '../lib/family-data-accessor';
import type { UnifiedFamilyMember } from '../types';
import {
  fetchNodeStatus,
  fetchPerformanceMetrics,
  fetchAlerts,
  fetchDashboardStats,
  type DbNodeStatus,
} from '../lib/family-db-bridge';

function unifiedMember(overrides: Partial<UnifiedFamilyMember> = {}): UnifiedFamilyMember {
  return {
    id: 'navigator',
    name: '言启·千行',
    shortName: '千行',
    enTitle: 'Navigator',
    quote: 'q',
    role: 'r',
    phone: 'p',
    color: '#FFD700',
    icon: 'i',
    personality: { description: '热情开朗' },
    responsibilities: ['x'],
    coreAbility: 'c',
    expertise: ['e'],
    hobbies: ['h'],
    greeting: 'g',
    careMessage: 'cm',
    status: 'online',
    stats: { contribution: 96, growth: 1, streak: 1, mood: 'ok' },
    modelAssignment: { modelId: 'glm-4-flash' } as UnifiedFamilyMember['modelAssignment'],
    ...overrides,
  } as UnifiedFamilyMember;
}

describe('hotel-bridge', () => {
  afterEach(() => {
    FamilyDataAccessor.reset();
  });

  it('映射表覆盖 8 位家人', () => {
    expect(Object.keys(FAMILY_TO_HOTEL_ROLE)).toHaveLength(8);
    expect(FAMILY_TO_HOTEL_ROLE.navigator).toBe('front-desk');
    expect(FAMILY_TO_HOTEL_ROLE['meta-oracle']).toBe('manager');
    expect(HOTEL_ROLE_LABELS.frontdesk === undefined).toBe(true);
    expect(HOTEL_ROLE_LABELS['front-desk']).toBe('前台接待');
    expect(HOTEL_ROLE_SKILLS['front-desk']).toContain('check-in-out');
    expect(HOTEL_ROLE_SKILLS.manager).toContain('crisis-management');
  });

  it('toHotelStatus：presence → 酒店状态', () => {
    expect(toHotelStatus('online')).toBe('available');
    expect(toHotelStatus('idle')).toBe('on-break');
    expect(toHotelStatus('busy')).toBe('busy');
    expect(toHotelStatus('speaking')).toBe('busy');
    expect(toHotelStatus('offline')).toBe('off-duty');
    expect(toHotelStatus('unknown' as never)).toBe('off-duty');
  });

  it('fromHotelStatus：酒店状态 → presence（含 training/meeting 扩展）', () => {
    expect(fromHotelStatus('available')).toBe('online');
    expect(fromHotelStatus('busy')).toBe('busy');
    expect(fromHotelStatus('on-break')).toBe('idle');
    expect(fromHotelStatus('off-duty')).toBe('offline');
    expect(fromHotelStatus('training')).toBe('idle');
    expect(fromHotelStatus('meeting')).toBe('busy');
    expect(fromHotelStatus('ghost')).toBe('offline');
  });

  it('toHotelStaffCard：角色/技能/满意度换算', () => {
    const card = toHotelStaffCard(unifiedMember({ stats: { contribution: 96, growth: 1, streak: 1, mood: 'ok' } } as Partial<UnifiedFamilyMember> as UnifiedFamilyMember));
    expect(card).toMatchObject({
      memberId: 'navigator',
      hotelRole: 'front-desk',
      hotelRoleLabel: '前台接待',
      status: 'online',
      personality: '热情开朗',
      primaryModel: 'glm-4-flash',
    });
    expect(card.skills).toEqual(HOTEL_ROLE_SKILLS['front-desk']);
    expect(card.satisfactionScore).toBe(Math.min(100, Math.round(96 / 12)));
    expect(card.interactionCount).toBe(96);
  });

  it('toHotelStaffCard：未知成员回退 front-desk，超高分封顶 100', () => {
    const card = toHotelStaffCard(unifiedMember({ id: 'ghost', stats: { contribution: 9999, growth: 1, streak: 1, mood: 'ok' } } as Partial<UnifiedFamilyMember> as UnifiedFamilyMember));
    expect(card.hotelRole).toBe('front-desk');
    expect(card.hotelRoleLabel).toBe('前台接待');
    expect(card.satisfactionScore).toBe(100);
    expect(card.skills).toEqual(HOTEL_ROLE_SKILLS['front-desk']);
  });

  it('toHotelStaffCards：批量转换', () => {
    const cards = toHotelStaffCards([unifiedMember(), unifiedMember({ id: 'thinker' })]);
    expect(cards).toHaveLength(2);
    expect(cards[1]!.hotelRole).toBe('finance');
    expect(cards[1]!.hotelRoleLabel).toBe('财务管理');
  });
});

describe('FamilyDataAccessor', () => {
  afterEach(() => {
    FamilyDataAccessor.reset();
  });

  it('未初始化时回退 shared.ts 的 8 位成员', () => {
    expect(FamilyDataAccessor.isInitialized()).toBe(false);
    expect(FamilyDataAccessor.getMembers()).toHaveLength(8);
    expect(FamilyDataAccessor.getMember('navigator')!.name).toContain('千行');
    expect(FamilyDataAccessor.getMemberByIndex(0)!.id).toBe('navigator');
    expect(FamilyDataAccessor.getMemberCount()).toBe(8);
  });

  it('initialize：接受 UnifiedFamilyMember[] 并做 status/contribution 映射', () => {
    FamilyDataAccessor.initialize([
      unifiedMember({ status: 'busy' }),
      unifiedMember({ id: 'thinker', status: 'offline' }),
    ]);
    expect(FamilyDataAccessor.isInitialized()).toBe(true);
    const members = FamilyDataAccessor.getMembers();
    expect(members).toHaveLength(2);
    expect(members[0]!.status).toBe('online'); // busy → online
    expect(members[1]!.status).toBe('idle'); // offline → idle
    expect(members[0]!.contribution).toBe(96);
    expect(members[0]!.personality).toBe('热情开朗');
    expect(FamilyDataAccessor.getMember('thinker')!.shortName).toBeTruthy();
  });

  it('initialize：接受 FamilyMember[] 原样透传', () => {
    FamilyDataAccessor.initialize([{ id: 'custom', shortName: 'c' } as never]);
    expect(FamilyDataAccessor.getMemberCount()).toBe(1);
    expect(FamilyDataAccessor.getMemberByIndex(0)!.id).toBe('custom');
  });

  it('reset：恢复回退状态', () => {
    FamilyDataAccessor.initialize([unifiedMember()]);
    FamilyDataAccessor.reset();
    expect(FamilyDataAccessor.isInitialized()).toBe(false);
    expect(FamilyDataAccessor.getMembers()).toHaveLength(8);
  });
});

describe('family-db-bridge（fetch 打桩）', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fetchNodeStatus：正常解析与失败回退空数组', async () => {
    const nodes: DbNodeStatus[] = [{
      id: 1, node_name: 'yyc3-33', node_type: 'gpu', status: 'online',
      ip_address: '192.168.1.33', port: 22, gpu_utilization: 30,
      memory_utilization: 50, temperature: 60, queue_depth: 0, model: 'glm-4', last_heartbeat: null,
    }];
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(nodes), { status: 200 })));
    expect(await fetchNodeStatus()).toHaveLength(1);

    vi.stubGlobal('fetch', vi.fn(async () => new Response('err', { status: 500 })));
    expect(await fetchNodeStatus()).toEqual([]);
  });

  it('fetchPerformanceMetrics / fetchAlerts 失败回退空数组', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('err', { status: 500 })));
    expect(await fetchPerformanceMetrics()).toEqual([]);
    expect(await fetchAlerts()).toEqual([]);
  });

  it('fetchDashboardStats：正常解析与失败回退 null', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      totalNodes: 8, activeNodes: 5, warningNodes: 1, inactiveNodes: 2,
      unresolvedAlerts: 3, avg_latency: 120, avg_qps: 42, last_recorded: '2026-01-01',
    }), { status: 200 })));
    const stats = await fetchDashboardStats();
    expect(stats!.activeNodes).toBe(5);

    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('network down'); }));
    expect(await fetchDashboardStats()).toBeNull();
  });
});
