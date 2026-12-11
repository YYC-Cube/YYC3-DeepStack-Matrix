/**
 * @file: security-monitor.test.tsx
 * @description: SecurityMonitor 组件深测 — i18n 默认上下文裸渲染 + fake timers 1.8s 扫描 → 四 Tab 全分区（CSP/Cookie/敏感数据/性能/内存/设备/网络/浏览器/数据管理）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [admin],[security-monitor],[component],[fake-timers],[i18n],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from './rtl';
import { SecurityMonitor } from '../SecurityMonitor';

beforeEach(() => {
  localStorage.clear();
  cleanup();
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** 扫描至 complete（hook 内 1.8s setTimeout） */
async function scanToComplete() {
  fireEvent.click(screen.getByText(/开始扫描/));
  expect(screen.getByText(/扫描中/)).toBeTruthy();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1800);
  });
}

describe('SecurityMonitor', () => {
  it('空闲态：标题/四个 Tab/开始扫描按钮/各 Tab 显示尚未扫描', () => {
    const { container } = render(<SecurityMonitor />);
    expect(container.querySelector('h1')?.textContent).toContain('安全与性能监控');
    // Tab 文案来自 i18n 默认 zh-CN 上下文
    expect(screen.getByText('安全检测')).toBeTruthy();
    expect(screen.getByText('性能监控')).toBeTruthy();
    expect(screen.getByText('系统诊断')).toBeTruthy();
    expect(screen.getByText('数据管理')).toBeTruthy();
    // 默认 security Tab → 尚未扫描
    expect(screen.getByText('尚未扫描')).toBeTruthy();
    // 其余 Tab 同样空态
    fireEvent.click(screen.getByText('性能监控'));
    expect(screen.getByText('尚未扫描')).toBeTruthy();
    fireEvent.click(screen.getByText('系统诊断'));
    expect(screen.getByText('尚未扫描')).toBeTruthy();
    fireEvent.click(screen.getByText('数据管理'));
    expect(screen.getByText('尚未扫描')).toBeTruthy();
    // 空闲时无评分环
    expect(screen.queryByText('评分')).toBeNull();
  });

  it('扫描完成：评分环 83/风险「安全」/重新扫描文案/上次扫描时间', async () => {
    render(<SecurityMonitor />);
    await scanToComplete();
    // 总评分 83（csp78+cookie82+sensitive90 → round 83.33 → 83）
    expect(screen.getByText('83')).toBeTruthy();
    expect(screen.getByText('评分')).toBeTruthy();
    expect(screen.getByText('安全')).toBeTruthy();
    // 按钮转「重新扫描」
    expect(screen.getByText('重新扫描')).toBeTruthy();
    expect(screen.getByText(/上次扫描/)).toBeTruthy();
    // security Tab 内容齐备：CSP 指令 + Cookie + 敏感数据
    expect(screen.getByText('内容安全策略 (CSP)')).toBeTruthy();
    expect(screen.getByText('default-src')).toBeTruthy();
    expect(screen.getByText('script-src')).toBeTruthy();
    expect(screen.getByText('优化建议')).toBeTruthy();
    expect(screen.getByText('Cookie 安全检查')).toBeTruthy();
    expect(screen.getByText('HttpOnly')).toBeTruthy();
    expect(screen.getByText('敏感信息泄漏检测')).toBeTruthy();
    expect(screen.getByText('debug_token')).toBeTruthy();
    // totalRisks = 1 → 发现 {n} 项风险
    expect(screen.getByText('发现 1 项风险')).toBeTruthy();
  });

  it('扫描中：按钮禁用；再次点击不重复触发（disabled）', async () => {
    render(<SecurityMonitor />);
    const btn = screen.getByText(/开始扫描/).closest('button')!;
    fireEvent.click(btn);
    expect((screen.getByText(/扫描中/).closest('button') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByText(/扫描中/));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1800);
    });
    // 单次扫描 → 评分出现一次
    expect(screen.getAllByText('83').length).toBe(1);
  });

  it('性能 Tab：资源统计/JS 包分析/内存/Web Vitals 五项全「良好」', async () => {
    render(<SecurityMonitor />);
    await scanToComplete();
    fireEvent.click(screen.getByText('性能监控'));
    // 资源统计：24 / 1.8 MB / 1250ms
    expect(screen.getByText('24')).toBeTruthy();
    expect(screen.getByText('1.8 MB')).toBeTruthy();
    expect(screen.getByText('1250ms')).toBeTruthy();
    // main.js 同时出现在资源列表与 JS 包分析
    expect(screen.getAllByText('main.js').length).toBe(2);
    // JS 包 gzip 对比 245.8 KB → 78.6 KB（formatBytes KB 档）
    // 245760B → 240.0 KB；78643B → 76.8 KB（KB 档）
    expect(screen.getByText('240.0 KB → 76.8 KB')).toBeTruthy();
    expect(screen.getByText('~35% 图片优化建议')).toBeTruthy();
    // 内存：泄漏风险 i18n key 缺失 → 原样渲染 key 路径（真实缺陷行为，见 TODO(defect) 报告）
    // TODO(defect) 真实行为断言：SecurityMonitor.tsx:293 用 `security.memory${Cap(leakRisk)}` 拼 key（memorySafe/memoryWarning/memoryDanger），
    // 但 zh-CN.ts 只有 memoryLow/memoryMedium/memoryHigh — 永远查不到 key，界面直接显示原始 key 字符串「security.memorySafe」。
    // 同一 span 内拼接「泄漏风险: security.memorySafe」
    expect(screen.getByText('泄漏风险: security.memorySafe')).toBeTruthy();
    expect(screen.getByText('45.0 MB')).toBeTruthy();
    // Web Vitals 5 行全 good
    expect(screen.getByText('布局偏移 (CLS)')).toBeTruthy();
    expect(screen.getByText('最大内容绘制 (LCP)')).toBeTruthy();
    expect(screen.getAllByText('良好').length).toBe(5);
    expect(screen.getByText('0.03')).toBeTruthy();
    expect(screen.getByText('1.8s')).toBeTruthy();
  });

  it('诊断 Tab：设备/网络/浏览器（Chrome 120 + 特性 10/12）', async () => {
    // 2026-12-12 CI 修复: mockDevice 读真实 navigator.hardwareConcurrency(mac 16 核/CI Linux 核数不同)
    // → "16 Cores" 断言环境依赖; 钉桩为确定性值
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: 16, configurable: true, writable: true });
    render(<SecurityMonitor />);
    await scanToComplete();
    fireEvent.click(screen.getByText('系统诊断'));
    expect(screen.getByText('设备能力检测')).toBeTruthy();
    // jsdom：hardwareConcurrency=16 / deviceMemory 缺失 → N/A / screen 0x0 / pixelRatio 1x / 无触控
    expect(screen.getByText('16 Cores')).toBeTruthy();
    expect(screen.getByText('N/A')).toBeTruthy();
    expect(screen.getByText('0x0')).toBeTruthy();
    expect(screen.getByText('1x')).toBeTruthy();
    expect(screen.getByText('触控支持')).toBeTruthy();
    expect(screen.getByText('Apple M4 Max GPU (Simulated)')).toBeTruthy();
    expect(screen.getByText('网络质量监控')).toBeTruthy();
    expect(screen.getByText('WIFI')).toBeTruthy();
    expect(screen.getByText('100 Mbps')).toBeTruthy();
    expect(screen.getByText('4G')).toBeTruthy();
    expect(screen.getByText('稳定')).toBeTruthy();
    expect(screen.getByText('浏览器兼容性')).toBeTruthy();
    expect(screen.getByText('Chrome 120')).toBeTruthy();
    // 12 特性中 10 支持（Web Bluetooth / WebXR 不支持）
    expect(screen.getByText('Web Bluetooth')).toBeTruthy();
    expect(screen.getByText('WebXR')).toBeTruthy();
    expect(screen.getByText('10/12 特性支持')).toBeTruthy();
  });

  it('数据管理 Tab：存储概览/清理三类（expired/cache/privacy 数值联动）/导出下载', async () => {
    const createObjectURL = vi.fn(() => 'blob:mock-sec');
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true, writable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true, writable: true });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    render(<SecurityMonitor />);
    await scanToComplete();
    fireEvent.click(screen.getByText('数据管理'));

    expect(screen.getByText('总存储占用')).toBeTruthy();
    // total = 23MB + 2560 → 23.0 MB
    expect(screen.getByText('23.0 MB')).toBeTruthy();
    expect(screen.getByText('15.0 MB')).toBeTruthy(); // IndexedDB
    expect(screen.getByText('多标签页同步')).toBeTruthy();
    expect(screen.getByText('ON')).toBeTruthy();
    expect(screen.getByText('12 items')).toBeTruthy();

    // expired 清理 → 0 items
    fireEvent.click(screen.getAllByText('执行清理')[0]);
    expect(screen.getByText('0 items')).toBeTruthy();
    // cache 清理 → 8.0 MB → 0B
    fireEvent.click(screen.getAllByText('执行清理')[1]);
    // SecurityMonitor.formatBytes: <1024 → "N B"（带空格）；cacheSize 与 Cache API 存储行同显 0 B
    expect(screen.getAllByText('0 B').length).toBe(2);
    // privacy 清理 → sessionStorage 行也归零
    fireEvent.click(screen.getAllByText('执行清理')[2]);
    // 缓存卡计数 + Cache API 行 + 隐私卡计数 + sessionStorage 行
    expect(screen.getAllByText('0 B').length).toBe(4);

    // 导出按钮 → Blob 下载
    fireEvent.click(screen.getByText('数据导出'));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalled();

    // 导入按钮显式禁用（2026-10-16 C10 修复）
    const importBtn = screen.getByTitle('数据导入功能尚未开放').closest('button') as HTMLButtonElement;
    expect(importBtn.disabled).toBe(true);

    delete (URL as unknown as Record<string, unknown>).createObjectURL;
    delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
  });
});
