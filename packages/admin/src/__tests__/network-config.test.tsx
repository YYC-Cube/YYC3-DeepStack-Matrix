/**
 * @file: network-config.test.tsx
 * @description: NetworkConfig 组件深测 — 四 Tab 切换/WebRTC 检测降级/WiFi 扫描(1.5s fake timers)/连接密码/断开/连接历史/自动重连设置/WS 测试连接双链路/保存与重置
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [admin],[network-config],[component],[zustand],[fake-timers],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from './rtl';
import { NetworkConfig } from '../NetworkConfig';
import { useNetworkSlice } from '@yyc3-deepstack/store/network-slice';

const { toastMock } = vi.hoisted(() => ({
  toastMock: { info: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('sonner', () => ({ toast: toastMock }));

/** WebSocket 桩：构造后同步触发 onopen（成功）或 onerror（失败） */
class FakeWS {
  static failNext = false;
  static instances: FakeWS[] = [];
  url: string;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(url: string) {
    this.url = url;
    FakeWS.instances.push(this);
    queueMicrotask(() => {
      if (FakeWS.failNext) { this.onerror?.(); } else { this.onopen?.(); }
    });
  }
  close() { /* noop */ }
}

beforeEach(() => {
  localStorage.clear();
  useNetworkSlice.setState({
    networks: [],
    autoReconnect: {
      id: 'wifi-ar-config',
      enabled: true,
      preferStrongestSignal: true,
      intervalSeconds: 5,
      maxRetries: 10,
      preferredSsid: '',
      lastUpdatedAt: Date.now(),
    },
  });
  cleanup();
  vi.clearAllMocks();
  vi.useFakeTimers();
  FakeWS.failNext = false;
  FakeWS.instances = [];
  vi.stubGlobal('WebSocket', FakeWS as unknown as typeof WebSocket);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('NetworkConfig', () => {
  it('open=false 返回 null；open=true 渲染标题与默认自动检测 Tab', () => {
    const { container } = render(<NetworkConfig open={false} onClose={() => {}} />);
    expect(container.innerHTML).toBe('');
    cleanup();
    render(<NetworkConfig open onClose={() => {}} />);
    expect(screen.getByText('网络连接配置')).toBeTruthy();
    expect(screen.getByText('自动检测 (WebRTC)')).toBeTruthy();
    expect(screen.getByText('本机 IP')).toBeTruthy();
    expect(screen.getByText('127.0.0.1')).toBeTruthy();
    // 在线状态（jsdom navigator.onLine=true）
    expect(screen.getByText('网络已连接')).toBeTruthy();
  });

  it('刷新检测：RTCPeerConnection 缺失 → 降级 127.0.0.1 + en0 有线接口', async () => {
    render(<NetworkConfig open onClose={() => {}} />);
    fireEvent.click(screen.getByText('刷新检测'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    // interfaces 渲染（en0 · 有线以太网 · active）；本机 IP + 接口行同显 127.0.0.1
    expect(screen.getByText(/en0/)).toBeTruthy();
    expect(screen.getAllByText('127.0.0.1').length).toBe(2);
  });

  it('Tab 切换：wifi/manual/history 渲染各自内容且写入 config.mode', async () => {
    render(<NetworkConfig open onClose={() => {}} />);
    fireEvent.click(screen.getByText('WiFi 配置'));
    expect(screen.getByText('WiFi 网络信息')).toBeTruthy();
    expect(screen.getByText('扫描网络')).toBeTruthy();
    // JSX &ldquo; → 弯引号文本
    expect(screen.getByText((_, el) => Boolean(el) && el!.children.length === 0 && (el!.textContent ?? '').includes('发现可用 WiFi'))).toBeTruthy();

    fireEvent.click(screen.getByText('手动配置'));
    expect(screen.getByText('服务器地址')).toBeTruthy();
    expect(screen.getByText('WebSocket URL')).toBeTruthy();
    expect((screen.getByDisplayValue('ws://localhost:3113/ws') as HTMLInputElement).value).toBeTruthy();

    fireEvent.click(screen.getByText('连接历史'));
    expect(screen.getByText('自动重连设置')).toBeTruthy();
    expect(screen.getByText('暂无连接历史记录')).toBeTruthy();
    fireEvent.click(screen.getByText('自动检测'));
    expect(screen.getByText('自动检测 (WebRTC)')).toBeTruthy();
  });

  it('手动配置：改服务器地址自动重算 wsUrl；保存/重置 toast', async () => {
    render(<NetworkConfig open onClose={() => {}} />);
    fireEvent.click(screen.getByText('手动配置'));
    const addr = screen.getByPlaceholderText('192.168.3.45');
    fireEvent.change(addr, { target: { value: '10.1.1.5' } });
    expect((screen.getByDisplayValue('ws://10.1.1.5:3113/ws') as HTMLInputElement).value).toBeTruthy();

    fireEvent.click(screen.getByText('保存配置'));
    expect(toastMock.success).toHaveBeenCalledWith('网络配置已保存', expect.anything());
    // 重置默认
    fireEvent.click(screen.getByText('重置默认'));
    expect((screen.getByPlaceholderText('192.168.3.45') as HTMLInputElement).value).toBe('localhost');
  });

  it('WiFi 扫描：1.5s 后 6 个网络入列表且写回 slice；扫描中按钮禁用', async () => {
    render(<NetworkConfig open onClose={() => {}} />);
    fireEvent.click(screen.getByText('WiFi 配置'));
    fireEvent.click(screen.getByText('扫描网络'));
    expect((screen.getByText('扫描网络').closest('button') as HTMLButtonElement).disabled).toBe(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(screen.getByText('YYC3-Matrix-5G')).toBeTruthy();
    expect(screen.getByText('YYC3-Lab-Internal')).toBeTruthy();
    expect(screen.getByText(/WPA3 · 92%/)).toBeTruthy();
    expect(toastMock.success).toHaveBeenCalledWith('扫描完成，发现 6 个网络', expect.anything());
    expect(useNetworkSlice.getState().networks).toHaveLength(6);
    expect((screen.getByText('扫描网络').closest('button') as HTMLButtonElement).disabled).toBe(false);
  });

  it('WiFi 连接：密码面板 → 连接后标记 connected/lastConnectedAt/密码写回', async () => {
    // 预置一个已连接网络（扫描重建后其 connected 状态被保留）
    useNetworkSlice.setState({
      networks: [
        { id: 'wifi-old', ssid: 'YYC3-Matrix-2.4G', signal: 60, security: 'WPA2', connected: true, password: 'old-pass', lastConnectedAt: 1000 },
      ],
    });
    render(<NetworkConfig open onClose={() => {}} />);
    fireEvent.click(screen.getByText('WiFi 配置'));
    fireEvent.click(screen.getByText('扫描网络'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    // YYC3-Matrix-2.4G 保留 connected → 断开按钮 1 个
    expect(screen.getAllByText('断开').length).toBe(1);
    // 连接 YYC3-Matrix-5G（列表第一个未连接行的 连接 按钮）
    fireEvent.click(screen.getAllByText('连接')[0]);
    expect(screen.getByText('输入密码')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('WiFi 密码'), { target: { value: 'secret123' } });
    // 密码面板的 连接 按钮是最后一个
    fireEvent.click(screen.getAllByText('连接').at(-1)!);
    // connectWifi 为同步链路（fake timers 下 waitFor 不会 tick）
    expect(toastMock.success).toHaveBeenCalledWith('已连接到 YYC3-Matrix-5G', expect.anything());
    const nets = useNetworkSlice.getState().networks;
    expect(nets.find((n) => n.ssid === 'YYC3-Matrix-5G')!.connected).toBe(true);
    expect(nets.find((n) => n.ssid === 'YYC3-Matrix-5G')!.password).toBe('secret123');
    expect(typeof nets.find((n) => n.ssid === 'YYC3-Matrix-5G')!.lastConnectedAt).toBe('number');
    // 其它已连接网络被踢下线
    expect(nets.find((n) => n.ssid === 'YYC3-Matrix-2.4G')!.connected).toBe(false);
  });

  it('断开按钮：connected → false + info toast', async () => {
    useNetworkSlice.setState({
      networks: [{ id: 'wifi-1', ssid: 'Linked-Net', signal: 80, security: 'WPA3', connected: true }],
    });
    render(<NetworkConfig open onClose={() => {}} />);
    fireEvent.click(screen.getByText('WiFi 配置'));
    fireEvent.click(screen.getByText('断开'));
    expect(toastMock.info).toHaveBeenCalledWith('已断开 Linked-Net');
    expect(useNetworkSlice.getState().networks[0].connected).toBe(false);
  });

  it('连接历史：上次连接记录 + 自动重连设置（开关/间隔上下限/SSID 草稿失焦提交）', async () => {
    useNetworkSlice.setState({
      networks: [
        { id: 'wifi-h1', ssid: 'History-A', signal: 90, security: 'WPA3', connected: true, lastConnectedAt: Date.now() - 60000 },
        { id: 'wifi-h2', ssid: 'History-B', signal: 70, security: 'WPA2', connected: false, lastConnectedAt: Date.now() - 120000 },
        { id: 'wifi-h3', ssid: 'No-History', signal: 50, security: 'WPA2', connected: false },
      ],
    });
    render(<NetworkConfig open onClose={() => {}} />);
    fireEvent.click(screen.getByText('连接历史'));

    // 当前连接卡
    expect(screen.getByText('当前连接')).toBeTruthy();
    // History-A 同时出现在当前连接卡与历史行
    expect(screen.getAllByText('History-A').length).toBe(2);
    // 历史 2 条（No-History 无 lastConnectedAt 不入列表）
    expect(screen.getByText('2 条记录')).toBeTruthy();
    expect(screen.getByText('History-B')).toBeTruthy();
    expect(screen.queryByText('No-History')).toBeNull();

    // 自动重连开关（true → 关）
    fireEvent.click(screen.getByTitle('已启用 - 点击关闭'));
    expect(useNetworkSlice.getState().autoReconnect.enabled).toBe(false);
    expect(toastMock.success).toHaveBeenCalledWith('自动重连设置已保存', expect.anything());
    fireEvent.click(screen.getByTitle('已关闭 - 点击启用'));

    // 重连间隔边界：5 → 连续减到 1 下限
    const intervalMinus = screen.getAllByText('-')[0];
    for (let i = 0; i < 6; i++) { fireEvent.click(intervalMinus); }
    expect(screen.getByText('1s')).toBeTruthy();
    // 加号上限 60
    const intervalPlus = screen.getAllByText('+')[0];
    for (let i = 0; i < 61; i++) { fireEvent.click(intervalPlus); }
    expect(screen.getByText('60s')).toBeTruthy();

    // 最大重试边界
    const retryMinus = screen.getAllByText('-')[1];
    for (let i = 0; i < 12; i++) { fireEvent.click(retryMinus); }
    expect(screen.getByText('1')).toBeTruthy();

    // 优先网络 SSID 草稿：失焦提交（有变化才保存）；placeholder 取已连接 SSID
    const ssidInput = screen.getByPlaceholderText('History-A');
    fireEvent.change(ssidInput, { target: { value: '  History-A  ' } });
    fireEvent.blur(ssidInput);
    expect(useNetworkSlice.getState().autoReconnect.preferredSsid).toBe('History-A');
    expect(toastMock.success).toHaveBeenCalledWith('自动重连设置已保存', expect.anything());
    // 无变化失焦 → 不重复保存
    toastMock.success.mockClear();
    fireEvent.blur(ssidInput);
    expect(toastMock.success).not.toHaveBeenCalled();
  });

  it('测试连接：WS 桩成功链路（延迟 toast）；失败链路（error toast + 徽标连接失败）', async () => {
    render(<NetworkConfig open onClose={() => {}} />);
    // 成功（微任务冲刷 FakeWS onopen）
    fireEvent.click(screen.getByText('测试连接'));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(toastMock.success).toHaveBeenCalledWith('连接成功 (0ms)', expect.anything());
    expect(screen.getByText('连接成功')).toBeTruthy();

    // 失败
    FakeWS.failNext = true;
    fireEvent.click(screen.getByText('测试连接'));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(toastMock.error).toHaveBeenCalledWith('连接失败: 连接被拒绝', expect.anything());
    expect(screen.getByText('连接失败')).toBeTruthy();
  });

  it('关闭交互：遮罩与 X 按钮触发 onClose', () => {
    const onClose = vi.fn();
    const { container } = render(<NetworkConfig open onClose={onClose} />);
    fireEvent.click(screen.getByText('网络连接配置').closest('div')!.parentElement!.querySelector('button')!);
    expect(onClose).toHaveBeenCalledTimes(1);
    // 遮罩（backdrop）
    const backdrop = container.querySelector('.absolute.inset-0')!;
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
