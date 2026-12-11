// @vitest-environment jsdom
/**
 * wave2-theme-color-sl.test.tsx
 * ==============================
 * ColorPicker + color-utils 第二波覆盖深测
 *
 * ColorPicker:
 * - 初值渲染 (HEX 输入 / 色块 / OKLch 显示)
 * - HEX 输入: 非法字符过滤 / blur 提交 / Enter 提交 / 短值补零
 * - SV 面板拾色 (含拖拽 mousemove) / Hue 条拾色
 * - RGB 通道输入 (clamp 0-255 / 非数字)
 * - 外部 value 变化同步
 * - canvas 2d context 用桩替换以覆盖绘制分支
 *
 * color-utils:
 * - hexToRgb / rgbToHex (含 clamp/round)
 * - hexToOklch / oklchToHex 往返 / formatOklch / parseOklchString
 * - hsvToRgb 六个色相扇区 / rgbToHsv 分支
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import React from "react";

import {
  hexToRgb, rgbToHex, hexToOklch, oklchToHex, formatOklch, parseOklchString,
  hsvToRgb, rgbToHsv,
} from "../components/theme/color-utils";
import { ColorPicker } from "../components/theme/ColorPicker";

/* ── canvas 2d 桩 ── */
function makeCtx() {
  return {
    fillStyle: "",
    fillRect: vi.fn(),
    createLinearGradient: vi.fn(() => ({
      addColorStop: vi.fn(),
    })),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  const ctx = makeCtx();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  // jsdom getBoundingClientRect 全 0 → SV/Hue 拾取需要可控矩形
  vi.spyOn(HTMLCanvasElement.prototype, "getBoundingClientRect").mockReturnValue({
    x: 0, y: 0, top: 0, left: 0, right: 260, bottom: 174,
    width: 260, height: 174,
    toJSON: () => ({}),
  } as DOMRect);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/* ============================================================ */

describe("color-utils — HEX ↔ RGB", () => {
  it("hexToRgb 基本解析与 # 前缀", () => {
    expect(hexToRgb("#ff8800")).toEqual([255, 136, 0]);
    expect(hexToRgb("00ff88")).toEqual([0, 255, 136]);
    expect(hexToRgb("#000000")).toEqual([0, 0, 0]);
  });

  it("hexToRgb 非法输入 → NaN 位取 0 (parseInt NaN || 0)", () => {
    expect(hexToRgb("#zzzzzz")).toEqual([0, 0, 0]);
    expect(hexToRgb("")).toEqual([0, 0, 0]);
    expect(hexToRgb("#f")).toEqual([15, 0, 0]); // substring 越界 → "" → 0
  });

  it("rgbToHex clamp + round + 补零", () => {
    expect(rgbToHex(255, 136, 0)).toBe("#ff8800");
    expect(rgbToHex(300, -20, 12.4)).toBe("#ff000c"); // clamp/round
    expect(rgbToHex(0, 0, 0)).toBe("#000000");
    expect(rgbToHex(16, 32, 64)).toBe("#102040");
  });
});

describe("color-utils — OKLch", () => {
  it("hexToOklch → formatOklch 格式化", () => {
    const c = hexToOklch("#ff0000");
    expect(c.L).toBeGreaterThan(0.5);
    expect(c.C).toBeGreaterThan(0.2);
    expect(c.h).toBeCloseTo(29, 0);
    expect(formatOklch(c)).toMatch(/^oklch\(\d+\.\d+% \d+\.\d{3} \d+\.\d\)$/);
  });

  it("oklchToHex 往返近似还原", () => {
    const original = "#22cc88";
    const c = hexToOklch(original);
    const back = oklchToHex(c.L, c.C, c.h);
    const c2 = hexToOklch(back);
    expect(c2.L).toBeCloseTo(c.L, 3);
    expect(c2.C).toBeCloseTo(c.C, 3);
    expect(c2.h).toBeCloseTo(c.h, 2);
  });

  it("oklchToHex 灰色 (C=0) 与极值", () => {
    expect(oklchToHex(0, 0, 0)).toBe("#000000");
    expect(oklchToHex(1, 0, 90)).toBe("#ffffff");
  });

  it("parseOklchString: 合法 / 百分比亮度 / 非法", () => {
    expect(parseOklchString("oklch(64.3% 0.21 29.2)")).toEqual({
      L: 0.643, C: 0.21, h: 29.2,
    });
    expect(parseOklchString("oklch(0.643 0.21 29.2)")).toEqual({
      L: 0.643, C: 0.21, h: 29.2,
    });
    expect(parseOklchString("OKLCH( 50% 0.1 180 )")).toEqual({
      L: 0.5, C: 0.1, h: 180,
    });
    expect(parseOklchString("rgb(1,2,3)")).toBeNull();
    expect(parseOklchString("")).toBeNull();
  });
});

describe("color-utils — HSV ↔ RGB", () => {
  it("hsvToRgb 六个扇区主色", () => {
    expect(hsvToRgb(0, 1, 1)).toEqual([255, 0, 0]);
    expect(hsvToRgb(60, 1, 1)).toEqual([255, 255, 0]);
    expect(hsvToRgb(120, 1, 1)).toEqual([0, 255, 0]);
    expect(hsvToRgb(180, 1, 1)).toEqual([0, 255, 255]);
    expect(hsvToRgb(240, 1, 1)).toEqual([0, 0, 255]);
    expect(hsvToRgb(300, 1, 1)).toEqual([255, 0, 255]);
    expect(hsvToRgb(359, 1, 1)).toEqual([255, 0, 4]); // x = 1-|5.983%2-1| ≈ 0.0167 → 4
  });

  it("hsvToRgb 明度/饱和度中间值", () => {
    expect(hsvToRgb(0, 0.5, 1)).toEqual([255, 128, 128]);
    expect(hsvToRgb(0, 0, 1)).toEqual([255, 255, 255]);
    expect(hsvToRgb(120, 1, 0.5)).toEqual([0, 128, 0]);
  });

  it("rgbToHsv 各分支 (r/g/b max / 灰色 / 黑色)", () => {
    expect(rgbToHsv(255, 0, 0)).toEqual([0, 1, 1]);
    expect(rgbToHsv(0, 255, 0)).toEqual([120, 1, 1]);
    expect(rgbToHsv(0, 0, 255)).toEqual([240, 1, 1]);
    expect(rgbToHsv(255, 255, 0)).toEqual([60, 1, 1]);
    expect(rgbToHsv(0, 255, 255)).toEqual([180, 1, 1]);
    expect(rgbToHsv(255, 0, 255)).toEqual([300, 1, 1]);
    // r 为 max 但 g<b 分支 (hue 负数回绕)
    expect(rgbToHsv(255, 0, 128)[0]).toBeCloseTo(330, 0);
    const gray = rgbToHsv(128, 128, 128);
    expect(gray[0]).toBe(0);
    expect(gray[1]).toBe(0);
    expect(gray[2]).toBeCloseTo(0.502, 2); // 128/255
    expect(rgbToHsv(0, 0, 0)).toEqual([0, 0, 0]);
  });

  it("rgbToHsv ↔ hsvToRgb 往返", () => {
    const [h, s, v] = rgbToHsv(180, 60, 20);
    const [r, g, b] = hsvToRgb(h, s, v);
    expect([r, g, b]).toEqual([180, 60, 20]);
  });
});

/* ============================================================ */

describe("ColorPicker — 渲染", () => {
  it("初值: HEX 输入去 #, 色块背景, OKLch 显示", () => {
    render(<ColorPicker value="#ff8800" onChange={vi.fn()} />);
    const hexInputs = screen.getAllByDisplayValue("ff8800");
    expect(hexInputs.length).toBe(2); // 顶部输入 + Hex 格输入
    const swatch = document.querySelector("div[style*='rgb(255, 136, 0)']");
    expect(swatch).not.toBeNull();
    expect(screen.getByText(/oklch\(/)).toBeInTheDocument();
    // R/G/B 输入
    expect(screen.getByDisplayValue("255")).toBeInTheDocument();
    expect(screen.getByDisplayValue("136")).toBeInTheDocument();
    expect(screen.getByDisplayValue("0")).toBeInTheDocument();
  });

  it("渲染 R/G/B 标签与指针元素", () => {
    render(<ColorPicker value="#00ff88" onChange={vi.fn()} />);
    expect(screen.getByText("Hex")).toBeInTheDocument();
    expect(screen.getByText("R")).toBeInTheDocument();
    expect(screen.getByText("G")).toBeInTheDocument();
    expect(screen.getByText("B")).toBeInTheDocument();
  });
});

describe("ColorPicker — HEX 输入", () => {
  it("输入非法字符被过滤; 最多 6 位", () => {
    const onChange = vi.fn();
    render(<ColorPicker value="#ff8800" onChange={onChange} />);
    const input = screen.getAllByDisplayValue("ff8800")[0];
    fireEvent.change(input, { target: { value: "ab@#12ZZ" } });
    expect((input as HTMLInputElement).value).toBe("ab12"); // 非法字符被剥离, 截断 6 位
  });

  it("blur 提交: 短值补零 + onChange", () => {
    const onChange = vi.fn();
    render(<ColorPicker value="#ff8800" onChange={onChange} />);
    const input = screen.getAllByDisplayValue("ff8800")[0];
    fireEvent.change(input, { target: { value: "0f0" } });
    fireEvent.blur(input);
    expect(onChange).toHaveBeenCalledWith("#0f0000");
    expect(screen.getAllByDisplayValue("0f0000").length).toBe(2);
  });

  it("Enter 提交", () => {
    const onChange = vi.fn();
    render(<ColorPicker value="#ff8800" onChange={onChange} />);
    const input = screen.getAllByDisplayValue("ff8800")[1]; // Hex 格
    fireEvent.change(input, { target: { value: "123456" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith("#123456");
  });
});

describe("ColorPicker — SV 面板与 Hue 条", () => {
  it("SV mousedown 拾色 → onChange 按 HSV 映射", () => {
    const onChange = vi.fn();
    render(<ColorPicker value="#ff0000" onChange={onChange} />); // hue 0
    const canvases = document.querySelectorAll("canvas");
    const sv = canvases[0];
    // x=130/260=0.5 (s=0.5), y=0 (v=1)
    fireEvent.mouseDown(sv, { clientX: 130, clientY: 0 });
    expect(onChange).toHaveBeenCalledWith("#ff8080"); // hsvToRgb(0, .5, 1) = (255,128,128)
  });

  it("SV 拖拽 mousemove 持续拾色, mouseup 停止", () => {
    const onChange = vi.fn();
    render(<ColorPicker value="#ff0000" onChange={onChange} />);
    const sv = document.querySelectorAll("canvas")[0];
    fireEvent.mouseDown(sv, { clientX: 130, clientY: 87 }); // y 中点 → v=0.5
    fireEvent.mouseMove(window, { clientX: 26, clientY: 174 }); // s=0.1, v=0
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenLastCalledWith("#000000");
    fireEvent.mouseUp(window);
    fireEvent.mouseMove(window, { clientX: 0, clientY: 0 });
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("Hue mousedown → 色相变化", () => {
    const onChange = vi.fn();
    render(<ColorPicker value="#ff0000" onChange={onChange} />);
    const hue = document.querySelectorAll("canvas")[1];
    // x = 2/3 → hue 240
    fireEvent.mouseDown(hue, { clientX: 260 * (240 / 360), clientY: 8 });
    expect(onChange).toHaveBeenCalledWith("#0000ff");
  });

  it("Hue 拖拽 mousemove", () => {
    const onChange = vi.fn();
    render(<ColorPicker value="#00ff00" onChange={onChange} />);
    const hue = document.querySelectorAll("canvas")[1];
    fireEvent.mouseDown(hue, { clientX: 0, clientY: 8 }); // hue 0
    fireEvent.mouseMove(window, { clientX: 260, clientY: 8 }); // hue 360
    expect(onChange).toHaveBeenLastCalledWith("#ff0000"); // hue 360 落入 else 扇区 → 红
  });
});

describe("ColorPicker — RGB 通道", () => {
  it("修改 R 通道 → clamp 与 onChange", () => {
    const onChange = vi.fn();
    render(<ColorPicker value="#102030" onChange={onChange} />);
    const rInput = screen.getByDisplayValue("16");
    fireEvent.change(rInput, { target: { value: "200" } });
    expect(onChange).toHaveBeenCalledWith("#c82030");
    // 超上限 clamp 255
    fireEvent.change(rInput, { target: { value: "999" } });
    expect(onChange).toHaveBeenLastCalledWith("#ff2030");
    // 负数 clamp 0
    fireEvent.change(rInput, { target: { value: "-5" } });
    expect(onChange).toHaveBeenLastCalledWith("#002030");
    // 非数字 → 0
    fireEvent.change(rInput, { target: { value: "abc" } });
    expect(onChange).toHaveBeenLastCalledWith("#002030");
  });

  it("修改 G / B 通道", () => {
    const onChange = vi.fn();
    render(<ColorPicker value="#102030" onChange={onChange} />);
    fireEvent.change(screen.getByDisplayValue("32"), { target: { value: "255" } });
    expect(onChange).toHaveBeenLastCalledWith("#10ff30");
    fireEvent.change(screen.getByDisplayValue("48"), { target: { value: "128" } });
    // 此时 G 已是 255 → [16,255,128]
    expect(onChange).toHaveBeenLastCalledWith("#10ff80");
  });
});

describe("ColorPicker — 外部 value 同步", () => {
  it("value prop 变化 → 内部状态同步", () => {
    const onChange = vi.fn();
    const { rerender } = render(<ColorPicker value="#ff8800" onChange={onChange} />);
    rerender(<ColorPicker value="#00cc44" onChange={onChange} />);
    expect(screen.getAllByDisplayValue("00cc44").length).toBe(2);
    expect(screen.getByDisplayValue("0")).toBeInTheDocument(); // R=0
    expect(screen.getByDisplayValue("204")).toBeInTheDocument(); // G=204
    expect(screen.getByDisplayValue("68")).toBeInTheDocument(); // B=68
  });

  it("点击面板本体不冒泡 (stopPropagation)", () => {
    const onChange = vi.fn();
    const parentOnClick = vi.fn();
    render(
      // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
      <div onClick={parentOnClick}>
        <ColorPicker value="#ff8800" onChange={onChange} />
      </div>,
    );
    fireEvent.click(screen.getByText("Hex"));
    expect(parentOnClick).not.toHaveBeenCalled();
  });

  it("canvas getContext 返回 null → 绘制安全跳过", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const onChange = vi.fn();
    render(<ColorPicker value="#ff8800" onChange={onChange} />);
    expect(screen.getByText(/oklch\(/)).toBeInTheDocument();
  });
});
