/**
 * @file: host-file-manager.test.tsx
 * @description: HostFileManager 集成测 — 打开目录/统计条/文件浏览操作（新建·重命名·删除·下载）/编辑器脏态与 Ctrl+S/版本历史/最近文件/搜索（内存 FS 句柄）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ops],[host-file-manager],[integration],[fs-access-api],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from './rtl';
import { toast } from 'sonner';
import { useFSSlice } from '@yyc3-deepstack/store/fs-slice';

// CodeMirror 桩（保留 getLanguageLabel 真实实现）
vi.mock('@yyc3-deepstack/ide/code-editor', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@yyc3-deepstack/ide/code-editor')>();
  return {
    getLanguageLabel: actual.getLanguageLabel,
    CodeEditor: (props: { value: string; onChange: (v: string) => void; filename: string; onSave?: () => void }) => (
      <textarea
        aria-label={`code-editor-${props.filename}`}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 's') {
            e.preventDefault();
            props.onSave?.();
          }
        }}
      />
    ),
    SQLEditor: (props: { value: string; onChange: (v: string) => void }) => (
      <textarea aria-label="sql-editor" value={props.value} onChange={(e) => props.onChange(e.target.value)} />
    ),
  };
});

// ── 内存 FS 句柄 ──
interface MockNode { name: string; content?: string; size?: number; children?: MockNode[] }

function makeHandles(node: MockNode): FileSystemDirectoryHandle {
  const children = node.children ?? [];
  const dir = {
    kind: 'directory' as const,
    name: node.name,
    async * entries() {
      for (const c of children) {
        yield [c.name, c.children ? makeHandles(c) : makeFile(c)] as const;
      }
    },
    async getDirectoryHandle(name: string) {
      const f = children.find((c) => c.name === name && c.children);
      if (!f) { throw new Error('NotFoundError'); }
      return makeHandles(f);
    },
    async getFileHandle(name: string, opts?: { create?: boolean }) {
      let f = children.find((c) => c.name === name && !c.children);
      if (!f && opts?.create) { f = { name, content: '' }; children.push(f); }
      if (!f) { throw new Error('NotFoundError'); }
      return makeFile(f);
    },
    async removeEntry(name: string) {
      const idx = children.findIndex((c) => c.name === name);
      if (idx < 0) { throw new Error('NotFoundError'); }
      children.splice(idx, 1);
    },
  };
  return dir as unknown as FileSystemDirectoryHandle;
}

function makeFile(node: MockNode) {
  return {
    kind: 'file' as const,
    name: node.name,
    getFile: async () => ({
      size: node.size ?? (node.content?.length ?? 0),
      lastModified: 1700000000000,
      type: '',
      text: async () => node.content ?? '',
      arrayBuffer: async () => new TextEncoder().encode(node.content ?? '').buffer,
    }),
    createWritable: async () => {
      const w = { chunks: [] as string[], write(c: string) { this.chunks.push(c); }, close: () => { node.content = w.chunks.join(''); } };
      return w;
    },
  };
}

const TREE: MockNode = {
  name: 'project',
  children: [
    { name: 'zeta.ts', content: 'const a = 1;' },
    { name: 'notes.md', content: '# notes' },
    { name: 'src', children: [{ name: 'util.ts', content: 'const b = 2;' }] },
  ],
};

import { HostFileManager } from '../HostFileManager';

beforeEach(() => {
  cleanup();
  localStorage.clear();
  useFSSlice.setState({ fileTree: null, fileContents: {}, recentFiles: [] });
  Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:x'), configurable: true, writable: true });
  Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true, writable: true });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  const picker = vi.fn(async () => makeHandles(JSON.parse(JSON.stringify(TREE))));
  Object.defineProperty(window, 'showDirectoryPicker', { value: picker, configurable: true, writable: true });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete (window as unknown as Record<string, unknown>).showDirectoryPicker;
  delete (URL as unknown as Record<string, unknown>).createObjectURL;
  delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
});

async function openDir() {
  render(<HostFileManager />);
  // 未打开提示
  expect(screen.getByText(/点击“打开目录”选择宿主机文件夹/)).toBeTruthy();
  fireEvent.click(screen.getByText('打开目录'));
  await waitFor(() => {
    expect(screen.getByText('zeta.ts')).toBeTruthy();
  });
}

describe('HostFileManager 集成', () => {
  it('打开目录后：头部统计/面包屑/文件列表（目录优先）/Tab 计数', async () => {
    const { container } = render(<HostFileManager />);
    fireEvent.click(screen.getByText('打开目录'));
    await waitFor(() => {
      expect(screen.getByText('zeta.ts')).toBeTruthy();
    });
    // 统计条
    expect(container.textContent).toContain('文件数');
    expect(container.textContent).toContain('总大小');
    // 目录在前
    const listText = container.textContent!;
    expect(listText.indexOf('src')).toBeLessThan(listText.indexOf('zeta.ts'));
    // 标题栏 rootName + 统计
    expect(container.textContent).toContain('File System Access API · 真实读写 · project');
  });

  it('新建文件/新建目录对话框（Enter 创建、Escape 关闭）', async () => {
    const successSpy = vi.spyOn(toast, 'success');
    await openDir();
    fireEvent.click(screen.getByTitle('新建文件'));
    const input = screen.getByPlaceholderText('新文件名...');
    fireEvent.change(input, { target: { value: 'created.ts' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => {
      expect(screen.getByText('created.ts')).toBeTruthy();
    });
    expect(successSpy).toHaveBeenCalledWith('已创建: created.ts');

    fireEvent.click(screen.getByTitle('新建目录'));
    const dirInput = screen.getByPlaceholderText('新目录名...');
    fireEvent.change(dirInput, { target: { value: 'assets' } });
    fireEvent.keyDown(dirInput, { key: 'Escape' });
    expect(screen.queryByPlaceholderText('新目录名...')).toBeNull();
    expect(screen.queryByText('assets')).toBeNull();
  });

  it('重命名（Enter 提交）与两步删除', async () => {
    const successSpy = vi.spyOn(toast, 'success');
    await openDir();
    // 重命名 zeta.ts（多文件行均有同名按钮 → 限定在目标行内）
    const zetaRow = screen.getByText('zeta.ts').closest('div.group')!;
    fireEvent.click(zetaRow.querySelector('[title="重命名"]')!);
    const renameInput = screen.getByDisplayValue('zeta.ts');
    fireEvent.change(renameInput, { target: { value: 'renamed.ts' } });
    fireEvent.keyDown(renameInput, { key: 'Enter' });
    await waitFor(() => {
      expect(screen.getByText('renamed.ts')).toBeTruthy();
    });
    expect(successSpy).toHaveBeenCalledWith('已重命名: zeta.ts → renamed.ts');

    // 两步删除
    const renamedRow = screen.getByText('renamed.ts').closest('div.group')!;
    fireEvent.click(renamedRow.querySelector('[title="删除"]')!);
    fireEvent.click(screen.getByText('确认'));
    await waitFor(() => {
      expect(screen.queryByText('renamed.ts')).toBeNull();
    });
    expect(successSpy).toHaveBeenCalledWith('已删除: renamed.ts');
  });

  it('点击文件进入编辑器：脏态徽标 + Ctrl+S 保存 + 版本历史 Tab', async () => {
    const successSpy = vi.spyOn(toast, 'success');
    const { container } = render(<HostFileManager />);
    fireEvent.click(screen.getByText('打开目录'));
    await waitFor(() => { expect(screen.getByText('zeta.ts')).toBeTruthy(); });

    fireEvent.click(screen.getByText('zeta.ts'));
    // 自动切到编辑器 Tab
    expect(screen.getByLabelText('code-editor-zeta.ts')).toBeTruthy();
    expect(container.textContent).toContain('TypeScript'); // getLanguageLabel

    // 编辑 → 未保存徽标 + 保存按钮可用
    fireEvent.change(screen.getByLabelText('code-editor-zeta.ts'), { target: { value: 'const a = 2;' } });
    expect(container.textContent).toContain('未保存');
    const saveBtn = screen.getByText('保存').closest('button')!;
    expect(saveBtn.disabled).toBe(false);

    // Ctrl+S 快捷键保存
    fireEvent.keyDown(window, { key: 's', ctrlKey: true });
    await act(async () => {});
    expect(successSpy).toHaveBeenCalledWith('已保存: zeta.ts');
    expect(container.textContent).not.toContain('未保存');

    // 版本历史 Tab：v1 快照
    fireEvent.click(screen.getByText('版本历史'));
    expect(container.textContent).toContain('zeta.ts · 版本历史');
    expect(container.textContent).toContain('1 个快照');
  });

  it('最近文件 Tab + 搜索（结果点击跳编辑器）+ 纯文本编辑器切换', async () => {
    const { container } = render(<HostFileManager />);
    fireEvent.click(screen.getByText('打开目录'));
    await waitFor(() => { expect(screen.getByText('zeta.ts')).toBeTruthy(); });

    // 打开文件 → 最近文件 +1
    fireEvent.click(screen.getByText('zeta.ts'));
    fireEvent.click(screen.getByText('最近文件'));
    expect(container.textContent).toContain('1 条记录');
    expect(container.textContent).toContain('zeta.ts');

    // 搜索
    fireEvent.click(screen.getByTitle('搜索文件 (Ctrl+F)'));
    fireEvent.change(screen.getByPlaceholderText('搜索文件名...'), { target: { value: 'util' } });
    await waitFor(() => {
      expect(screen.getByText('util.ts')).toBeTruthy();
    });
    // 点击搜索结果 → 编辑器打开 util.ts
    fireEvent.click(screen.getByText('util.ts'));
    expect(screen.getByLabelText('code-editor-util.ts')).toBeTruthy();

    // 纯文本编辑器切换（title 变为 切换到 CodeMirror）
    fireEvent.click(screen.getByTitle('切换到纯文本'));
    expect(container.querySelector('textarea:not([aria-label])')).toBeTruthy();
  });

  it('下载按钮触发 a[download]', async () => {
    await openDir();
    const zetaRow = screen.getByText('zeta.ts').closest('div.group')!;
    fireEvent.click(zetaRow.querySelector('[title="下载"]')!);
    await act(async () => {}); // 等待异步 getFile → Blob URL → click 链路
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled();
  });
});
