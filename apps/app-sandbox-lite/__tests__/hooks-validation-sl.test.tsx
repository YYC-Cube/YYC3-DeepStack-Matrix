// @vitest-environment jsdom
/**
 * hooks-validation-sl.test.tsx
 * ============================
 * useValidation 分支/语句覆盖深测 (sl = sandbox-lite)
 *
 * 覆盖范围:
 * - validateUrl: 空值 / 无效格式 / 非法协议 (ftp:, javascript:) / 合法 http/https/ws/wss
 * - validateApiKey: 空值 / 过短 / 含空格 / 合法
 * - validatePort: 字符串 NaN / 越界 / 合法 / 数字输入
 * - validateIp: 空值 / 格式错 / 段越界 / CIDR / 多行
 * - validateModelName: 空值 / 超长 / 非法字符 / 合法
 * - validateRange: NaN / min / max / 区间内 / 字符串数字
 * - validateFields: 全部 rule 类型 (required/url/apiKey/port/ip/modelName/range/
 *   minLength/maxLength/pattern/custom) + 自定义 message 优先 + 每字段只报第一个错误
 * - useValidation hook: validateField 增删错误 / validateAll / clearError / clearAll / hasErrors
 */
import { describe, it, expect, afterEach } from "vitest";
import { renderHook, act, cleanup } from "@testing-library/react";

import {
  validateUrl,
  validateApiKey,
  validatePort,
  validateIp,
  validateModelName,
  validateRange,
  validateFields,
  useValidation,
  type ValidationRule,
} from "../hooks/useValidation";

afterEach(() => {
  cleanup();
});

// ============================================================
//  纯函数: validateUrl
// ============================================================

describe("validateUrl", () => {
  it("空值返回 null (由 required 规则处理)", () => {
    expect(validateUrl("")).toBeNull();
  });

  it("非法格式返回错误", () => {
    expect(validateUrl("not-a-url")).toBe("URL 格式无效");
    expect(validateUrl("http://")).toBe("URL 格式无效");
  });

  it("非 http/https/ws/wss 协议返回错误", () => {
    expect(validateUrl("ftp://example.com")).toBe("URL 协议必须为 http/https/ws/wss");
    expect(validateUrl("javascript:alert(1)")).toBe("URL 协议必须为 http/https/ws/wss");
  });

  it("四种合法协议返回 null", () => {
    expect(validateUrl("http://localhost:11434")).toBeNull();
    expect(validateUrl("https://api.deepseek.com/v1")).toBeNull();
    expect(validateUrl("ws://localhost:3113/ws")).toBeNull();
    expect(validateUrl("wss://example.com")).toBeNull();
  });
});

// ============================================================
//  纯函数: validateApiKey
// ============================================================

describe("validateApiKey", () => {
  it("空值返回 null", () => {
    expect(validateApiKey("")).toBeNull();
  });

  it("长度不足 8 位返回错误", () => {
    expect(validateApiKey("abc")).toBe("API Key 长度不足 (最少 8 位)");
    expect(validateApiKey("1234567")).toBe("API Key 长度不足 (最少 8 位)");
  });

  it("包含空格返回错误 (首尾/中间)", () => {
    expect(validateApiKey(" abc def ")).toBe("API Key 不应包含空格");
    expect(validateApiKey("abcdef gh")).toBe("API Key 不应包含空格");
  });

  it("合法 key 返回 null", () => {
    expect(validateApiKey("sk-1234567890abcdef")).toBeNull();
    expect(validateApiKey("12345678")).toBeNull();
  });
});

// ============================================================
//  纯函数: validatePort
// ============================================================

describe("validatePort", () => {
  it("字符串非数字返回错误", () => {
    expect(validatePort("abc")).toBe("端口号必须为数字");
    expect(validatePort("")).toBe("端口号必须为数字");
  });

  it("越界返回错误 (<1 / >65535)", () => {
    expect(validatePort(0)).toBe("端口号范围 1-65535");
    expect(validatePort(-1)).toBe("端口号范围 1-65535");
    expect(validatePort(65536)).toBe("端口号范围 1-65535");
    expect(validatePort("70000")).toBe("端口号范围 1-65535");
  });

  it("合法端口返回 null (字符串与数字)", () => {
    expect(validatePort(1)).toBeNull();
    expect(validatePort(65535)).toBeNull();
    expect(validatePort("5432")).toBeNull();
  });
});

// ============================================================
//  纯函数: validateIp
// ============================================================

describe("validateIp", () => {
  it("空值返回 null", () => {
    expect(validateIp("")).toBeNull();
  });

  it("非法 IP 格式返回错误并包含原行", () => {
    expect(validateIp("999.abc")).toBe("无效 IP/CIDR: 999.abc");
    expect(validateIp("1.2.3")).toBe("无效 IP/CIDR: 1.2.3");
    expect(validateIp("192.168.1.1/999")).toBe("无效 IP/CIDR: 192.168.1.1/999");
  });

  it("IP 段超出 255 返回错误", () => {
    expect(validateIp("256.1.1.1")).toBe("IP 段超出范围: 256.1.1.1");
    expect(validateIp("10.0.0.999")).toBe("IP 段超出范围: 10.0.0.999");
  });

  it("合法 IPv4 与 CIDR 返回 null", () => {
    expect(validateIp("192.168.1.1")).toBeNull();
    expect(validateIp("10.0.0.0/8")).toBeNull();
  });

  it("多行逐行校验: 空行跳过, 坏行报错", () => {
    expect(validateIp("10.0.0.1\n\n172.16.0.0/12")).toBeNull();
    const err = validateIp("10.0.0.1\nnot-an-ip");
    expect(err).toBe("无效 IP/CIDR: not-an-ip");
  });
});

// ============================================================
//  纯函数: validateModelName
// ============================================================

describe("validateModelName", () => {
  it("空值返回 null", () => {
    expect(validateModelName("")).toBeNull();
  });

  it("超过 128 字符返回错误", () => {
    expect(validateModelName("a".repeat(129))).toBe("模型名称过长 (最多 128 字符)");
    expect(validateModelName("a".repeat(128))).toBeNull();
  });

  it("包含非法字符返回错误", () => {
    for (const ch of ["<", ">", "{", "}", "|", "\\"]) {
      expect(validateModelName(`model${ch}x`)).toBe("模型名称包含非法字符");
    }
  });

  it("合法名称返回 null", () => {
    expect(validateModelName("glm-4-flash")).toBeNull();
    expect(validateModelName("qwen2.5:7b")).toBeNull();
  });
});

// ============================================================
//  纯函数: validateRange
// ============================================================

describe("validateRange", () => {
  it("字符串非数字返回错误", () => {
    expect(validateRange("abc")).toBe("必须为数字");
  });

  it("低于 min 返回错误", () => {
    expect(validateRange(0, 1, undefined)).toBe("不能小于 1");
    expect(validateRange("0.1", 0.5)).toBe("不能小于 0.5");
  });

  it("高于 max 返回错误", () => {
    expect(validateRange(2, undefined, 1)).toBe("不能大于 1");
    expect(validateRange("1.5", undefined, 1)).toBe("不能大于 1");
  });

  it("区间内返回 null (含边界)", () => {
    expect(validateRange(1, 1, 1)).toBeNull();
    expect(validateRange("0.7", 0, 2)).toBeNull();
    expect(validateRange(42)).toBeNull();
  });
});

// ============================================================
//  validateFields 批量校验器
// ============================================================

describe("validateFields", () => {
  it("全部通过 → valid=true, errors=[], errorMap={}", () => {
    const result = validateFields([
      { field: "name", label: "名称", value: "abc", rules: [{ type: "required" }] },
      { field: "port", label: "端口", value: "5432", rules: [{ type: "port" }] },
    ]);
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.errorMap).toEqual({});
  });

  it("required: 空串/纯空格报错, 数字 0 与字符串 '0' 不报错", () => {
    const err = validateFields([
      { field: "a", label: "A", value: "  ", rules: [{ type: "required" }] },
    ]);
    expect(err.valid).toBe(false);
    expect(err.errorMap.a).toBe("A 不能为空");

    const ok = validateFields([
      { field: "a", label: "A", value: 0, rules: [{ type: "required" }] },
    ]);
    expect(ok.valid).toBe(true);
  });

  it("required: 自定义 message 优先", () => {
    const err = validateFields([
      { field: "a", label: "A", value: "", rules: [{ type: "required", message: "必填!" }] },
    ]);
    expect(err.errorMap.a).toBe("必填!");
  });

  it("每个字段只报第一个命中的错误 (break 后续规则)", () => {
    const rules: ValidationRule[] = [
      {
        field: "url",
        label: "地址",
        value: "",
        rules: [{ type: "required" }, { type: "url" }],
      },
    ];
    const result = validateFields(rules);
    expect(result.errors).toHaveLength(1);
    expect(result.errorMap.url).toBe("地址 不能为空");
  });

  it("url 规则: 自定义 message 与默认 message 均可达", () => {
    const withCustom = validateFields([
      { field: "u", label: "U", value: "bad", rules: [{ type: "url", message: "自定义 URL 错误" }] },
    ]);
    expect(withCustom.errorMap.u).toBe("自定义 URL 错误");

    const withDefault = validateFields([
      { field: "u", label: "U", value: "bad", rules: [{ type: "url" }] },
    ]);
    expect(withDefault.errorMap.u).toBe("URL 格式无效");
  });

  it("apiKey 规则: 默认与自定义 message", () => {
    expect(
      validateFields([{ field: "k", label: "K", value: "abc", rules: [{ type: "apiKey" }] }]).errorMap.k,
    ).toBe("API Key 长度不足 (最少 8 位)");
    expect(
      validateFields([{ field: "k", label: "K", value: "abc", rules: [{ type: "apiKey", message: "M" }] }]).errorMap.k,
    ).toBe("M");
  });

  it("port 规则: 越界报错", () => {
    expect(
      validateFields([{ field: "p", label: "P", value: "99999", rules: [{ type: "port" }] }]).errorMap.p,
    ).toBe("端口号范围 1-65535");
  });

  it("ip 规则: 非法 IP 报错", () => {
    expect(
      validateFields([{ field: "i", label: "I", value: "1.2.3.999", rules: [{ type: "ip" }] }]).errorMap.i,
    ).toBe("IP 段超出范围: 1.2.3.999");
  });

  it("modelName 规则: 非法字符报错", () => {
    expect(
      validateFields([{ field: "m", label: "M", value: "a|b", rules: [{ type: "modelName" }] }]).errorMap.m,
    ).toBe("模型名称包含非法字符");
  });

  it("range 规则: 携带 min/max, 字符串值参与校验", () => {
    const err = validateFields([
      { field: "t", label: "温度", value: "3", rules: [{ type: "range", min: 0, max: 2 }] },
    ]);
    expect(err.errorMap.t).toBe("不能大于 2");
    expect(
      validateFields([{ field: "t", label: "温度", value: "0.7", rules: [{ type: "range", min: 0, max: 2 }] }]).valid,
    ).toBe(true);
  });

  it("minLength / maxLength 规则", () => {
    expect(
      validateFields([{ field: "s", label: "S", value: "ab", rules: [{ type: "minLength", min: 3 }] }]).errorMap.s,
    ).toBe("S 最少 3 字符");
    expect(
      validateFields([{ field: "s", label: "S", value: "abcd", rules: [{ type: "maxLength", max: 3 }] }]).errorMap.s,
    ).toBe("S 最多 3 字符");
    expect(
      validateFields([{ field: "s", label: "S", value: "abc", rules: [{ type: "minLength", min: 3 }, { type: "maxLength", max: 3 }] }]).valid,
    ).toBe(true);
  });

  it("pattern 规则: 命中/未命中 + 自定义 message", () => {
    expect(
      validateFields([{ field: "x", label: "X", value: "12a", rules: [{ type: "pattern", regex: /^\d+$/ }] }]).errorMap.x,
    ).toBe("X 格式不正确");
    expect(
      validateFields([{ field: "x", label: "X", value: "12", rules: [{ type: "pattern", regex: /^\d+$/ }] }]).valid,
    ).toBe(true);
    expect(
      validateFields([{ field: "x", label: "X", value: "12a", rules: [{ type: "pattern", regex: /^\d+$/, message: "仅数字" }] }]).errorMap.x,
    ).toBe("仅数字");
  });

  it("custom 规则: 使用 validate 回调结果", () => {
    const err = validateFields([
      { field: "c", label: "C", value: "bad", rules: [{ type: "custom", validate: (v) => (v === "bad" ? "禁用值" : null) }] },
    ]);
    expect(err.errorMap.c).toBe("禁用值");

    const ok = validateFields([
      { field: "c", label: "C", value: "good", rules: [{ type: "custom", validate: () => null }] },
    ]);
    expect(ok.valid).toBe(true);
  });

  it("null/undefined 值按空串处理", () => {
    const result = validateFields([
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      { field: "n", label: "N", value: null as any, rules: [{ type: "required" }] },
    ]);
    expect(result.valid).toBe(false);
    expect(result.errorMap.n).toBe("N 不能为空");
  });

  it("多字段聚合: errorMap 按字段索引, valid=false", () => {
    const result = validateFields([
      { field: "a", label: "A", value: "", rules: [{ type: "required" }] },
      { field: "b", label: "B", value: "ok", rules: [{ type: "required" }] },
      { field: "c", label: "C", value: "xyz", rules: [{ type: "port" }] },
    ]);
    expect(result.valid).toBe(false);
    expect(Object.keys(result.errorMap).sort()).toEqual(["a", "c"]);
    expect(result.errors).toHaveLength(2);
    expect(result.errors[0]).toEqual({ field: "a", label: "A", message: "A 不能为空" });
  });
});

// ============================================================
//  useValidation Hook
// ============================================================

describe("useValidation", () => {
  it("初始无错误, hasErrors=false", () => {
    const { result } = renderHook(() => useValidation());
    expect(result.current.errors).toEqual({});
    expect(result.current.hasErrors).toBe(false);
  });

  it("validateField 校验失败写入 error 并返回 false", () => {
    const { result } = renderHook(() => useValidation());
    let ok = true;
    act(() => {
      ok = result.current.validateField("port", "端口", "abc", [{ type: "port" }]);
    });
    expect(ok).toBe(false);
    expect(result.current.errors.port).toBe("端口号必须为数字");
    expect(result.current.hasErrors).toBe(true);
  });

  it("validateField 校验通过清除该字段已有错误并返回 true", () => {
    const { result } = renderHook(() => useValidation());
    act(() => {
      result.current.validateField("port", "端口", "abc", [{ type: "port" }]);
    });
    expect(result.current.errors.port).toBeTruthy();

    let ok = false;
    act(() => {
      ok = result.current.validateField("port", "端口", "3306", [{ type: "port" }]);
    });
    expect(ok).toBe(true);
    expect(result.current.errors).toEqual({});
    expect(result.current.hasErrors).toBe(false);
  });

  it("validateField 只影响目标字段, 保留其他字段错误", () => {
    const { result } = renderHook(() => useValidation());
    act(() => {
      result.current.validateField("a", "A", "", [{ type: "required" }]);
    });
    act(() => {
      result.current.validateField("b", "B", "", [{ type: "required" }]);
    });
    expect(Object.keys(result.current.errors).sort()).toEqual(["a", "b"]);

    act(() => {
      result.current.validateField("a", "A", "filled", [{ type: "required" }]);
    });
    expect(Object.keys(result.current.errors)).toEqual(["b"]);
  });

  it("validateAll 批量写入 errorMap 并返回整体结果", () => {
    const { result } = renderHook(() => useValidation());
    const rules: ValidationRule[] = [
      { field: "url", label: "地址", value: "bad", rules: [{ type: "url" }] },
      { field: "key", label: "Key", value: "sk-abcdefgh", rules: [{ type: "apiKey" }] },
    ];
    let ok = true;
    act(() => {
      ok = result.current.validateAll(rules);
    });
    expect(ok).toBe(false);
    expect(result.current.errors.url).toBe("URL 格式无效");
    expect(result.current.errors.key).toBeUndefined();

    const okRules: ValidationRule[] = [
      { field: "url", label: "地址", value: "https://x.com", rules: [{ type: "url" }] },
    ];
    act(() => {
      ok = result.current.validateAll(okRules);
    });
    expect(ok).toBe(true);
    expect(result.current.errors).toEqual({});
  });

  it("clearError 清除单个字段, clearAll 清除全部", () => {
    const { result } = renderHook(() => useValidation());
    act(() => {
      result.current.validateAll([
        { field: "a", label: "A", value: "", rules: [{ type: "required" }] },
        { field: "b", label: "B", value: "", rules: [{ type: "required" }] },
      ]);
    });
    act(() => {
      result.current.clearError("a");
    });
    expect(Object.keys(result.current.errors)).toEqual(["b"]);
    act(() => {
      result.current.clearAll();
    });
    expect(result.current.errors).toEqual({});
    expect(result.current.hasErrors).toBe(false);
  });
});
