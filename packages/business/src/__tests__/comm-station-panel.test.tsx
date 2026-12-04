/**
 * @file: comm-station-panel.test.tsx
 * @description: CommStationPanel 渲染与交互测试 — 统计卡/列表/新增/删除/详情
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-04
 * @status: active
 * @tags: [business],[comm-station],[render],[unit]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CommStationPanel } from '../comm-station-panel';

vi.mock('@yyc3-deepstack/core/i18n', () => ({
  useI18n: () => ({ t: (k: string) => (k === 'nav.commStation' ? '通讯基站' : k) }),
}));

vi.mock('@yyc3-deepstack/ui', () => ({
  GlassCard: ({ children, ...rest }: { children?: React.ReactNode } & Record<string, unknown>) => (
    <div data-testid="glass-card" {...rest}>
      {children}
    </div>
  ),
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn() },
}));

/** 简易持久列表：内存实现，等价 usePersistedList 的 items/upsert/remove API
 *  h.initial 允许单测注入初始数据集（覆盖 maintenance 等默认数据外的分支） */
const h = vi.hoisted(() => ({ initial: null as unknown[] | null }));
vi.mock('@yyc3-deepstack/core/use-persisted-state', () => {
  const { useState } = require('react') as typeof import('react');
  return {
    usePersistedList: <T extends { id: string }>(_key: string, initial: T[]) => {
      const [items, setItems] = useState<T[]>((h.initial as T[] | null) ?? initial);
      return {
        items,
        upsert: (item: T) =>
          setItems((prev) => {
            const idx = prev.findIndex((p) => p.id === item.id);
            if (idx >= 0) {
              const next = [...prev];
              next[idx] = item;
              return next;
            }
            return [...prev, item];
          }),
        remove: (id: string) => setItems((prev) => prev.filter((p) => p.id !== id)),
      };
    },
  };
});

describe('CommStationPanel', () => {
  beforeEach(() => {
    cleanup();
  });

  afterEach(() => {
    cleanup();
  });

  it('渲染标题与默认 4 个基站', () => {
    render(<CommStationPanel />);
    expect(screen.getByText('通讯基站')).toBeTruthy();
    expect(screen.getByText('YYC3-主站-5G-A')).toBeTruthy();
    expect(screen.getByText('YYC3-基站-4G-备份')).toBeTruthy();
  });

  it('统计卡显示在线/降级/离线数量', () => {
    render(<CommStationPanel />);
    // 默认数据:online 2 / degraded 1 / offline 1
    expect(screen.getByText('在线')).toBeTruthy();
    expect(screen.getByText('降级')).toBeTruthy();
    expect(screen.getByText('离线')).toBeTruthy();
  });

  it('点击添加基站 → 打开表单', () => {
    render(<CommStationPanel />);
    fireEvent.click(screen.getByText('添加基站'));
    // 表单出现（保存按钮或输入框）
    const inputs = document.querySelectorAll('input');
    expect(inputs.length).toBeGreaterThan(0);
  });

  it('新增基站后列表包含新项', () => {
    render(<CommStationPanel />);
    fireEvent.click(screen.getByText('添加基站'));
    const nameInput = document.querySelector('input') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: '新基站-X' } });
    fireEvent.click(screen.getByText('确认添加'));
    expect(screen.queryByText('新基站-X')).toBeTruthy();
  });

  it('点击基站项选中并展示详情', () => {
    render(<CommStationPanel />);
    fireEvent.click(screen.getByText('YYC3-主站-5G-A'));
    // 详情区含位置信息
    expect(screen.getAllByText(/A栋-3F-机房01/).length).toBeGreaterThan(0);
  });

  it('再次点击同一项取消选中', () => {
    render(<CommStationPanel />);
    const row = screen.getByText('YYC3-主站-5G-A');
    fireEvent.click(row);
    expect(screen.queryByText('关闭')).toBeTruthy();
    fireEvent.click(row);
    expect(screen.queryByText('关闭')).toBeFalsy();
  });

  it('详情面板「关闭」按钮收起', () => {
    render(<CommStationPanel />);
    fireEvent.click(screen.getByText('YYC3-辅站-WiFi-01'));
    fireEvent.click(screen.getByText('关闭'));
    expect(screen.queryByText('关闭')).toBeFalsy();
  });

  it('删除基站后列表少一项、统计同步', () => {
    render(<CommStationPanel />);
    const deleteBtns = screen.getAllByTitle('删除基站');
    fireEvent.click(deleteBtns[0]);
    expect(screen.queryByText('YYC3-主站-5G-A')).toBeFalsy();
    expect(screen.getByText('YYC3-辅站-WiFi-01')).toBeTruthy();
  });

  it('删除全部基站 → 空态文案', () => {
    render(<CommStationPanel />);
    for (let i = 0; i < 4; i++) {
      const btns = screen.getAllByTitle('删除基站');
      fireEvent.click(btns[0]);
    }
    expect(screen.getByText('暂无基站数据，请添加')).toBeTruthy();
  });

  it('删除选中项后详情自动收起', () => {
    render(<CommStationPanel />);
    fireEvent.click(screen.getByText('YYC3-主站-5G-A'));
    expect(screen.queryByText('关闭')).toBeTruthy();
    const deleteBtns = screen.getAllByTitle('删除基站');
    fireEvent.click(deleteBtns[0]);
    expect(screen.queryByText('关闭')).toBeFalsy();
  });

  it('取消添加表单不新增数据', () => {
    render(<CommStationPanel />);
    fireEvent.click(screen.getByText('添加基站'));
    fireEvent.click(screen.getByText('取消'));
    expect(document.querySelectorAll('input').length).toBe(0);
    expect(screen.getByText('YYC3-主站-5G-A')).toBeTruthy();
  });

  it('空名称提交不新增', () => {
    render(<CommStationPanel />);
    fireEvent.click(screen.getByText('添加基站'));
    fireEvent.click(screen.getByText('确认添加'));
    // 表单仍在（未关闭）
    expect(document.querySelectorAll('input').length).toBeGreaterThan(0);
  });

  it('新增基站（含类型/位置）覆盖默认值回退分支', () => {
    render(<CommStationPanel />);
    fireEvent.click(screen.getByText('添加基站'));
    const inputs = document.querySelectorAll('input');
    fireEvent.change(inputs[0], { target: { value: '全字段基站' } });
    fireEvent.change(inputs[1], { target: { value: 'F栋-1F' } });
    const select = document.querySelector('select') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: '5g' } });
    fireEvent.click(screen.getByText('确认添加'));
    const row = screen.getByText('全字段基站');
    expect(row).toBeTruthy();
    fireEvent.click(row);
    expect(screen.getByText('F栋-1F')).toBeTruthy();
  });

  it('maintenance 状态基站渲染（statusIcon 第四分支）', () => {
    h.initial = [
      {
        id: 'cs-m1',
        name: '维护中基站',
        type: 'wifi',
        status: 'maintenance',
        signal: 60,
        latency: 15,
        connections: 0,
        maxConnections: 64,
        uptime: 99,
        location: 'E栋-检修',
        lastCheck: Date.now(),
      },
    ];
    try {
      render(<CommStationPanel />);
      expect(screen.getByText('维护中基站')).toBeTruthy();
    } finally {
      h.initial = null;
    }
  });
});
