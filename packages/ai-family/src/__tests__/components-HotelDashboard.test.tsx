/**
 * @file: components-HotelDashboard.test.tsx
 * @description: HotelDashboard 组件测试 — 7 个 Tab 全渲染（总览统计/团队成员卡/对话空态/数据分析/语音交互
 *   (SpeechRecognition 打桩 + TTS 不支持通知链路 + onresult 上屏)/知识库/AI 学习）；顶部语音开关启停
 * @author: YanYuCloudCube Team
 * @version: v1.0.1
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[hotel-dashboard],[component],[speech-stub],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from './rtl';
import { HotelDashboard } from '../components/HotelDashboard';

// ── SpeechRecognition 打桩（jsdom 无此 API；不桩则 startListening promise reject 且组件无 catch）──
class FakeSpeechRecognition {
  static instances: FakeSpeechRecognition[] = [];
  lang = ''; continuous = false; interimResults = false; maxAlternatives = 1;
  start = vi.fn();
  stop = vi.fn();
  abort = vi.fn();
  onresult: ((event: never) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onend: (() => void) | null = null;
  onaudiostart: (() => void) | null = null;
  constructor() {
    FakeSpeechRecognition.instances.push(this);
  }
}

beforeEach(() => {
  localStorage.clear();
  cleanup();
  // 每个用例重新挂桩（afterEach 会 unstubAllGlobals）
  vi.stubGlobal('SpeechRecognition', FakeSpeechRecognition);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** 顶部 Tab 按钮（按 id 顺序） */
function switchTab(label: string) {
  fireEvent.click(screen.getByText(label));
}

describe('HotelDashboard', () => {
  it('总览面板：标题/四个统计卡(8 员工 90% 满意度)/模型使用分布/快速操作', () => {
    render(<HotelDashboard />);
    expect(screen.getByText('YYC3 智慧酒店 · AI Family 控制台')).toBeTruthy();
    expect(screen.getByText('多模型协作 · 实时监控 · 智能优化')).toBeTruthy();
    // 统计卡
    expect(screen.getByText('总交互次数')).toBeTruthy();
    expect(screen.getByText('平均满意度')).toBeTruthy();
    expect(screen.getByText('90%')).toBeTruthy();
    expect(screen.getByText('8/8')).toBeTruthy();
    expect(screen.getByText('在线员工')).toBeTruthy();
    expect(screen.getByText('活跃对话')).toBeTruthy();
    // 模型使用分布（modelId 原始键；codegeex4-all-9b 被 2 位员工使用）
    expect(screen.getByText('🤖 模型使用分布')).toBeTruthy();
    expect(screen.getAllByText('codegeex4-all-9b').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('位员工使用').length).toBe(4);
    // 快速操作
    expect(screen.getByText('⚡ 快速操作')).toBeTruthy();
    expect(screen.getByText('🔄 刷新数据')).toBeTruthy();
    expect(screen.getByText('📊 生成报告')).toBeTruthy();
    expect(screen.getByText('⚙️ 系统设置')).toBeTruthy();
    expect(screen.getByText('📥 导出数据')).toBeTruthy();
  });

  it('团队成员：8 张员工卡（姓名/角色/状态空闲/满意度90/emoji 回退）', () => {
    const { container } = render(<HotelDashboard />);
    switchTab('👥 团队成员');
    expect(screen.getByText('小悦')).toBeTruthy();
    expect(screen.getByText('前台接待')).toBeTruthy();
    expect(screen.getByText('阿明')).toBeTruthy();
    expect(screen.getByText('礼宾服务')).toBeTruthy();
    expect(screen.getByText('王师傅')).toBeTruthy();
    expect(screen.getByText('主厨')).toBeTruthy();
    expect(screen.getByText('Tech哥')).toBeTruthy();
    expect(screen.getByText('李总')).toBeTruthy();
    expect(screen.getByText('酒店经理')).toBeTruthy();
    expect(screen.getByText('小雅')).toBeTruthy();
    expect(screen.getByText('客户关系')).toBeTruthy();
    expect(screen.getByText('林老师')).toBeTruthy();
    expect(screen.getByText('SPA康养')).toBeTruthy();
    // 全员 available → 状态文案「空闲」× 8
    expect(screen.getAllByText('空闲').length).toBe(8);
    // 满意度 90% × 8
    expect(screen.getAllByText('90%').length).toBe(8);
    // 修复后：以原始 role id（staff.roleId）查 STAFF_FAMILY_MAP → 5 个已映射角色渲染家族徽标
    //（front-desk→千行 / concierge→伯乐 / it-support→宗师 / manager→天枢 / guest-relations→先知），
    // 未映射角色（主厨/活动协调/SPA康养）仍回退 emoji
    for (const badge of ['千行', '伯乐', '宗师', '天枢', '先知']) {
      expect(screen.getByText(badge)).toBeTruthy();
    }
    // front-desk/concierge 已由家族 icon 替代 → 对应 emoji 不再渲染
    expect(container.textContent).not.toContain('🎫');
    expect(container.textContent).not.toContain('🎩');
    // 未映射角色回退 emoji 仍在
    expect(container.textContent).toContain('👨‍🍳');
    expect(container.textContent).toContain('💆');
  });

  it('对话中心：无对话时空态', () => {
    render(<HotelDashboard />);
    switchTab('💬 对话中心');
    // Tab 按钮 + 标题两处同文
    expect(screen.getAllByText('💬 对话中心').length).toBe(2);
    expect(screen.getByText('暂无活跃对话')).toBeTruthy();
    expect(screen.getByText('当AI Family成员之间有通信时，对话会显示在这里')).toBeTruthy();
  });

  it('数据分析：标题与四个指标卡', () => {
    render(<HotelDashboard />);
    switchTab('📈 数据分析');
    expect(screen.getAllByText('📈 数据分析').length).toBe(2);
    expect(screen.getByText('性能趋势图')).toBeTruthy();
    for (const t of ['模型响应时间', '客户满意度', '问题解决率', '升级处理']) {
      expect(screen.getByText(t)).toBeTruthy();
    }
    expect(screen.getAllByText('📈 迷你图表').length).toBe(4);
  });

  it('语音交互：识别启停/支持检测/合成不支持 → 错误通知 3s 后消失（fake timers）', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const { container } = render(<HotelDashboard />);
    switchTab('🎤 语音交互');
    expect(screen.getByText('🎤 语音交互控制')).toBeTruthy();
    // 识别区初始提示
    expect(screen.getByText('点击下方按钮开始说话')).toBeTruthy();
    // 浏览器支持检测：识别 ✅（已桩）、合成 ❌（jsdom 无 speechSynthesis）
    expect(container.textContent).toContain('✅ 支持');
    expect(container.textContent).toContain('❌ 不支持');
    // 开始识别 → 顶部按钮与面板均进入监听态（await 冲刷 startListening 的 promise 微任务）
    await act(async () => {
      fireEvent.click(screen.getByText('🎙️ 开始识别'));
    });
    expect(screen.getByText('⏹️ 停止监听')).toBeTruthy();
    expect(screen.getByText('正在聆听...')).toBeTruthy();
    expect(screen.getByText('停止监听')).toBeTruthy();
    // 停止
    await act(async () => {
      fireEvent.click(screen.getByText('⏹️ 停止监听'));
    });
    expect(screen.getByText('🎙️ 开始识别')).toBeTruthy();
    // 合成：textarea 有文本 → speak 拒绝 → 通知出现
    const textarea = document.querySelector('textarea') as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: '欢迎光临' } });
    fireEvent.click(screen.getByText('▶️ 开始播放'));
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(screen.getByText('语音合成失败，请检查浏览器支持')).toBeTruthy();
    // 3s 后通知消失
    await act(async () => { await vi.advanceTimersByTimeAsync(3100); });
    expect(screen.queryByText('语音合成失败，请检查浏览器支持')).toBeNull();
  });

  it('语音交互：textarea 为空时不触发合成', () => {
    render(<HotelDashboard />);
    switchTab('🎤 语音交互');
    fireEvent.click(screen.getByText('▶️ 开始播放'));
    expect(screen.queryByText('语音合成失败，请检查浏览器支持')).toBeNull();
    expect(screen.getByText('▶️ 开始播放')).toBeTruthy();
  });

  it('识别结果事件：onresult → transcript 上屏', () => {
    render(<HotelDashboard />);
    switchTab('🎤 语音交互');
    expect(screen.getByText('点击下方按钮开始说话')).toBeTruthy();
    // 开始监听 → service 创建 recognition 实例并挂 onresult
    fireEvent.click(screen.getByText('🎙️ 开始识别'));
    expect(FakeSpeechRecognition.instances.length).toBeGreaterThan(0);
    const recognition = FakeSpeechRecognition.instances[
      FakeSpeechRecognition.instances.length - 1
    ];
    // 模拟识别结果（final）→ service emit('result') → 组件 transcript 上屏
    act(() => {
      (recognition.onresult as ((event: unknown) => void) | null)?.({
        resultIndex: 0,
        results: {
          length: 1,
          0: { 0: { transcript: '帮我订一间大床房', confidence: 0.9 }, isFinal: true },
        },
      });
    });
    expect(screen.getByText('帮我订一间大床房')).toBeTruthy();
    expect(screen.queryByText('点击下方按钮开始说话')).toBeNull();
  });

  it('知识库：统计/分类列表/搜索框', () => {
    render(<HotelDashboard />);
    switchTab('📚 知识库');
    expect(screen.getByText('📚 酒店知识库')).toBeTruthy();
    expect(screen.getByText('总文章数')).toBeTruthy();
    expect(screen.getByText('分类数量')).toBeTruthy();
    expect(screen.getByText('平均版本')).toBeTruthy();
    expect(screen.getByText('最后更新')).toBeTruthy();
    // 分类（种子里包含）
    expect(screen.getByText('📂 知识分类')).toBeTruthy();
    expect(screen.getByText('通用FAQ')).toBeTruthy();
    expect(screen.getByText('入住退房')).toBeTruthy();
    expect(screen.getByText('🔍 知识搜索')).toBeTruthy();
    expect(screen.getByPlaceholderText('输入关键词搜索知识库...')).toBeTruthy();
  });

  it('AI 学习：统计/表现榜单/洞察空态', () => {
    render(<HotelDashboard />);
    switchTab('🧠 AI学习');
    expect(screen.getByText('🧠 AI 学习与优化')).toBeTruthy();
    expect(screen.getByText('反馈记录总数')).toBeTruthy();
    expect(screen.getByText('追踪员工数')).toBeTruthy();
    expect(screen.getByText('生成洞察数')).toBeTruthy();
    expect(screen.getByText('平均满意度')).toBeTruthy();
    expect(screen.getByText('🏆 表现优秀')).toBeTruthy();
    expect(screen.getByText('⚠️ 需要关注')).toBeTruthy();
    expect(screen.getByText('💡 最新学习洞察')).toBeTruthy();
    expect(screen.getByText('暂无洞察，系统正在收集数据...')).toBeTruthy();
  });

  it('顶部语音开关：开→监听中 / 关→恢复', async () => {
    render(<HotelDashboard />);
    fireEvent.click(screen.getByText('语音控制'));
    await waitFor(() => {
      expect(screen.getByText('监听中...')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('停止监听'));
    await waitFor(() => {
      expect(screen.getByText('语音控制')).toBeTruthy();
    });
  });
});
