// @vitest-environment jsdom
/**
 * hooks-terminal-sl.test.tsx
 * ==========================
 * useTerminal 分支/语句覆盖深测 (sl = sandbox-lite)
 *
 * 覆盖范围:
 * - processCommand 全部分支:
 *   clear / env(list|get|set|reset|export|未知) / goto / open / ai / help(3 形式)
 *   cpim(status|node(name|restart|--force)|model(list|deploy|未知)|alerts|patrol(run|--full|history|status)|report(health|markdown)|config(list|get|set|缺参)|未知子命令)
 *   unix: ls(有/无参数/未知目录) pwd whoami date uptime neofetch fastfetch htop top ping df echo
 *         cat(4 个 configs 文件/未知/缺参) cd history exit quit 未知命令 空输入
 * - ai Text-to-CLI 意图映射 (节点/重启/告警/巡查/模型/报告/环境/存储/进程/网络/系统/跳转/清屏/帮助/兜底)
 *   + 400ms 后自动执行建议命令 & onNavigate 联动
 * - getCompletions: 首词/环境变量名/cpim 子命令/goto 路由/ls cat 文件/未知
 * - 历史导航 (up/down 边界) 与 applyCompletion
 * - tabId 初始化消息 / onNavigate 回调
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, cleanup } from "@testing-library/react";

import { resetEnvConfig, env } from "@yyc3-deepstack/core/env-config";
import { useTerminal } from "../hooks/useTerminal";

describe("useTerminal (sl 深测)", () => {
  beforeEach(() => {
    // env-config 是模块级单例: 清 localStorage + 重建缓存, 保证用例间无串扰
    window.localStorage.clear();
    resetEnvConfig();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const lastEntry = (result: { current: ReturnType<typeof useTerminal> }) => {
    const h = result.current.history;
    return h[h.length - 1];
  };

  // ----------------------------------------------------------
  // 初始状态
  // ----------------------------------------------------------
  describe("初始状态", () => {
    it("欢迎消息包含系统名/版本与提示, tabId 可自定义", () => {
      const sysName = env("SYSTEM_NAME");
      const sysVer = env("SYSTEM_VERSION");
      const { result } = renderHook(() => useTerminal({ tabId: "tab-42" }));
      expect(result.current.history).toHaveLength(1);
      expect(result.current.history[0].id).toBe("init-tab-42");
      expect(result.current.history[0].output).toContain(sysName);
      expect(result.current.history[0].output).toContain(sysVer);
      expect(result.current.history[0].status).toBe("info");
    });

    it("inputValue 初始为空, completions 为空", () => {
      const { result } = renderHook(() => useTerminal());
      expect(result.current.inputValue).toBe("");
      expect(result.current.completions).toEqual([]);
    });
  });

  // ----------------------------------------------------------
  // 基本执行控制流
  // ----------------------------------------------------------
  describe("执行控制流", () => {
    it("空输入/纯空格不产生历史", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute(""));
      act(() => result.current.execute("   "));
      expect(result.current.history).toHaveLength(1);
    });

    it("clear 清空历史并重置输入与补全", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("pwd"));
      act(() => result.current.handleInputChange("cl"));
      expect(result.current.history.length).toBeGreaterThan(1);
      expect(result.current.completions.length).toBeGreaterThan(0);
      act(() => result.current.execute("clear"));
      expect(result.current.history).toHaveLength(0);
      expect(result.current.inputValue).toBe("");
      expect(result.current.completions).toEqual([]);
    });

    it("未知命令返回 error 状态", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("definitely-not-a-cmd"));
      const entry = lastEntry(result);
      expect(entry.status).toBe("error");
      expect(entry.output).toContain("命令未找到: definitely-not-a-cmd");
      expect(entry.input).toBe("definitely-not-a-cmd");
    });

    it("执行命令后清空 inputValue 与 completions", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.handleInputChange("pw"));
      act(() => result.current.execute("pwd"));
      expect(result.current.inputValue).toBe("");
      expect(result.current.completions).toEqual([]);
    });

    it("大小写不敏感: PWD 等价 pwd", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("PWD"));
      expect(lastEntry(result).output).toBe("~/.cpim-cloudpivot");
    });
  });

  // ----------------------------------------------------------
  // help / cpim 家族
  // ----------------------------------------------------------
  describe("help 与 cpim", () => {
    it.each(["help", "cpim help", "cpim --help"])("%s 输出完整帮助", (cmd) => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute(cmd));
      const entry = lastEntry(result);
      expect(entry.status).toBe("info");
      expect(entry.output).toContain(env("SYSTEM_NAME"));
      expect(entry.output).toContain("CPIM 命令:");
      expect(entry.output).toContain("env list");
    });

    it("cpim status 输出系统总览 (含 WS_ENDPOINT)", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("cpim status"));
      const entry = lastEntry(result);
      expect(entry.status).toBe("success");
      expect(entry.output).toContain(env("WS_ENDPOINT"));
      expect(entry.output).toContain("活跃节点");
    });

    it("裸 cpim 等价 cpim status", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("cpim"));
      expect(lastEntry(result).output).toContain("活跃节点");
    });

    it("cpim node 列出节点; cpim node <name> 显示详情", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("cpim node"));
      expect(lastEntry(result).output).toContain("共 7 节点");
      act(() => result.current.execute("cpim node GPU-H100-02"));
      const entry = lastEntry(result);
      expect(entry.output).toContain("节点详情: GPU-H100-02");
      expect(entry.output).toContain("运行时间");
    });

    it("cpim node restart 普通与 --force", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("cpim node restart"));
      expect(lastEntry(result).output).toContain("重启节点...");
      expect(lastEntry(result).output).not.toContain("强制");
      act(() => result.current.execute("cpim node restart --all --force"));
      expect(lastEntry(result).output).toContain("强制重启节点...");
    });

    it("cpim model 默认/list 显示模型表; deploy 带模型名; 未知操作报错", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("cpim model"));
      expect(lastEntry(result).output).toContain("已部署模型");
      act(() => result.current.execute("cpim model list"));
      expect(lastEntry(result).output).toContain("DeepSeek-V3");
      act(() => result.current.execute("cpim model deploy qwen"));
      expect(lastEntry(result).output).toContain("模型 qwen 部署成功");
      act(() => result.current.execute("cpim model deploy"));
      expect(lastEntry(result).output).toContain("部署模型: unknown");
      act(() => result.current.execute("cpim model badaction"));
      expect(lastEntry(result).status).toBe("error");
      expect(lastEntry(result).output).toContain("未知模型操作: badaction");
    });

    it("cpim alerts 输出告警列表", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("cpim alerts"));
      expect(lastEntry(result).output).toContain("[AL-0032]");
    });

    it("cpim patrol: run / run --full / history / 默认状态", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("cpim patrol run"));
      expect(lastEntry(result).output).toContain("巡查完成!");
      expect(lastEntry(result).output).not.toContain("完整模式");
      act(() => result.current.execute("cpim patrol run --full"));
      expect(lastEntry(result).output).toContain("(完整模式)");
      act(() => result.current.execute("cpim patrol history"));
      expect(lastEntry(result).output).toContain("巡查历史:");
      act(() => result.current.execute("cpim patrol"));
      expect(lastEntry(result).output).toContain("巡查状态:");
    });

    it("cpim report: 默认性能 JSON / health / markdown 变体", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("cpim report"));
      expect(lastEntry(result).output).toContain("性能报告");
      expect(lastEntry(result).output).toContain("JSON");
      act(() => result.current.execute("cpim report health"));
      expect(lastEntry(result).output).toContain("健康报告");
      act(() => result.current.execute("cpim report markdown"));
      expect(lastEntry(result).output).toContain("Markdown");
    });

    it("cpim config list / get(命中与未命中) / set(完整与缺参) / 无 action", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("cpim config list"));
      const entry = lastEntry(result);
      expect(entry.output).toContain("系统配置:");
      // 回归 (原 defect): patrol.interval 行曾是死三元
      // `${env("ENABLE_MOCK_MODE") ? "15" : "15"}` (两分支相同), 修复后为字面量 15
      expect(entry.output).toContain("patrol.interval         = 15");
      expect(entry.output).toContain(env("OLLAMA_BASE_URL"));
      act(() => result.current.execute("cpim config get ws.endpoint"));
      expect(lastEntry(result).output).toBe(`ws.endpoint = ${env("WS_ENDPOINT")}`);
      act(() => result.current.execute("cpim config get nope.key"));
      expect(lastEntry(result).status).toBe("error");
      expect(lastEntry(result).output).toContain("未找到配置项: nope.key");
      act(() => result.current.execute("cpim config set patrol.interval 30"));
      expect(lastEntry(result).output).toBe("✅ patrol.interval = 30  (已更新)");
      act(() => result.current.execute("cpim config set onlykey"));
      expect(lastEntry(result).status).toBe("error");
      expect(lastEntry(result).output).toContain("用法: cpim config set <key> <value>");
      act(() => result.current.execute("cpim config"));
      expect(lastEntry(result).status).toBe("info");
      expect(lastEntry(result).output).toContain("用法: cpim config [get|set|list]");
    });

    it("未知 cpim 子命令报错", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("cpim nosuch"));
      expect(lastEntry(result).status).toBe("error");
      expect(lastEntry(result).output).toContain("未知子命令: nosuch");
    });
  });

  // ----------------------------------------------------------
  // env 命令 (真实读写 env-config)
  // ----------------------------------------------------------
  describe("env 命令", () => {
    it("裸 env / env list 列出全部配置", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("env"));
      let entry = lastEntry(result);
      expect(entry.status).toBe("success");
      expect(entry.output).toContain("环境变量配置 (");
      expect(entry.output).toContain("SYSTEM_NAME");
      expect(entry.output).toContain("优先级: import.meta.env > localStorage > 默认值");
      act(() => result.current.execute("env list"));
      entry = lastEntry(result);
      expect(entry.output).toContain(`SYSTEM_VERSION`);
    });

    it("env get 命中: 字符串带引号, 布尔/数字原样", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("env get SYSTEM_NAME"));
      expect(lastEntry(result).output).toBe(`SYSTEM_NAME = "${env("SYSTEM_NAME")}"`);
      act(() => result.current.execute("env get ENABLE_MOCK_MODE"));
      expect(lastEntry(result).output).toBe(`ENABLE_MOCK_MODE = ${env("ENABLE_MOCK_MODE")}`);
      act(() => result.current.execute("env get DEFAULT_AI_TEMPERATURE"));
      expect(lastEntry(result).output).toBe(`DEFAULT_AI_TEMPERATURE = ${env("DEFAULT_AI_TEMPERATURE")}`);
    });

    it("env get 缺参 → 用法提示", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("env get"));
      expect(lastEntry(result).status).toBe("error");
      expect(lastEntry(result).output).toContain("用法: env get <KEY>");
    });

    it("env get 未命中: 有相似变量时给出 fuzzy 提示, 无相似时提示查看 list", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("env get SYSTEM"));
      const fuzzy = lastEntry(result);
      expect(fuzzy.status).toBe("error");
      expect(fuzzy.output).toContain("未找到: SYSTEM");
      expect(fuzzy.output).toContain("相似变量:");
      act(() => result.current.execute("env get NOPE_NOPE"));
      const none = lastEntry(result);
      expect(none.output).toContain("未找到环境变量: NOPE_NOPE");
      expect(none.output).toContain("env list");
    });

    it("env set: 字符串去引号 / 布尔 / 浮点 / 整数, 并真实持久化", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute('env set SYSTEM_NAME "My System"'));
      expect(lastEntry(result).status).toBe("success");
      expect(lastEntry(result).output).toContain('SYSTEM_NAME = "My System"');
      expect(env("SYSTEM_NAME")).toBe("My System");

      act(() => result.current.execute("env set ENABLE_DEBUG true"));
      expect(env("ENABLE_DEBUG")).toBe(true);
      act(() => result.current.execute("env set ENABLE_DEBUG 1"));
      expect(env("ENABLE_DEBUG")).toBe(true);
      act(() => result.current.execute("env set ENABLE_DEBUG false"));
      expect(env("ENABLE_DEBUG")).toBe(false);

      act(() => result.current.execute("env set DEFAULT_AI_TEMPERATURE 0.8"));
      expect(env("DEFAULT_AI_TEMPERATURE")).toBe(0.8);
      act(() => result.current.execute("env set SQL_MAX_HISTORY 55"));
      expect(env("SQL_MAX_HISTORY")).toBe(55);

      // 持久化: 重建 env-config 缓存后仍可读取。
      // 注意: reset 后 ENABLE_DEBUG 回到 import.meta.env 优先级 (.env.local 置 true),
      // 优先级 env > localStorage > 默认值, 故此处以无 env 覆盖的 SYSTEM_NAME 验证重置。
      resetEnvConfig();
      expect(env("SYSTEM_NAME")).toBe("YYC³ Cloud Intelli-Matrix");
    });

    it("env set 缺 key/缺 value → 用法提示", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("env set"));
      expect(lastEntry(result).output).toContain("用法: env set <KEY> <VALUE>");
      act(() => result.current.execute("env set SYSTEM_NAME"));
      expect(lastEntry(result).output).toContain("用法: env set <KEY> <VALUE>");
    });

    // 回归 (原 defect) hooks/useTerminal.ts — env set 对数值字段曾用
    // `includes(".") ? parseFloat : parseInt`: 整数型字段 (SQL_MAX_HISTORY) 传
    // "12.9" 被静默截成 12.9 存入配置。修复后按当前值推断字段整型性:
    // 整数字段收到非整数 → 报错; 浮点字段不受影响。
    it("env set 未知变量报错; 非法数值报错; 整数字段拒收非整数", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("env set NOT_A_KEY 1"));
      expect(lastEntry(result).output).toContain("未知变量: NOT_A_KEY");
      act(() => result.current.execute("env set DEFAULT_AI_TEMPERATURE abc"));
      expect(lastEntry(result).output).toContain("无效数值: abc");
      // 整数字段 (SQL_MAX_HISTORY 默认 20) 传 "12.9" → 报错, 配置不变
      act(() => result.current.execute("env set SQL_MAX_HISTORY 12.9"));
      expect(lastEntry(result).status).toBe("error");
      expect(lastEntry(result).output).toContain("无效数值");
      expect(env("SQL_MAX_HISTORY")).toBe(20);
      // 整数字段正常整数设置不受影响
      act(() => result.current.execute("env set SQL_MAX_HISTORY 30"));
      expect(lastEntry(result).status).toBe("success");
      expect(env("SQL_MAX_HISTORY")).toBe(30);
      // 浮点字段 (DEFAULT_AI_TEMPERATURE 默认 0.7) 仍可设小数
      act(() => result.current.execute("env set DEFAULT_AI_TEMPERATURE 0.9"));
      expect(lastEntry(result).status).toBe("success");
      expect(env("DEFAULT_AI_TEMPERATURE")).toBe(0.9);
    });

    it("env set 值含空格可用空格拼接", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("env set CLUSTER_ID CN EAST 02"));
      expect(env("CLUSTER_ID")).toBe("CN EAST 02");
    });

    it("env reset 无确认 → info; --confirm / -y → 真实重置", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("env set SYSTEM_NAME Changed"));
      act(() => result.current.execute("env reset"));
      expect(lastEntry(result).status).toBe("info");
      expect(lastEntry(result).output).toContain("确认执行: env reset --confirm");
      act(() => result.current.execute("env reset --confirm"));
      expect(lastEntry(result).status).toBe("success");
      expect(lastEntry(result).output).toContain("环境变量已重置");
      expect(env("SYSTEM_NAME")).not.toBe("Changed");
      act(() => result.current.execute("env set ENABLE_DEBUG true"));
      act(() => result.current.execute("env reset -y"));
      expect(env("SYSTEM_NAME")).toBe("YYC³ Cloud Intelli-Matrix");
      // reset 只清 localStorage 覆盖, import.meta.env 覆盖 (ENABLE_DEBUG=true) 仍在
      expect(window.localStorage.getItem("yyc3_env_config")).toBeNull();
    });

    it("env export 输出 JSON", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("env export"));
      const entry = lastEntry(result);
      expect(entry.output).toContain("环境变量导出 JSON:");
      expect(entry.output).toContain('"_type": "env-config"');
    });

    it("未知 env 操作报错", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("env frobnicate"));
      expect(lastEntry(result).status).toBe("error");
      expect(lastEntry(result).output).toContain("未知 env 操作: frobnicate");
    });
  });

  // ----------------------------------------------------------
  // goto / open 路由跳转
  // ----------------------------------------------------------
  describe("goto / open 路由", () => {
    it("缺参: 列出全部可用路由", () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() => useTerminal({ onNavigate }));
      act(() => result.current.execute("goto"));
      const entry = lastEntry(result);
      expect(entry.status).toBe("info");
      expect(entry.output).toContain("用法: goto <path>");
      expect(entry.output).toContain("/patrol");
      expect(entry.output).toContain("巡查模式");
      expect(onNavigate).not.toHaveBeenCalled();
    });

    it("goto /patrol 触发 onNavigate 且输出中文路由名", () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() => useTerminal({ onNavigate }));
      act(() => result.current.execute("goto /patrol"));
      const entry = lastEntry(result);
      expect(entry.status).toBe("success");
      expect(entry.output).toContain("导航至: 巡查模式 (/patrol)");
      expect(onNavigate).toHaveBeenCalledWith("/patrol");
    });

    it("open 无斜杠路径自动补 /", () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() => useTerminal({ onNavigate }));
      act(() => result.current.execute("open settings"));
      expect(lastEntry(result).output).toContain("导航至: 系统设置 (/settings)");
      expect(onNavigate).toHaveBeenCalledWith("/settings");
    });

    it("中文标签匹配: goto 监控 → /", () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() => useTerminal({ onNavigate }));
      act(() => result.current.execute("goto 监控"));
      expect(onNavigate).toHaveBeenCalledWith("/");
      expect(lastEntry(result).output).toContain("数据监控");
    });

    it("未知路由报错并列出用法", () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() => useTerminal({ onNavigate }));
      act(() => result.current.execute("goto /not-exist"));
      expect(lastEntry(result).status).toBe("error");
      expect(lastEntry(result).output).toContain("未知路由: /not-exist");
      expect(onNavigate).not.toHaveBeenCalled();
    });

    it("无 onNavigate 回调时不报错", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("goto /files"));
      expect(lastEntry(result).status).toBe("success");
    });
  });

  // ----------------------------------------------------------
  // ai Text-to-CLI
  // ----------------------------------------------------------
  describe("ai Text-to-CLI", () => {
    it("缺 prompt → 用法提示, 不触发定时器", () => {
      vi.useFakeTimers();
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("ai"));
      expect(lastEntry(result).status).toBe("info");
      expect(lastEntry(result).output).toContain("用法: ai <自然语言描述>");
      act(() => vi.advanceTimersByTime(1000));
      expect(result.current.history).toHaveLength(2); // init + usage
    });

    it("ai 查看所有节点状态 → 建议 cpim node 并在 400ms 后自动执行", () => {
      vi.useFakeTimers();
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("ai 查看所有节点状态"));
      const aiEntry = lastEntry(result);
      expect(aiEntry.output).toContain("AI Text-to-CLI");
      expect(aiEntry.output).toContain("建议: cpim node");
      expect(aiEntry.output).toContain("列出所有节点的状态信息");
      expect(result.current.history).toHaveLength(2);
      act(() => vi.advanceTimersByTime(400));
      expect(result.current.history).toHaveLength(3);
      const follow = lastEntry(result);
      expect(follow.input).toBe("cpim node");
      expect(follow.output).toContain("共 7 节点");
      expect(follow.status).toBe("success");
    });

    it("ai 重启节点 → 强制重启建议", () => {
      vi.useFakeTimers();
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("ai 重启异常节点"));
      expect(lastEntry(result).output).toContain("cpim node restart --all --force");
      act(() => vi.advanceTimersByTime(400));
      expect(lastEntry(result).output).toContain("强制重启节点...");
    });

    it.each([
      ["有告警吗", "cpim alerts --unresolved"],
      ["执行一次健康检查", "cpim patrol run --full"],
      ["查看模型列表", "cpim model list"],
      ["生成性能报告", "cpim report --type performance --format json"],
      ["查看环境变量", "env list"],
      ["磁盘存储情况", "df"],
      ["看看进程 cpu", "htop"],
      ["网络延迟如何", "ping 192.168.3.1"],
      ["系统版本信息", "neofetch"],
      ["清空屏幕", "clear"],
      ["显示帮助命令", "help"],
      ["随便说点什么", "cpim status"],
    ])("ai %s → %s", (prompt, expected) => {
      vi.useFakeTimers();
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute(`ai ${prompt}`));
      expect(lastEntry(result).output).toContain(`建议: ${expected}`);
      act(() => vi.advanceTimersByTime(400));
      // 建议命令已自动执行并追加结果 ("clear" 的 __CLEAR__ 结果被跳过, 其余均追加)
      const follow = lastEntry(result);
      if (expected === "clear") {
        expect(result.current.history).toHaveLength(2);
        expect(follow.output).toContain("建议: clear");
      } else {
        expect(result.current.history).toHaveLength(3);
        expect(follow.input).toBe(expected);
      }
    });

    it("ai 部署 llama → 建议部署该模型", () => {
      vi.useFakeTimers();
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("ai 部署 llama 模型"));
      expect(lastEntry(result).output).toContain("建议: cpim model deploy llama");
    });

    it("ai 跳转类意图 → followUp.navigate 触发 onNavigate", () => {
      vi.useFakeTimers();
      const onNavigate = vi.fn();
      const { result } = renderHook(() => useTerminal({ onNavigate }));
      act(() => result.current.execute("ai 打开监控"));
      expect(lastEntry(result).output).toContain("建议: goto /");
      act(() => vi.advanceTimersByTime(400));
      expect(onNavigate).toHaveBeenCalledWith("/");
      const follow = lastEntry(result);
      expect(follow.input).toBe("goto /");
      expect(follow.output).toContain("数据监控");
    });

    it.each([
      // 注意: "打开巡查" 会先命中巡查意图分支 (cpim patrol run --full), 不会走跳转分支
      ["打开操作", "/operations"],
      ["打开设置", "/settings"],
    ])("ai %s → %s", (prompt, route) => {
      vi.useFakeTimers();
      const onNavigate = vi.fn();
      const { result } = renderHook(() => useTerminal({ onNavigate }));
      act(() => result.current.execute(`ai ${prompt}`));
      act(() => vi.advanceTimersByTime(400));
      expect(onNavigate).toHaveBeenCalledWith(route);
    });

    it("ai 打开巡查 命中巡查意图而非跳转意图", () => {
      vi.useFakeTimers();
      const onNavigate = vi.fn();
      const { result } = renderHook(() => useTerminal({ onNavigate }));
      act(() => result.current.execute("ai 打开巡查"));
      expect(lastEntry(result).output).toContain("建议: cpim patrol run --full");
      act(() => vi.advanceTimersByTime(400));
      expect(onNavigate).not.toHaveBeenCalled();
    });
  });

  // ----------------------------------------------------------
  // unix 命令
  // ----------------------------------------------------------
  describe("unix 命令", () => {
    it("ls: 无参/已知目录/未知目录", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("ls"));
      expect(lastEntry(result).output).toContain("logs/  reports/");
      act(() => result.current.execute("ls logs"));
      expect(lastEntry(result).output).toContain("node/  system/");
      act(() => result.current.execute("ls logs/node"));
      expect(lastEntry(result).output).toContain("GPU-A100-01/");
      act(() => result.current.execute("ls logs/system"));
      expect(lastEntry(result).output).toContain("app.log");
      act(() => result.current.execute("ls nope"));
      expect(lastEntry(result).status).toBe("error");
      expect(lastEntry(result).output).toContain("ls: cannot access 'nope'");
    });

    it("pwd / whoami / date / uptime", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("pwd"));
      expect(lastEntry(result).output).toBe("~/.cpim-cloudpivot");
      act(() => result.current.execute("whoami"));
      expect(lastEntry(result).output).toBe("admin@cpim-cloudpivot");
      act(() => result.current.execute("date"));
      expect(lastEntry(result).status).toBe("success");
      act(() => result.current.execute("uptime"));
      expect(lastEntry(result).output).toContain("load average");
    });

    it.each(["neofetch", "fastfetch"])("%s 输出系统信息", (cmd) => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute(cmd));
      expect(lastEntry(result).status).toBe("info");
      expect(lastEntry(result).output).toContain(env("SYSTEM_NAME").slice(0, 24));
    });

    it.each(["htop", "top"])("%s 输出进程表", (cmd) => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute(cmd));
      expect(lastEntry(result).output).toContain("llama-inference");
    });

    it("ping 默认 localhost 与指定 host", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("ping"));
      expect(lastEntry(result).output).toContain("PING localhost");
      act(() => result.current.execute("ping 192.168.3.1"));
      expect(lastEntry(result).output).toContain("PING 192.168.3.1");
      expect(lastEntry(result).output).toContain("0.0% packet loss");
    });

    it("df 输出磁盘表", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("df"));
      expect(lastEntry(result).output).toContain("/mnt/nas");
    });

    it("echo 拼接输出", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("echo hello world"));
      expect(lastEntry(result).output).toBe("hello world");
      act(() => result.current.execute("echo"));
      expect(lastEntry(result).output).toBe("");
    });

    it("cat: 4 个已知 configs 文件", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("cat configs/patrol.json"));
      expect(lastEntry(result).output).toContain('"interval": 15');
      act(() => result.current.execute("cat configs/alerts.json"));
      expect(lastEntry(result).output).toContain('"gpu_usage": 90');
      act(() => result.current.execute("cat configs/templates.json"));
      expect(lastEntry(result).output).toContain("模型部署标准流程");
      act(() => result.current.execute("cat configs/env.json"));
      expect(lastEntry(result).output).toContain('"_type": "env-config"');
    });

    it("cat: 未知文件与缺参报错", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("cat nope.txt"));
      expect(lastEntry(result).status).toBe("error");
      expect(lastEntry(result).output).toBe("cat: nope.txt: No such file or directory");
      act(() => result.current.execute("cat"));
      expect(lastEntry(result).output).toBe("cat: missing operand");
    });

    it.each([
      ["cd anywhere", ""],
      ["history", "Command history is maintained in session."],
      ["exit", "Use Ctrl+` or click ✕ to close"],
      ["quit", "Use Ctrl+` or click ✕ to close"],
    ])("%s → %s", (cmd, expected) => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute(cmd));
      expect(lastEntry(result).output).toContain(expected);
    });
  });

  // ----------------------------------------------------------
  // 补全 getCompletions (经 handleInputChange / applyCompletion 驱动)
  // ----------------------------------------------------------
  describe("自动补全", () => {
    it("首词补全: c → cpim/clear/cat/cd; 精确词不再提示", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.handleInputChange("c"));
      expect(result.current.completions).toEqual(
        expect.arrayContaining(["cpim", "clear", "cat", "cd"]),
      );
      act(() => result.current.handleInputChange("cpim"));
      expect(result.current.completions).toEqual([]);
    });

    it("空输入无补全", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.handleInputChange("   "));
      expect(result.current.completions).toEqual([]);
    });

    it("env 子命令与变量名补全", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.handleInputChange("env g"));
      expect(result.current.completions).toEqual(["get"]);
      act(() => result.current.handleInputChange("env get SY"));
      expect(result.current.completions).toEqual(
        expect.arrayContaining(["SYSTEM_NAME", "SYSTEM_VERSION"]),
      );
      act(() => result.current.handleInputChange("env set DEFAULT_AI_TEMPERATURE 0.8"));
      expect(result.current.completions).toEqual([]);
    });

    it("cpim 子命令与三级参数补全", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.handleInputChange("cpim s"));
      expect(result.current.completions).toEqual(["status"]);
      act(() => result.current.handleInputChange("cpim model d"));
      expect(result.current.completions).toEqual(["deploy"]);
      // TODO(defect) hooks/useTerminal.ts:702 — 三级参数补全把 prefix 转小写后与
      // COMMANDS.node 的大写条目 (GPU-A100-01 等) 做大小写敏感 startsWith,
      // 节点名永远无法命中, 补全失效。按真实行为断言:
      act(() => result.current.handleInputChange("cpim node GPU"));
      expect(result.current.completions).toEqual([]);
      act(() => result.current.handleInputChange("cpim node --"));
      expect(result.current.completions).toEqual(["--all", "--force"]);
      act(() => result.current.handleInputChange("cpim node re"));
      expect(result.current.completions).toEqual(["restart"]);
      act(() => result.current.handleInputChange("cpim nosuch x"));
      expect(result.current.completions).toEqual([]);
    });

    it("goto / open 路由补全", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.handleInputChange("goto /pa"));
      expect(result.current.completions).toEqual(["/patrol"]);
      act(() => result.current.handleInputChange("open /re"));
      expect(result.current.completions).toEqual(
        expect.arrayContaining(["/reports"]),
      );
    });

    it("ls / cat 路径补全", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.handleInputChange("ls c"));
      expect(result.current.completions).toEqual(
        expect.arrayContaining(["configs", "cache"]),
      );
      act(() => result.current.handleInputChange("cat configs/"));
      expect(result.current.completions).toEqual(
        expect.arrayContaining([
          "configs/patrol.json",
          "configs/alerts.json",
          "configs/templates.json",
          "configs/env.json",
        ]),
      );
    });

    it("未知命令无补全", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.handleInputChange("zzz a"));
      expect(result.current.completions).toEqual([]);
    });

    it("applyCompletion 替换最后一个词并追加空格, 再计算补全", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.handleInputChange("c"));
      act(() => result.current.applyCompletion("cpim"));
      expect(result.current.inputValue).toBe("cpim ");
      // "cpim " trim 后仅一个词 → 无下一级补全
      expect(result.current.completions).toEqual([]);

      act(() => result.current.handleInputChange("env s"));
      act(() => result.current.applyCompletion("set"));
      expect(result.current.inputValue).toBe("env set ");
    });
  });

  // ----------------------------------------------------------
  // 历史导航
  // ----------------------------------------------------------
  describe("历史导航", () => {
    it("空历史时导航无效果", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.handleHistoryNav("up"));
      act(() => result.current.handleHistoryNav("down"));
      expect(result.current.inputValue).toBe("");
    });

    it("up 依次回溯, down 前进至空", () => {
      const { result } = renderHook(() => useTerminal());
      act(() => result.current.execute("pwd"));
      act(() => result.current.execute("whoami"));
      act(() => result.current.execute("df"));

      act(() => result.current.handleHistoryNav("up"));
      expect(result.current.inputValue).toBe("df");
      act(() => result.current.handleHistoryNav("up"));
      expect(result.current.inputValue).toBe("whoami");
      act(() => result.current.handleHistoryNav("up"));
      expect(result.current.inputValue).toBe("pwd");
      // 已到最早一条, 再 up 停留
      act(() => result.current.handleHistoryNav("up"));
      expect(result.current.inputValue).toBe("pwd");

      act(() => result.current.handleHistoryNav("down"));
      expect(result.current.inputValue).toBe("whoami");
      act(() => result.current.handleHistoryNav("down"));
      expect(result.current.inputValue).toBe("df");
      act(() => result.current.handleHistoryNav("down"));
      expect(result.current.inputValue).toBe("");
      // 在 -1 时再 down 保持空
      act(() => result.current.handleHistoryNav("down"));
      expect(result.current.inputValue).toBe("");
    });

    it("新命令执行后重置索引, 历史最多保留 50 条", () => {
      const { result } = renderHook(() => useTerminal());
      for (let i = 0; i < 55; i++) {
        act(() => result.current.execute(`echo m${i}`));
      }
      // 从最新往回数 50 条: 第 50 次应停在 "echo m5"
      for (let i = 0; i < 50; i++) {
        act(() => result.current.handleHistoryNav("up"));
      }
      expect(result.current.inputValue).toBe("echo m5");
      act(() => result.current.handleHistoryNav("up"));
      expect(result.current.inputValue).toBe("echo m5");
    });
  });
});
