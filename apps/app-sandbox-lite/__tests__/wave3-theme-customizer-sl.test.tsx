// @vitest-environment jsdom
/**
 * wave3-theme-customizer-sl.test.tsx
 * ===================================
 * 第三波深测: components/ThemeCustomizer + components/theme/ColorSwatch
 *
 * ThemeCustomizer:
 * - Header 重置按钮 (状态复位) / 保存主题按钮 (no-op)
 * - 品牌设置: 系统名称/标语输入; 背景上传 (FileReader → bgPreview + branding.backgroundUrl);
 *   背景清除按钮; 预览 backgroundImage
 * - 颜色区: 每个 ColorSwatch 打开 ColorPicker → 修改 HEX → setColor 更新 (覆盖全部颜色行)
 * - 环形/图表/侧边栏区颜色 (ring/chart1-6/sidebar*)
 * - 字体排版 3 个输入; 阴影 4 个滑杆 + 扩散颜色 + 圆角滑杆; 亮度滑杆 (OKLch 亮度调节)
 * - 预设下拉: 打开/搜索过滤/无匹配/应用预设/active 勾选; 预览区预设圆点与预设卡片
 * - 点击搜索输入 stopPropagation (不下拉关闭)
 * ColorSwatch:
 * - 渲染 label/OKLch/HEX; 点击开合; mousedown 外部关闭; onChange 接线
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, cleanup } from "@testing-library/react";
import React from "react";

import { ThemeCustomizer } from "../components/ThemeCustomizer";
import { ColorSwatch } from "../components/theme/ColorSwatch";
import { THEME_PRESETS, DEFAULT_COLORS } from "../components/theme/theme-presets";

/* ── canvas 2d 桩 (ColorPicker 内部绘制) ── */
function makeCtx() {
  return {
    fillStyle: "",
    fillRect: vi.fn(),
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  const ctx = makeCtx();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "getBoundingClientRect").mockReturnValue({
    x: 0, y: 0, top: 0, left: 0, right: 260, bottom: 174,
    width: 260, height: 174, toJSON: () => ({}),
  } as DOMRect);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** 点击带 label 的色块 → 打开内置 ColorPicker → 在该 swatch 容器内的 HEX 输入框输入并 blur 提交 */
async function changeSwatch(label: string, hex: string) {
  const swatchBtn = screen.getAllByText(label).find((el) => el.closest("button"))?.closest("button");
  expect(swatchBtn, `swatch ${label} 应存在`).toBeTruthy();
  const container = swatchBtn!.closest("div.relative")!;
  fireEvent.click(swatchBtn!);
  // picker 输入框 (maxLength=6 的 HEX 输入) — 限定在该 swatch 容器内
  const hexInput = Array.from(container.querySelectorAll<HTMLInputElement>("input")).find(
    (i) => i.maxLength <= 7,
  );
  expect(hexInput, `swatch ${label} picker 应打开`).toBeTruthy();
  await act(async () => {
    fireEvent.change(hexInput!, { target: { value: hex.replace("#", "") } });
    fireEvent.blur(hexInput!);
  });
}

/* ============================================================ */

describe("ColorSwatch", () => {
  it("渲染 label / OKLch / HEX 大写; 点击开关 picker", () => {
    const onChange = vi.fn();
    const { container } = render(<ColorSwatch label="主色" value="#ff8800" onChange={onChange} />);
    expect(screen.getByText("主色")).toBeInTheDocument();
    expect(screen.getByText("#FF8800")).toBeInTheDocument();
    expect(screen.getByText(/oklch\(/)).toBeInTheDocument();
    // 关闭态无 picker
    expect(container.querySelectorAll("canvas").length).toBe(0);
    fireEvent.click(screen.getByText("主色"));
    expect(document.querySelectorAll("canvas").length).toBe(2); // SV + Hue
    // 再点关闭
    fireEvent.click(screen.getByText("主色"));
    expect(document.querySelectorAll("canvas").length).toBe(0);
  });

  it("picker 内修改 HEX → onChange 透传", async () => {
    const onChange = vi.fn();
    render(<ColorSwatch label="次色" value="#ff8800" onChange={onChange} />);
    fireEvent.click(screen.getByText("次色"));
    const hexInput = Array.from(document.querySelectorAll<HTMLInputElement>("input")).find(
      (i) => i.value === "ff8800",
    )!;
    expect(hexInput).toBeTruthy();
    await act(async () => {
      fireEvent.change(hexInput, { target: { value: "00ff88" } });
      fireEvent.blur(hexInput);
    });
    expect(onChange).toHaveBeenCalledWith("#00ff88");
  });

  it("picker 打开时 mousedown 外部 → 关闭", () => {
    render(<ColorSwatch label="强调色" value="#112233" onChange={vi.fn()} />);
    fireEvent.click(screen.getByText("强调色"));
    expect(document.querySelectorAll("canvas").length).toBe(2);
    fireEvent.mouseDown(document.body);
    expect(document.querySelectorAll("canvas").length).toBe(0);
  });

  it("value 变化 → OKLch 显示更新", () => {
    const { rerender } = render(<ColorSwatch label="边框" value="#ff8800" onChange={vi.fn()} />);
    const before = screen.getByText(/oklch\(/).textContent;
    rerender(<ColorSwatch label="边框" value="#0000ff" onChange={vi.fn()} />);
    expect(screen.getByText(/oklch\(/).textContent).not.toBe(before);
  });
});

/* ============================================================ */

describe("ThemeCustomizer — 品牌与预设", () => {
  it("渲染标题 + 品牌设置默认值; 系统名称/标语输入联动预览", () => {
    render(<ThemeCustomizer />);
    expect(screen.getByText("主题自定义")).toBeInTheDocument();
    const systemInput = screen.getAllByDisplayValue(/CloudPivot Intelli-Matrix/)[0];
    fireEvent.change(systemInput, { target: { value: "YYC³ Test System" } });
    // 预览区同步
    expect(screen.getByText("YYC³ Test System")).toBeInTheDocument();
    const taglineInput = screen.getAllByDisplayValue("本地多端推理矩阵 · 数据看盘")[0];
    fireEvent.change(taglineInput, { target: { value: "新标语内容" } });
    expect(screen.getByText("新标语内容")).toBeInTheDocument();
  });

  it("背景上传: FileReader → 预览 + branding.backgroundUrl; 清除按钮", async () => {
    // jsdom FileReader readAsDataURL 异步派发 load → 驱动 onload 写入 bgPreview
    const loadSpy = vi.spyOn(FileReader.prototype, "readAsDataURL").mockImplementation(function (this: FileReader) {
      setTimeout(() => {
        Object.defineProperty(this, "result", { value: "data:image/png;base64,AAAA", writable: true });
        // onload 回调读取 ev.target?.result → target 指向 reader 本身
        this.onload?.({ target: this } as unknown as ProgressEvent<FileReader>);
      }, 0);
    });
    render(<ThemeCustomizer />);
    const fileInput = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    expect(fileInput).toBeTruthy();
    const file = new File(["fake-image"], "bg.png", { type: "image/png" });
    await act(async () => {
      fireEvent.change(fileInput, { target: { files: [file] } });
      await new Promise((r) => setTimeout(r, 5));
    });
    void loadSpy;
    expect(screen.getByAltText("bg")).toBeInTheDocument();
    expect(screen.getByAltText("bg").getAttribute("src")).toContain("data:image/png");
    // 预览清除 (X 图标按钮, 与「上传背景」按钮同容器)
    const bgBlock = screen.getByText("上传背景").closest("div")!;
    const clearBtn = Array.from(bgBlock.querySelectorAll("button")).find((b) => b.querySelector("svg.lucide-x"));
    expect(clearBtn, "清除按钮应存在").toBeTruthy();
    fireEvent.click(clearBtn!);
    expect(screen.queryByAltText("bg")).toBeNull();
    loadSpy.mockRestore();
  });

  it("无文件 (files 空) → 不触发预览", () => {
    render(<ThemeCustomizer />);
    const fileInput = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    fireEvent.change(fileInput, { target: { files: null } });
    expect(screen.queryByAltText("bg")).toBeNull();
  });

  it("预设下拉: 打开 → 搜索过滤 → 无匹配 → 应用预设 → active 标记; 点击搜索输入不冒泡关闭", () => {
    render(<ThemeCustomizer />);
    const trigger = screen.getByText(/预设系统/);
    fireEvent.click(trigger);
    // 下拉面板 (区别于底部常驻预设卡片)
    const dropdown = document.querySelector("div.absolute.z-50")!;
    expect(dropdown).toBeTruthy();
    for (const p of THEME_PRESETS) {
      expect(dropdown.textContent).toContain(p.nameEn);
    }
    // 搜索过滤
    const searchInput = document.querySelector<HTMLInputElement>('input[placeholder*="搜索设计系统"]')!;
    expect(searchInput).toBeTruthy();
    fireEvent.click(searchInput); // stopPropagation → 下拉不关闭
    fireEvent.change(searchInput, { target: { value: THEME_PRESETS[0].nameEn.toLowerCase() } });
    expect(dropdown.textContent).toContain(THEME_PRESETS[0].nameEn);
    expect(dropdown.textContent).not.toContain(THEME_PRESETS[1].nameEn);
    // 无匹配
    fireEvent.change(searchInput, { target: { value: "zzzz不存在" } });
    expect(dropdown.textContent).toContain("无匹配预设");
    // 清空并应用第二个预设
    fireEvent.change(searchInput, { target: { value: "" } });
    fireEvent.click(Array.from(dropdown.querySelectorAll("button")).find((b) => b.textContent!.includes(THEME_PRESETS[1].name))!);
    // 应用后下拉关闭, 当前预设名更新
    expect(document.querySelector("div.absolute.z-50")).toBeNull();
    expect(screen.getByText(`预设系统: ${THEME_PRESETS[1].name}`)).toBeInTheDocument();
  });

  it("预览区预设圆点 + 预设卡片点击应用", () => {
    render(<ThemeCustomizer />);
    // 顶部预览区圆点 (title=preset.name)
    const dot = screen.getAllByTitle(THEME_PRESETS[2].name)[0];
    fireEvent.click(dot);
    expect(screen.getAllByText(THEME_PRESETS[2].name).length).toBeGreaterThan(0);
    // 预设卡片 (底部 grid)
    const card = screen.getAllByText(THEME_PRESETS[3].name).pop()!;
    fireEvent.click(card);
    expect(screen.getByText(`预设系统: ${THEME_PRESETS[3].name}`)).toBeInTheDocument();
  });

  it("重置按钮恢复默认颜色", async () => {
    render(<ThemeCustomizer />);
    await changeSwatch("主色", "#ff0000");
    // 主前景色 input 值已变
    expect(document.body.textContent).toContain("#FF0000");
    fireEvent.click(screen.getByText("重置"));
    expect(screen.getAllByText(DEFAULT_COLORS.primary.toUpperCase()).length).toBeGreaterThan(0);
  });

  it("保存主题按钮可点击 (no-op)", () => {
    render(<ThemeCustomizer />);
    expect(() => fireEvent.click(screen.getByText("保存主题"))).not.toThrow();
  });
});

describe("ThemeCustomizer — 颜色 / 字体 / 阴影 / 亮度", () => {
  it("全部颜色行 swatch 均可通过 picker 修改 (setColor 各分支)", async () => {
    render(<ThemeCustomizer />);
    const rows: Array<[string, string]> = [
      ["主色", "#112233"], ["主前景色", "#223344"],
      ["次色", "#334455"], ["次前景色", "#445566"],
      ["强调色", "#556677"], ["强调色前景", "#667788"],
      ["背景色", "#778899"], ["前景色", "#8899aa"],
      ["卡片", "#99aabb"], ["卡片前景色", "#aabbcc"],
      ["弹窗", "#bbccdd"], ["弹窗前景色", "#ccddee"],
      ["柔和色", "#ddeeff"], ["柔和前景色", "#eeffaa"],
      ["破坏性", "#ffaabb"], ["破坏性前景色", "#bbccaa"],
      ["边框", "#ccddaa"], ["输入", "#ddaa99"],
    ];
    for (const [label, hex] of rows) {
      await changeSwatch(label, hex);
    }
    // 抽查 3 个已生效 (HEX 大写展示)
    expect(document.body.textContent).toContain("#112233");
    expect(document.body.textContent).toContain("#778899");
    expect(document.body.textContent).toContain("#ddaa99".toUpperCase());
  });

  it("环形/图表/侧边栏颜色行", async () => {
    render(<ThemeCustomizer />);
    fireEvent.click(screen.getByText("2. 环形区域 · 图表 / 侧边栏"));
    const rows: Array<[string, string]> = [
      ["环形 (Ring)", "#a1b2c3"],
      ["图表 1", "#b1c2d3"], ["图表 2", "#c2d3e4"], ["图表 3", "#d3e4f5"],
      ["图表 4", "#e4f5a6"], ["图表 5", "#f5a6b7"], ["图表 6", "#a6b7c8"],
      ["侧边栏", "#b7c8d9"], ["侧边栏前景色", "#c8d9ea"],
      ["侧边栏主色", "#d9eafb"], ["侧边栏主前景色", "#eafbac"],
      ["侧边栏强调色", "#fbacbd"], ["侧边栏强调色前景", "#acbdce"],
      ["侧边栏边框", "#bdceaf"], ["侧边栏环形元素", "#cdebfa"],
    ];
    for (const [label, hex] of rows) {
      await changeSwatch(label, hex);
    }
    expect(document.body.textContent).toContain("#A1B2C3");
    expect(document.body.textContent).toContain("#CDEBFA");
  });

  it("字体排版 3 输入联动预览", () => {
    render(<ThemeCustomizer />);
    fireEvent.click(screen.getByText("3. 字体排版 · 字体家族"));
    const inputs = screen.getAllByDisplayValue(/Rajdhani|Georgia|JetBrains/);
    fireEvent.change(inputs[0], { target: { value: "'MySans', sans-serif" } });
    expect(screen.getByText("Sans-Serif: 'MySans'")).toBeInTheDocument();
    fireEvent.change(inputs[1], { target: { value: "'MySerif', serif" } });
    expect(screen.getByText("Serif: 'MySerif'")).toBeInTheDocument();
    fireEvent.change(inputs[2], { target: { value: "'MyMono', monospace" } });
    expect(screen.getByText("Mono: 'MyMono'")).toBeInTheDocument();
  });

  it("圆角/阴影滑杆与扩散颜色; 亮度滑杆调整 OKLch", async () => {
    render(<ThemeCustomizer />);
    fireEvent.click(screen.getByText("4. 阴影 / 圆角 · 透明度"));
    fireEvent.click(screen.getByText("5. 主题色 OKLch · 亮度调节"));
    const ranges = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="range"]'));
    expect(ranges.length).toBe(6); // 圆角 + 4 阴影 + 亮度
    await act(async () => {
      fireEvent.change(ranges[0], { target: { value: "1.25" } }); // radius
      fireEvent.change(ranges[1], { target: { value: "5" } }); // offsetX
      fireEvent.change(ranges[2], { target: { value: "-3" } }); // offsetY
      fireEvent.change(ranges[3], { target: { value: "24" } }); // blur
      fireEvent.change(ranges[4], { target: { value: "2" } }); // spread
      fireEvent.change(ranges[5], { target: { value: "80" } }); // lightness
    });
    expect(screen.getByText("1.25rem")).toBeInTheDocument();
    expect(screen.getByText("5px")).toBeInTheDocument();
    expect(screen.getByText(/亮度: 80%/)).toBeInTheDocument();
    // 扩散颜色 swatch
    await changeSwatch("扩散颜色", "#123456");
    // 预览区实时呈现 radius
    expect(document.body.textContent).toContain("1.25rem");
  });
});
