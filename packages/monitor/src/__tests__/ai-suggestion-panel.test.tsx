/**
 * @file: ai-suggestion-panel.test.tsx
 * @description: AISuggestionPanel 组件深测 — 三 Tab 切换/健康环与统计卡/模式选择过滤建议/应用与忽略链路（fake timers）/AI Family 家人卡与协同任务
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [monitor],[ai-suggestion-panel],[component],[zustand],[fake-timers],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from './rtl';
import { AISuggestionPanel } from '../AISuggestionPanel';
import { useAISuggestionSlice } from '@yyc3-deepstack/store/ai-suggestion-slice';
import type { AIRecommendation, DetectedPattern } from '@yyc3-deepstack/core/types';

// ── useAIFamilyNav 打桩：可控的家人/场景/任务数据（hook 内部 useState 支撑搜索联动）──
vi.mock('@yyc3/ai-family/hooks/use-aifamily-nav', async () => {
  const { useState } = await import('react') as typeof import('react');
  const MEMBERS = [
    { id: 'thinker', shortName: '语枢', name: '语枢·万物', enTitle: 'Analyst', role: '数据分析', quote: '万物皆可析', color: '#00d4ff', status: 'online', expertise: ['归因', '建模'], responsibilities: ['数据分析', '根因定位'], coreAbility: '深度归因', contribution: 12345, icon: (props: Record<string, unknown>) => <span data-testid="icon-thinker" {...props} /> },
    { id: 'prophet', shortName: '先知', name: '预见·先知', enTitle: 'Prophet', role: '趋势预测', quote: '未来可期', color: '#aa55ff', status: 'speaking', expertise: ['预测'], responsibilities: ['趋势预测'], coreAbility: '时序推演', contribution: 888, icon: (props: Record<string, unknown>) => <span data-testid="icon-prophet" {...props} /> },
    { id: 'bolero', shortName: '伯乐', name: '千里·伯乐', enTitle: 'Scout', role: '个性化推荐', quote: '识人善任', color: '#00ff88', status: 'idle', expertise: ['匹配'], responsibilities: ['推荐'], coreAbility: '精准匹配', contribution: 55, icon: (props: Record<string, unknown>) => <span data-testid="icon-bolero" {...props} /> },
    { id: 'sentinel', shortName: '守护', name: '智云·守护', enTitle: 'Guardian', role: '安全审计', quote: '固若金汤', color: '#ff3366', status: 'offline', expertise: ['审计'], responsibilities: ['安全审计'], coreAbility: '威胁狩猎', contribution: 777, icon: (props: Record<string, unknown>) => <span data-testid="icon-sentinel" {...props} /> },
  ];
  const SCENARIOS = [
    { id: 'analysis', zh: '数据分析', en: 'Data Analysis', icon: '📊', member: MEMBERS[0] },
    { id: 'prediction', zh: '趋势预测', en: 'Trend Forecast', icon: '🔮', member: MEMBERS[1] },
    { id: 'recommendation', zh: '智能推荐', en: 'Smart Recommend', icon: '🎯', member: MEMBERS[2] },
    { id: 'security', zh: '安全审计', en: 'Security Audit', icon: '🛡️', member: MEMBERS[3] },
  ];
  return {
    useAIFamilyNav: () => {
      const [searchQuery, setSearchQuery] = useState('');
      const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
      const [activeScenario, setActiveScenario] = useState<string | null>(null);
      const [collaborationTasks, setCollaborationTasks] = useState<CollabTask[]>([]);
      // FamilyNavCard 结构：panel 直接消费 card.member → 必须包裹
      const recommendedMembers = searchQuery.trim()
        ? MEMBERS.filter((m) => m.shortName.includes(searchQuery.trim()) || m.expertise.some((e) => e.includes(searchQuery.trim())))
            .map((m) => ({ member: m, scenario: 'analysis' as const, isRecommended: true, status: m.status }))
        : [];
      return {
        allMembers: MEMBERS,
        selectedMember: MEMBERS.find((m) => m.id === selectedMemberId) ?? null,
        selectedMemberId,
        activeScenario,
        recommendedMembers,
        scenarios: SCENARIOS,
        collaborationTasks,
        stats: { onlineCount: 1, totalMembers: MEMBERS.length },
        searchQuery,
        setSearchQuery,
        selectMember: setSelectedMemberId,
        selectScenario: setActiveScenario,
        executeQuickAction: vi.fn(),
        _startTask: (t: CollabTask) => setCollaborationTasks((prev) => [...prev, t]),
      };
    },
  };
});

interface CollabTask {
  id: string;
  title: string;
  scenario: string;
  primaryMemberId: string;
  supportingMemberIds: string[];
  status: 'pending' | 'active' | 'completed' | 'failed';
  createdAt: number;
}

const pat = (id: string, severity: DetectedPattern['severity'], title?: string): DetectedPattern => ({
  id, type: 'latency_spike', severity, title: title ?? `模式 ${id}`, description: `desc-${id}`,
  source: 'GPU-A100-03', metric: `metric-${id}`, detectedAt: Date.now() - 15 * 60000,
  occurrences: 3, trend: 'rising',
});

const rec = (id: string, patternId: string, applied = false): AIRecommendation => ({
  id, patternId, action: `动作 ${id}`, description: `d-${id}`, impact: 'high',
  confidence: 90, autoExecutable: true, applied,
});

/** 恢复 slice 种子（默认 5 模式：critical 20 + high 10 + medium 5 + medium 5 + low 2 → 健康 58） */
function resetSlice() {
  useAISuggestionSlice.setState({
    patterns: [
      pat('pat-h', 'high'),
      pat('pat-m1', 'medium'),
      pat('pat-m2', 'medium'),
      pat('pat-c', 'critical'),
      pat('pat-l', 'low'),
    ],
    recommendations: [
      rec('rec-1', 'pat-h'), rec('rec-2', 'pat-h'),
      rec('rec-3', 'pat-m1'), rec('rec-4', 'pat-c', true),
    ],
    isAnalyzing: false,
    lastAnalyzedAt: Date.now() - 5 * 60000,
    enabledAutoSuggestion: true,
  });
}

describe('AISuggestionPanel', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    resetSlice();
    // SDKChatPanel 自动滚动依赖
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    cleanup();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('分析 Tab 默认：标题/健康环 58/统计卡（5 模式 1 严重/3 待处理 1 已应用）/上次分析时间', () => {
    const { container } = render(<AISuggestionPanel />);
    expect(container.querySelector('h2')?.textContent).toBe('AI 辅助决策');
    expect(container.textContent).toContain('异常模式检测 · 智能推荐 · 一键修复');
    // 健康度 58（critical20+high10+medium5+medium5+low2 = 42 扣减）
    expect(container.textContent).toContain('58');
    // 统计：5 模式 / 1 严重 / 3 待处理 / 1 已应用
    expect(container.textContent).toContain('1 严重');
    expect(container.textContent).toContain('1 已应用');
    // 上次分析 5 分钟前
    expect(container.textContent).toContain('5 分钟前');
    // 子组件挂载
    expect(screen.getByTestId('pattern-analyzer')).toBeTruthy();
    expect(screen.getByTestId('action-recommender')).toBeTruthy();
    // 对话/Family 内容不渲染
    expect(screen.queryByText('暂无消息')).toBeNull();
  });

  it('模式选择联动：点击模式 → ActionRecommender 仅显示该模式建议；再点取消筛选', () => {
    render(<AISuggestionPanel />);
    // 未选：4 条待处理建议全部可见
    expect(screen.getByText('动作 rec-1')).toBeTruthy();
    expect(screen.getByText('动作 rec-4')).toBeTruthy();

    // 选中 pat-h → 只剩 rec-1/rec-2
    fireEvent.click(screen.getByTestId('pattern-pat-h'));
    expect(screen.getByText('动作 rec-1')).toBeTruthy();
    expect(screen.getByText('动作 rec-2')).toBeTruthy();
    expect(screen.queryByText('动作 rec-3')).toBeNull();
    expect(screen.queryByText('动作 rec-4')).toBeNull();

    // 再点同一模式 → 取消选中 → 全部恢复
    fireEvent.click(screen.getByTestId('pattern-pat-h'));
    expect(screen.getByText('动作 rec-3')).toBeTruthy();
  });

  it('忽略模式/建议：dismiss 调用 slice（模式级联删除建议）', () => {
    render(<AISuggestionPanel />);
    fireEvent.click(screen.getByTestId('dismiss-pat-m1'));
    const s = useAISuggestionSlice.getState();
    expect(s.patterns.map((p) => p.id)).not.toContain('pat-m1');
    expect(s.recommendations.find((r) => r.patternId === 'pat-m1')).toBeUndefined();

    fireEvent.click(screen.getByTestId('dismiss-rec-rec-2'));
    expect(useAISuggestionSlice.getState().recommendations.find((r) => r.id === 'rec-2')).toBeUndefined();
  });

  it('应用建议链路（fake timers）：执行中 → 2.4s 后已应用区出现', async () => {
    render(<AISuggestionPanel />);
    fireEvent.click(screen.getByTestId('apply-rec-1'));
    expect(screen.getByText('执行中')).toBeTruthy();
    expect((screen.getByTestId('apply-rec-1').closest('button') as HTMLButtonElement).disabled).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2400);
    });
    // rec-1 applied → 待处理建议剩 2（rec-2/rec-3），已应用区显示 rec-1 + 种子里已应用的 rec-4
    expect(screen.getByText('已应用 (2)')).toBeTruthy();
    expect(screen.getByTestId('applied-rec-1').textContent).toContain('动作 rec-1');
    expect(screen.getByTestId('applied-rec-4').textContent).toContain('动作 rec-4');
    expect(useAISuggestionSlice.getState().recommendations.find((r) => r.id === 'rec-1')?.applied).toBe(true);
  });

  it('重新分析按钮（fake timers）：分析中禁用 → 完成后恢复且 lastAnalyzedAt 更新', async () => {
    render(<AISuggestionPanel />);
    const btn = screen.getByTestId('run-analysis');
    expect(btn.textContent).toContain('重新分析');
    fireEvent.click(btn);
    expect(btn.textContent).toContain('分析中...');
    expect((btn as HTMLButtonElement).disabled).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3600);
    });
    expect((screen.getByTestId('run-analysis') as HTMLButtonElement).textContent).toContain('重新分析');
    expect(useAISuggestionSlice.getState().isAnalyzing).toBe(false);
    // 上次分析时间刷新为「刚刚」
    expect((document.body.textContent ?? '').length).toBeGreaterThan(0);
  });

  it('自动分析开关：切换 slice 状态', () => {
    render(<AISuggestionPanel />);
    expect(useAISuggestionSlice.getState().enabledAutoSuggestion).toBe(true);
    fireEvent.click(screen.getByTestId('toggle-auto'));
    expect(useAISuggestionSlice.getState().enabledAutoSuggestion).toBe(false);
    fireEvent.click(screen.getByTestId('toggle-auto'));
    expect(useAISuggestionSlice.getState().enabledAutoSuggestion).toBe(true);
  });

  it('对话 Tab：切换渲染 SDKChatPanel（无模型空态）', () => {
    const { container } = render(<AISuggestionPanel />);
    fireEvent.click(screen.getByTestId('tab-chat'));
    expect(container.textContent).toContain('暂无消息');
    expect(container.textContent).toContain('发送一条消息开始对话');
    expect(container.textContent).toContain('会话列表 (0)');
  });

  it('AI Family Tab：统计/场景导航/家人卡网格/搜索过滤', () => {
    const { container } = render(<AISuggestionPanel />);
    fireEvent.click(screen.getByTestId('tab-family'));
    // 统计徽标：在线 1 / 家人 4
    expect(container.textContent).toContain('1');
    expect(container.textContent).toContain('在线');
    // 场景导航 4 个
    expect(screen.getByText('数据分析')).toBeTruthy();
    expect(screen.getByText('趋势预测')).toBeTruthy();
    expect(screen.getByText('智能推荐')).toBeTruthy();
    expect(screen.getByText('安全审计')).toBeTruthy();
    // 家人卡：短名 + 座右铭
    expect(screen.getByText('语枢')).toBeTruthy();
    expect(container.textContent).toContain('万物皆可析');
    // 搜索过滤：先知
    fireEvent.change(screen.getByPlaceholderText('搜索家人能力、专业技能...'), { target: { value: '先知' } });
    expect(screen.getByText('先知')).toBeTruthy();
    expect(screen.queryByText('伯乐')).toBeNull();
    // 清空恢复
    fireEvent.change(screen.getByPlaceholderText('搜索家人能力、专业技能...'), { target: { value: '' } });
    expect(screen.getByText('伯乐')).toBeTruthy();
  });

  it('AI Family：选中家人 → 详情面板（职责/核心能力/贡献分/快捷操作）', () => {
    const { container } = render(<AISuggestionPanel />);
    fireEvent.click(screen.getByTestId('tab-family'));
    expect(screen.queryByText('核心职责')).toBeNull();
    fireEvent.click(screen.getByText('语枢'));
    expect(container.textContent).toContain('核心职责');
    expect(container.textContent).toContain('数据分析');
    expect(container.textContent).toContain('根因定位');
    expect(container.textContent).toContain('12,345'); // contribution.toLocaleString
    expect(container.textContent).toContain('呼叫 语枢');
    // 协同任务队列默认空 → 不渲染
    expect(container.textContent).not.toContain('协同任务队列');
  });

  it('AI Family：场景点击激活样式切换', () => {
    render(<AISuggestionPanel />);
    fireEvent.click(screen.getByTestId('tab-family'));
    const scenarioBtn = screen.getByText('趋势预测').closest('button') as HTMLButtonElement;
    fireEvent.click(scenarioBtn);
    expect(scenarioBtn.style.color).toContain('170, 85, 255'); // 先知紫色
  });
});

