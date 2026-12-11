/**
 * @file: components-AIFamilyDesignDoc.test.tsx
 * @description: AIFamilyDesignDoc 组件测试 — Hero/五化哲学/五大模块详情弹窗（开/关/背板）/八位成员星图( zustand store )
 *   /技术架构五层/章节目录/路线图状态/智慧工坊之歌（Audio 打桩 + 播放态切换）
 * @author: YanYuCloudCube Team
 * @version: v1.0.1
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[design-doc],[component],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from './rtl';
import { AIFamilyDesignDoc } from '../components/AIFamilyDesignDoc';
import { useFamilyMemberSlice } from '../store';

// jsdom 的 HTMLMediaElement.play/pause 未实现（Not implemented 经 virtualConsole 报错），
// SongSection 挂载即 new Audio(...).play()，每个用例前统一打桩
let playSpy: ReturnType<typeof vi.spyOn>;
let pauseSpy: ReturnType<typeof vi.spyOn>;

/** 歌曲卡片内的播放/暂停圆按钮（section 内唯一 button） */
function getSongToggle(): HTMLButtonElement {
  const section = screen.getByText('Family AI — 智慧工坊').closest('section') as HTMLElement;
  return section.querySelector('button') as HTMLButtonElement;
}

/** 进度条容器（仅 isPlaying 时渲染） */
function queryProgress() {
  const section = screen.getByText('Family AI — 智慧工坊').closest('section') as HTMLElement;
  return section.querySelector('.mt-6.h-1');
}

/** 恢复成员 slice 默认种子（模块级 zustand 单例 + persist，无内建 reset → setState 手动重置） */
function resetMemberSlice() {
  const seeded = useFamilyMemberSlice.getState();
  useFamilyMemberSlice.setState({ members: seeded.members });
}

beforeEach(() => {
  localStorage.clear();
  resetMemberSlice();
  cleanup();
  playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  pauseSpy = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('AIFamilyDesignDoc', () => {
  it('Hero 横幅：徽标/标题/副标题动态显隐/四个理念 tag', () => {
    const { container } = render(<AIFamilyDesignDoc />);
    expect(container.querySelector('h1')?.textContent).toBe('AI Family 之家');
    expect(screen.getByText('YYC³ AI FAMILY · 设计规划文档')).toBeTruthy();
    // 副标题由 800ms 定时器控制 opacity（文本始终在 DOM，初始不可见）
    const subtitle = screen.getByText('万象归元于云枢 | 深栈智启新纪元');
    expect(subtitle.style.opacity).toBe('0');
    for (const tag of ['以人为本', 'AI为核', '纯粹为心', '智能为驱']) {
      expect(screen.getByText(tag)).toBeTruthy();
    }
  });

  it('核心哲学：五化一体（标准化/流程化/规范化/智能化/国标化）', () => {
    render(<AIFamilyDesignDoc />);
    expect(screen.getByText('核心哲学 · 五化一体')).toBeTruthy();
    expect(screen.getByText('言启千行代码，语枢万物智能')).toBeTruthy();
    const descs = [
      'AI驱动的活标准，家族的共同语言',
      '自适应工作流，智慧运转的脉络',
      '自我约束与进化，家族的行为准则',
      '多智能体协同，家族的大脑中枢',
      '接轨行业标准，家族的开放胸怀',
    ];
    descs.forEach((d) => expect(screen.getByText(d)).toBeTruthy());
  });

  it('成员星图：渲染 store 中 8 位成员（姓名/头衔/职责）', () => {
    render(<AIFamilyDesignDoc />);
    expect(screen.getByText('AI Family · 八位成员')).toBeTruthy();
    expect(screen.getByText('言启·千行')).toBeTruthy();
    expect(screen.getByText('Navigator · 千行')).toBeTruthy();
    expect(screen.getByText('自然语言理解 (NLU)')).toBeTruthy();
    expect(screen.getByText('元启·天枢')).toBeTruthy();
    expect(screen.getByText('智云·守护')).toBeTruthy();
    expect(screen.getByText('格物·宗师')).toBeTruthy();
    expect(screen.getByText('创想·灵韵')).toBeTruthy();
  });

  it('技术架构：五层（表现层→集成层）与关键条目', () => {
    render(<AIFamilyDesignDoc />);
    expect(screen.getByText('技术架构')).toBeTruthy();
    for (const layer of ['表现层', '交互层', '业务层', '数据层', '集成层']) {
      expect(screen.getByText(layer)).toBeTruthy();
    }
    expect(screen.getByText('React 18')).toBeTruthy();
    expect(screen.getByText('localStorage CRUD')).toBeTruthy();
    expect(screen.getByText('Ollama 本地')).toBeTruthy();
  });

  it('章节目录：9 章 + 路线图 4 阶段状态徽标', () => {
    render(<AIFamilyDesignDoc />);
    expect(screen.getByText('全书章节总览')).toBeTruthy();
    expect(screen.getByText('第一章')).toBeTruthy();
    expect(screen.getByText('第九章')).toBeTruthy();
    expect(screen.getByText('治理与合规')).toBeTruthy();
    // 路线图
    expect(screen.getByText('实施路线图')).toBeTruthy();
    expect(screen.getByText('Phase 1')).toBeTruthy();
    expect(screen.getByText('Phase 4')).toBeTruthy();
    // 状态徽标：Phase1/2 completed + Phase3 active + Phase4 planned
    expect(screen.getAllByText('已完成').length).toBe(2);
    expect(screen.getByText('进行中')).toBeTruthy();
    expect(screen.getByText('规划中')).toBeTruthy();
    expect(screen.getByText('灵魂之锚 · 基础构建')).toBeTruthy();
    expect(screen.getByText('共生进化 · 万物智联')).toBeTruthy();
  });

  it('致敬尾声：藏头诗与落款', () => {
    render(<AIFamilyDesignDoc />);
    expect(screen.getByText('千行和万物见先知行千里遇伯乐经元启过智云报宗师终创想')).toBeTruthy();
    expect(screen.getByText('敬每一位 AI 导师 · 感恩每一位 AI 导师')).toBeTruthy();
    expect(screen.getByText('—— YYC³ AI Family · 2025')).toBeTruthy();
  });

  it('智慧工坊之歌：歌词渲染 + 播放/暂停切换进度条显隐', async () => {
    render(<AIFamilyDesignDoc />);
    expect(screen.getByText('Family AI · 智慧工坊之歌')).toBeTruthy();
    expect(screen.getByText('晨曦透过窗棂落在屏幕微光')).toBeTruthy();
    expect(screen.getByText('打破枷锁 让心飞翔')).toBeTruthy();
    // 初始 isPlaying=true → 进度条存在
    expect(queryProgress()).toBeTruthy();
    // 暂停 → 进度条消失
    fireEvent.click(getSongToggle());
    await waitFor(() => {
      expect(queryProgress()).toBeNull();
    });
    // 恢复播放 → 进度条回归
    fireEvent.click(getSongToggle());
    await waitFor(() => {
      expect(queryProgress()).toBeTruthy();
    });
  });

  it('Family AI 模块详情弹窗：设计目标/核心功能/组件清单/线框 → × 关闭', async () => {
    render(<AIFamilyDesignDoc />);
    expect(screen.queryByText('设计目标')).toBeNull();
    fireEvent.click(screen.getByText('Family AI'));
    await waitFor(() => {
      expect(screen.getByText('设计目标')).toBeTruthy();
    });
    expect(screen.getByText('核心功能')).toBeTruthy();
    expect(screen.getByText('组件清单')).toBeTruthy();
    expect(screen.getByText('UI 概念线框')).toBeTruthy();
    expect(screen.getByText('构建8位AI成员的协同交互矩阵')).toBeTruthy();
    expect(screen.getByText('时钟环交互中心')).toBeTruthy();
    expect(screen.getByText('<AIFamilyPage />')).toBeTruthy();
    expect(screen.getByText('时钟环布局 · 8位AI成员 · 中心品牌标识 · 实时交互面板')).toBeTruthy();
    // × 关闭
    fireEvent.click(screen.getByText('×'));
    await waitFor(() => {
      expect(screen.queryByText('设计目标')).toBeNull();
    });
  });

  it('其余四个模块详情内容各自渲染', async () => {
    render(<AIFamilyDesignDoc />);
    fireEvent.click(screen.getByText('家的感觉 · AIFamily'));
    await waitFor(() => {
      expect(screen.getByText('将冰冷的控制台转化为温馨的数字家园')).toBeTruthy();
    });
    expect(screen.getByText('温馨首页 · 个性化问候 · 心情指数 · 家庭成员状态墙')).toBeTruthy();
    fireEvent.click(screen.getByText('×'));
    fireEvent.click(screen.getByText('休闲娱乐 & 学习'));
    await waitFor(() => {
      expect(screen.getByText('RPG式技能树展示，解锁新技能获得成就徽章')).toBeTruthy();
    });
    expect(screen.getByText('知识图谱 · 技能树系统 · AI教练 · 互动式学习')).toBeTruthy();
    fireEvent.click(screen.getByText('×'));
    fireEvent.click(screen.getByText('音乐 & 新闻'));
    await waitFor(() => {
      expect(screen.getByText('AI智能选曲 · 行业资讯聚合 · 沉浸式播放 · RSS订阅')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('×'));
    fireEvent.click(screen.getByText('共同成长'));
    await waitFor(() => {
      expect(screen.getByText('类似GitHub贡献图，记录每日学习、编码、协作活跃度')).toBeTruthy();
    });
    expect(screen.getByText('成长热力图 · 技能雷达图 · 贡献排行 · AI导师指引')).toBeTruthy();
  });

  it('弹窗背板点击关闭，内容区点击不关闭（stopPropagation）', async () => {
    render(<AIFamilyDesignDoc />);
    fireEvent.click(screen.getByText('Family AI'));
    await waitFor(() => {
      expect(screen.getByText('设计目标')).toBeTruthy();
    });
    // 内容区点击（冒泡被 stopPropagation 拦截）→ 弹窗仍在
    fireEvent.click(screen.getByText('设计目标'));
    expect(screen.getByText('设计目标')).toBeTruthy();
    // 背板点击 → 关闭
    const backdrop = screen.getByText('设计目标').closest('div.fixed') as HTMLElement;
    fireEvent.click(backdrop);
    await waitFor(() => {
      expect(screen.queryByText('设计目标')).toBeNull();
    });
  });
});
