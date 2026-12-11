/**
 * @file: components-FamilyMusic.test.tsx
 * @description: FamilyMusic 组件测试 — 播放器( AudioContext/HTMLMediaElement 打桩 + useAudioEngine 真实链路 )
 *   /播放列表搜索过滤/收藏/移除/音乐事件总线指令(next)/资讯 Tab/AI 创作工坊入口/我的创作/家族之歌/上传歌曲弹窗
 * @author: YanYuCloudCube Team
 * @version: v1.0.1
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[family-music],[component],[audio-stub],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from './rtl';
import { MemoryRouter } from 'react-router';
import { FamilyMusic } from '../components/FamilyMusic';
import { useFamilySettingsSlice } from '../store/family-settings-slice';
import musicEventBus from '../lib/MusicEventBus';
import { MUSIC_LIBRARY } from '@yyc3-deepstack/core/dmusic-resources';
import { BUILTIN_PROVIDERS, useProviderSlice } from '@yyc3-deepstack/store/provider-slice';

/** FamilyPageHeader 内部使用 useNavigate → 统一包 MemoryRouter */
const renderWithRouter = (ui: ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

// ── AudioContext 全量打桩（useAudioEngine.initAudio 需要）──
class FakeAudioParam {
  value = 0;
  cancelScheduledValues() {}
  setTargetAtTime() {}
  setValueAtTime() {}
}
class FakeAudioContext {
  currentTime = 0;
  state = 'running';
  destination = {};
  resume = vi.fn(async () => {});
  close = vi.fn(async () => {});
  createAnalyser() {
    return {
      fftSize: 256, smoothingTimeConstant: 0, minDecibels: 0, maxDecibels: 0,
      frequencyBinCount: 64,
      getByteFrequencyData(arr: Uint8Array) { arr.fill(10); },
      getByteTimeDomainData(arr: Uint8Array) { arr.fill(128); },
      connect() {},
    };
  }
  createGain() {
    return { gain: new FakeAudioParam(), connect() {} };
  }
  createDynamicsCompressor() {
    return {
      threshold: new FakeAudioParam(), knee: new FakeAudioParam(), ratio: new FakeAudioParam(),
      attack: new FakeAudioParam(), release: new FakeAudioParam(), connect() {},
    };
  }
  createMediaElementSource() {
    return { connect() {} };
  }
  createOscillator() {
    return { type: '', frequency: { value: 0, setTargetAtTime() {} }, connect() {}, start() {}, stop() {} };
  }
}

/** 恢复 slices 默认种子（模块级 zustand 单例 → setState 手动重置） */
function resetSlices() {
  const s = useFamilySettingsSlice.getState();
  useFamilySettingsSlice.setState({
    voiceProfiles: [], voiceConversations: [], commMessages: [],
    uiConfig: s.uiConfig, modelAssignments: s.modelAssignments,
    providerKeys: {}, musicWorks: [],
  });
  useProviderSlice.setState({
    providers: BUILTIN_PROVIDERS.map((p) => ({ ...p, models: [...p.models] })),
    configuredModels: [], ollamaModels: [], ollamaLoading: false, ollamaError: null,
    activeModelId: null, testingIds: [],
  });
}

/** 播放器卡片当前曲目标题 */
function playerTitle(): string | null {
  const el = document.querySelector('.text-center.mb-4 h3');
  return el ? el.textContent : null;
}

/** 播放列表可见行数 */
function listRowCount(): number {
  return document.querySelectorAll('.max-h-\\[60vh\\] .cursor-pointer').length;
}

/** 播放/暂停圆形按钮 */
function getPlayToggle(): HTMLButtonElement {
  return document.querySelector('button.w-12.h-12.rounded-full') as HTMLButtonElement;
}

beforeEach(() => {
  localStorage.clear();
  resetSlices();
  cleanup();
  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('FamilyMusic', () => {
  it('默认渲染：音乐空间头部/播放器展示第一曲/播放列表全曲目', () => {
    renderWithRouter(<FamilyMusic />);
    expect(screen.getByText('音乐空间')).toBeTruthy();
    expect(screen.getByText('沉浸专注 · AI 智能推荐')).toBeTruthy();
    // 播放器当前曲目 = MUSIC_LIBRARY[0]（同名标题同时出现在列表行 → 用播放器区域查询）
    expect(playerTitle()).toBe(MUSIC_LIBRARY[0].title);
    expect(screen.getByText('AI 音乐助手')).toBeTruthy();
    // 列表视图渲染全部曲目
    expect(listRowCount()).toBe(MUSIC_LIBRARY.length);
    expect(screen.getByPlaceholderText('搜索歌曲、歌手...')).toBeTruthy();
    // 时长格式化（240s → 4:00，多行可能重名 → getAllByText）
    expect(screen.getAllByText('4:00').length).toBeGreaterThan(0);
  });

  it('资讯 Tab：切换头部与新闻内容，且可切回', () => {
    renderWithRouter(<FamilyMusic />);
    fireEvent.click(screen.getByText('资讯'));
    expect(screen.getByText('行业资讯')).toBeTruthy();
    expect(screen.getByText('AI 精选行业前沿动态')).toBeTruthy();
    expect(screen.getByText('OpenAI 发布 GPT-5 技术报告，推理能力大幅跃升')).toBeTruthy();
    expect(screen.getByText('Kubernetes 2.0 路线图公布：AI工作负载原生支持')).toBeTruthy();
    expect(screen.getAllByText('AI').length).toBeGreaterThanOrEqual(2);
    // 音乐 Tab 内容消失
    expect(screen.queryByText('AI 音乐助手')).toBeNull();
    // 切回
    fireEvent.click(screen.getByText('音乐'));
    expect(screen.getByText('AI 音乐助手')).toBeTruthy();
  });

  it('搜索过滤：命中标题仅剩一行/清空按钮恢复全列表', () => {
    renderWithRouter(<FamilyMusic />);
    expect(listRowCount()).toBe(MUSIC_LIBRARY.length);
    fireEvent.change(screen.getByPlaceholderText('搜索歌曲、歌手...'), { target: { value: '往事' } });
    expect(listRowCount()).toBe(1);
    expect(playerTitle()).toBe(MUSIC_LIBRARY[0].title);
    // 清空按钮（搜索框内 X）→ 恢复
    fireEvent.click(document.querySelector('.flex-1.flex.items-center button') as HTMLElement);
    expect(listRowCount()).toBe(MUSIC_LIBRARY.length);
  });

  it('收藏切换：心形填充色 toggle', () => {
    renderWithRouter(<FamilyMusic />);
    const likeBtn = screen.getAllByTitle('收藏')[0] as HTMLElement;
    const heart = likeBtn.querySelector('svg') as unknown as HTMLElement;
    const before = heart.style.fill;
    fireEvent.click(likeBtn);
    expect(heart.style.fill).toBe('rgb(255, 105, 180)');
    expect(heart.style.fill).not.toBe(before);
    // 再点取消
    fireEvent.click(likeBtn);
    expect(heart.style.fill).toBe('none');
  });

  it('从列表移除：列表缩短（非当前行不影响播放索引）', () => {
    renderWithRouter(<FamilyMusic />);
    const total = MUSIC_LIBRARY.length;
    const removeBtns = screen.getAllByTitle('从列表移除');
    fireEvent.click(removeBtns[2]);
    expect(listRowCount()).toBe(total - 1);
    expect(playerTitle()).toBe(MUSIC_LIBRARY[0].title);
  });

  it('音乐事件总线 next/previous 指令：播放器切换曲目', () => {
    renderWithRouter(<FamilyMusic />);
    expect(playerTitle()).toBe(MUSIC_LIBRARY[0].title);
    act(() => {
      musicEventBus.emitCommand('next');
    });
    expect(playerTitle()).toBe(MUSIC_LIBRARY[1].title);
    // previous 指令回退
    act(() => {
      musicEventBus.emitCommand('previous');
    });
    expect(playerTitle()).toBe(MUSIC_LIBRARY[0].title);
  });

  it('播放按钮：点击后当前行显示动态条（播放态），暂停恢复序号', async () => {
    const { container } = renderWithRouter(<FamilyMusic />);
    const firstCol = () => container.querySelector('.max-h-\\[60vh\\] .w-8.text-center') as HTMLElement;
    expect(firstCol().textContent).toBe('1');
    fireEvent.click(getPlayToggle());
    await waitFor(() => {
      expect(firstCol().querySelector('.animate-pulse')).toBeTruthy();
    });
    // 再点击暂停 → 序号恢复
    fireEvent.click(getPlayToggle());
    await waitFor(() => {
      expect(firstCol().textContent).toBe('1');
    });
  });

  it('更多功能菜单：AI 创作入口打开 CreationStudio（菜单同时关闭）', () => {
    renderWithRouter(<FamilyMusic />);
    fireEvent.click(screen.getByTitle('更多功能'));
    expect(screen.getByText('智能生成')).toBeTruthy();
    expect(screen.getByText('AI 创作')).toBeTruthy();
    expect(screen.getByText('家族之歌')).toBeTruthy();
    expect(screen.getByText('上传歌曲')).toBeTruthy();
    expect(screen.getByText('恢复默认列表')).toBeTruthy();
    // 我的创作入口仅在 musicWorks > 0 时出现
    expect(screen.queryByText(/我的创作/)).toBeNull();
    // 打开创作工坊（menu 同时关闭）
    fireEvent.click(screen.getByText('AI 创作'));
    expect(screen.getByText('AI 创作工坊')).toBeTruthy();
    expect(screen.queryByText('家族之歌')).toBeNull();
  });

  it('我的创作：musicWorks 入库后菜单出现并可展开/删除作品', () => {
    useFamilySettingsSlice.setState({
      musicWorks: [{ id: 'w1', title: '快乐 · Quick Song', theme: 'happy', lyrics: ['阳光洒落在窗台'], createdAt: Date.now(), mode: 'quick' }],
    });
    renderWithRouter(<FamilyMusic />);
    fireEvent.click(screen.getByTitle('更多功能'));
    fireEvent.click(screen.getByText('我的创作 (1)'));
    expect(screen.getByText('我的创作')).toBeTruthy();
    expect(screen.getByText('1 首作品')).toBeTruthy();
    expect(screen.getByText('快乐 · Quick Song')).toBeTruthy();
    fireEvent.click(screen.getByTitle('删除作品'));
    expect(useFamilySettingsSlice.getState().musicWorks).toHaveLength(0);
    expect(screen.queryByText('快乐 · Quick Song')).toBeNull();
  });

  it('家族之歌弹窗：歌词渲染 + 播放后 3s 高亮回调触发关爱回应（fake timers）', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    renderWithRouter(<FamilyMusic />);
    fireEvent.click(screen.getByTitle('更多功能'));
    fireEvent.click(screen.getByText('家族之歌'));
    expect(screen.getByText('Family AI · 智慧工坊之歌')).toBeTruthy();
    expect(screen.getByText('星辰指引方向 · 家人点亮光芒')).toBeTruthy();
    // ▶ 播放 → 3s 定时器推进 → onLyricHighlight → careEngine.respondToEmotion → careResponse 渲染
    // （stub Math.random → respondToEmotion 取 messages[0]，断言稳定）
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0);
    fireEvent.click(screen.getByText('▶'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3100);
    });
    expect(document.body.textContent || '').toContain('家族的温度');
    randSpy.mockRestore();
    // 背板点击关闭弹窗（弹窗为普通条件渲染，无退出动画）
    fireEvent.click(document.querySelector('.fixed.inset-0.z-\\[999\\]') as HTMLElement);
    expect(screen.queryByText('Family AI · 智慧工坊之歌')).toBeNull();
  });

  it('上传歌曲弹窗：上传成功 → 播放列表追加 + 已上传计数 + 删除同步移除', async () => {
    const createObjectURL = vi.fn(() => 'blob:upload-mock');
    Object.defineProperty(URL, 'createObjectURL', {
      value: createObjectURL, configurable: true, writable: true,
    });
    vi.spyOn(Math, 'random').mockReturnValue(0); // careEngine.encourage 取 messages[0]
    renderWithRouter(<FamilyMusic />);
    const totalBefore = MUSIC_LIBRARY.length;
    fireEvent.click(screen.getByTitle('更多功能'));
    fireEvent.click(screen.getByText('上传歌曲'));
    expect(screen.getByText('上传原创歌曲')).toBeTruthy();
    expect(screen.getByText('拖拽音频文件到此处上传')).toBeTruthy();
    const fileInput = document.querySelector('input[type="file"][multiple]') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(fileInput, {
        target: { files: [new File(['x'], 'demo-song.mp3', { type: 'audio/mpeg' })] },
      });
    });
    expect(screen.getByText('已上传 1 首')).toBeTruthy();
    // 播放列表行 + 已上传按钮两处出现
    expect(screen.getAllByText('demo-song').length).toBe(2);
    expect(listRowCount()).toBe(totalBefore + 1);
    // 删除已上传歌曲 → 上传列表与播放列表同步移除
    fireEvent.click(screen.getByTitle('删除'));
    expect(screen.queryByText('已上传 1 首')).toBeNull();
    expect(listRowCount()).toBe(totalBefore);
  });
});
