/**
 * @file: unified-settings-panel-cd.test.tsx
 * @description: UnifiedSettingsPanel 分支覆盖导向深测（4 个 Tab / 导入导出 / 全量备份恢复 / 存储统计 / 清除数据确认）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @updated: 2026-12-12
 * @status: active
 * @tags: [test],[component],[unified-settings-panel],[branch-coverage]
 *
 * ============ mock 集中说明（仅在无法真实运行处使用） ============
 * 1. sonner — toast 为外发副作用，按仓库既有约定 mock 以便断言。
 * 2. ../store — 部分 mock：useProviderSlice 走真实实现；useSettingsSSOT 包装真实 store，
 *    仅在「ssot.toggles 缺失 → 未初始化」分支用例中覆写返回值（真实 slice 永远带 toggles）。
 * 3. @yyc3-deepstack/store/global-store — 部分 mock：exportStoreData/importStoreData 默认走真实实现，
 *    仅在「导出抛异常」「导入抛异常」两个不可达分支用例中临时覆写（真实实现内部 catch、从不抛出，
 *    且组件 catch 块只覆盖 t("settings.importInvalid") 分支）。
 * 4. @yyc3/ops/full-backup — 部分 mock：downloadFullBackup 默认走真实实现（fake-indexeddb），
 *    仅在「全量备份失败」分支覆写为 reject。
 * 5. ../lib/crypto-vault — 部分 mock：isCryptoAvailable 默认走真实检测，可在用例中强制 true/false
 *    以覆盖加密引擎可用/不可用两侧分支。
 * 6. 全局 fetch stub — provider-slice 模块加载时会请求 Ollama /api/tags，stub 返回 { models: [] }。
 * 其余（global-store / provider-slice / follow-up / db-conn slices / full-backup / alert-dialog /
 * Progress / GlassCard / useCopyFeedback）全部走真实实现（jsdom + setup.ts 内存存储 + fake-indexeddb）。
 * ================================================================
 */

import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import * as React from "react";
import { UnifiedSettingsPanel } from "../components/UnifiedSettingsPanel";
import { zhCN } from "@yyc3-deepstack/core/i18n";
import { toast } from "sonner";
import { useProviderSlice } from "@yyc3-deepstack/store/provider-slice";
import { useDbConnSlice } from "@yyc3-deepstack/store/db-conn-slice";
import { useFollowUpSlice } from "@yyc3-deepstack/store/follow-up-slice";
import { useSettingsSSOT as realSSOTStore } from "@yyc3-deepstack/store/settings-ssot-slice";
import { useSettingsSSOT } from "../store";
import type { ModelProviderDef } from "@yyc3-deepstack/core/types";
import type { FollowUpRecord } from "@yyc3-deepstack/core/types";

// ============================================================
// hoisted 状态 + mock 声明
// ============================================================

const m = vi.hoisted(() => ({
  exportStoreDataThrow: false,
  importStoreDataOverride: undefined as undefined | ((json: string) => boolean),
  downloadFullBackupOverride: undefined as undefined | (() => Promise<void>),
  cryptoAvailable: undefined as undefined | boolean,
  ssotOverride: undefined as undefined | { toggles?: Record<string, boolean> },
  i18nEmptyAll: false,
}));

// i18n 默认走真实实现（zh-CN 字典）；仅在本文件的 i18nEmptyAll 用例里让 t 返回空串，
 // 以覆盖组件内大量 `t(key) || "默认文案"` 回退分支。
vi.mock("@yyc3-deepstack/core/i18n", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@yyc3-deepstack/core/i18n")>();
  return {
    ...actual,
    useI18n: () => {
      const real = actual.useI18n();
      return {
        ...real,
        t: (key: string, vars?: Record<string, string | number>) =>
          m.i18nEmptyAll ? "" : real.t(key, vars),
      };
    },
  };
});

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

vi.mock("../store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../store")>();
  // 包装真实 zustand store（保持 hook 调用顺序），仅在用例中覆写返回内容
  const ssotMock = vi.fn(() => {
    const real = actual.useSettingsSSOT();
    return m.ssotOverride ?? real;
  });
  return {
    ...actual,
    useProviderSlice: actual.useProviderSlice,
    useSettingsSSOT: ssotMock,
  };
});

vi.mock("@yyc3-deepstack/store/global-store", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@yyc3-deepstack/store/global-store")>();
  return {
    ...actual,
    exportStoreData: () => {
      if (m.exportStoreDataThrow) { throw new Error("export exploded"); }
      return actual.exportStoreData();
    },
    importStoreData: (json: string) => {
      if (m.importStoreDataOverride) { return m.importStoreDataOverride(json); }
      return actual.importStoreData(json);
    },
  };
});

vi.mock("@yyc3/ops/full-backup", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@yyc3/ops/full-backup")>();
  return {
    ...actual,
    downloadFullBackup: async () => {
      if (m.downloadFullBackupOverride) { return m.downloadFullBackupOverride(); }
      return actual.downloadFullBackup();
    },
  };
});

vi.mock("../lib/crypto-vault", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/crypto-vault")>();
  return {
    ...actual,
    isCryptoAvailable: () =>
      m.cryptoAvailable === undefined ? actual.isCryptoAvailable() : m.cryptoAvailable,
  };
});

// ============================================================
// 工具函数
// ============================================================

/** 与组件内 t() 同源的字典取值：缺 key 时回退 key 本身（与 useI18n 默认行为一致） */
function T(path: string): string {
  let cur: unknown = zhCN as Record<string, unknown>;
  for (const k of path.split(".")) {
    if (cur === null || typeof cur !== "object") { return path; }
    cur = (cur as Record<string, unknown>)[k];
  }
  return typeof cur === "string" ? cur : path;
}

/** 组件内形如 t(key) || "默认文案" 的取值 */
function TC(key: string, fallback: string): string {
  return T(key) || fallback;
}

function makeProvider(patch: Partial<ModelProviderDef> & { id: string; label: string }): ModelProviderDef {
  return {
    baseUrl: "",
    authType: "none",
    models: [],
    requiresApiKey: false,
    isLocal: false,
    ...patch,
  };
}

function makeFollowUp(patch: Partial<FollowUpRecord> & { id: string; taskName: string }): FollowUpRecord {
  return {
    taskId: patch.id,
    assignee: "",
    assigneeName: "",
    priority: "medium",
    status: "pending",
    dueDate: 1,
    createdAt: 1,
    updatedAt: 1,
    category: "maintenance",
    ...patch,
  };
}

function renderPanel() {
  return render(<UnifiedSettingsPanel />);
}

function makeFile(text: string, name = "backup.json"): File {
  return new File([text], name, { type: "application/json" });
}

function setFiles(input: HTMLInputElement, files: File[]) {
  Object.defineProperty(input, "files", { value: files, configurable: true });
  fireEvent.change(input);
}

/** 取「全量恢复」动态创建的 file input（React 渲染的隐藏 input 在 click 之前创建，取最后创建的） */
function lastCreatedFileInput(createSpy: ReturnType<typeof vi.spyOn>): HTMLInputElement {
  const created = [...createSpy.mock.results]
    .reverse()
    .map((r) => r.value)
    .find((el): el is HTMLInputElement =>
      el instanceof HTMLInputElement && el.type === "file");
  expect(created).toBeTruthy();
  return created as HTMLInputElement;
}

/** 定位数据概览统计卡（数字 + 标签） */
function statCard(label: string): HTMLElement {
  const card = screen.getByText(label).closest(".text-center");
  expect(card).not.toBeNull();
  return card as HTMLElement;
}

/** 与组件内 formatBytes 同构实现，用于计算期望总量文案 */
function formatBytesExpected(bytes: number): string {
  if (bytes === 0) { return "0 B"; }
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
}

/** 定位包含标签文本的 flex 行（items-center justify-between） */
function rowOf(labelText: string): HTMLElement {
  const row = screen.getByText(labelText).closest(".items-center.justify-between");
  expect(row).not.toBeNull();
  return row as HTMLElement;
}

// ============================================================
// 生命周期
// ============================================================

beforeAll(() => {
  Object.defineProperty(URL, "createObjectURL", {
    value: vi.fn(() => "blob:mock-url"),
    configurable: true,
    writable: true,
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    value: vi.fn(),
    configurable: true,
    writable: true,
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({ models: [] }) })),
  );
});

afterAll(() => {
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  m.exportStoreDataThrow = false;
  m.importStoreDataOverride = undefined;
  m.downloadFullBackupOverride = undefined;
  m.cryptoAvailable = undefined;
  m.ssotOverride = undefined;
  m.i18nEmptyAll = false;
  vi.mocked(useSettingsSSOT).mockClear();
  useProviderSlice.setState({ providers: [], configuredModels: [] });
});

// ============================================================
// 头部 & Tab 切换
// ============================================================

describe("UnifiedSettingsPanel — 头部与 Tab 切换", () => {
  it("渲染标题、本地模式徽章与 4 个 Tab，默认停在安全隔离 Tab", () => {
    renderPanel();
    expect(screen.getByText(TC("settings.unifiedSettings", "统一设置管理"))).toBeInTheDocument();
    expect(screen.getByText(TC("settings.localMode", "本地模式"))).toBeInTheDocument();
    for (const key of ["settings.security", "settings.dataManagement", "settings.storage", "settings.about"]) {
      expect(screen.getByRole("button", { name: T(key) })).toBeInTheDocument();
    }
    // security 默认内容
    expect(screen.getByText(TC("settings.dataIsolation", "数据隔离验证"))).toBeInTheDocument();
    expect(screen.getByText(TC("settings.localStorage", "本地存储"))).toBeInTheDocument();
    expect(screen.getAllByText(TC("settings.verified", "已验证")).length).toBeGreaterThanOrEqual(5);
    // 其它 Tab 内容不渲染
    expect(screen.queryByText(TC("settings.dataExport", "数据导出"))).toBeNull();
    expect(screen.queryByText(TC("settings.storageUsage", "存储空间使用"))).toBeNull();
    expect(screen.queryByText("YYC³ Cloud Intelli-Matrix")).toBeNull();
  });

  it("统一切换到 data / storage / about 三个 Tab 并渲染各自内容", () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: T("settings.dataManagement") }));
    expect(screen.getByText(TC("settings.dataExport", "数据导出"))).toBeInTheDocument();
    expect(screen.getByText(TC("settings.dataImport", "数据导入"))).toBeInTheDocument();
    expect(screen.getByText(TC("settings.clearData", "清除数据"))).toBeInTheDocument();
    expect(screen.queryByText(TC("settings.dataIsolation", "数据隔离验证"))).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: T("settings.storage") }));
    expect(screen.getByText(TC("settings.storageUsage", "存储空间使用"))).toBeInTheDocument();
    expect(screen.getByText(TC("settings.dataOverview", "数据概览"))).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: T("settings.about") }));
    expect(screen.getByText("YYC³ Cloud Intelli-Matrix")).toBeInTheDocument();
    expect(screen.getByText("v1.0.0")).toBeInTheDocument();
    expect(screen.getByText(TC("settings.corePrinciples", "核心原则"))).toBeInTheDocument();
    expect(screen.getByText(TC("settings.userRights", "用户权利"))).toBeInTheDocument();
  });

  it("security Tab：ssot.toggles 存在时显示配置项计数", () => {
    renderPanel();
    const count = Object.keys(realSSOTStore.getState().toggles).length;
    expect(screen.getByText(new RegExp(`${count} ${TC("settings.toggles", "项配置")}`))).toBeInTheDocument();
    expect(screen.queryByText(TC("settings.notInit", "未初始化"))).toBeNull();
  });

  it("security Tab：ssot.toggles 缺失时显示未初始化（假值分支）", () => {
    // 仍调用真实 zustand store（保持 hook 顺序），仅覆写返回的 toggles
    m.ssotOverride = { toggles: undefined as unknown as Record<string, boolean> };
    renderPanel();
    expect(screen.getByText(TC("settings.notInit", "未初始化"))).toBeInTheDocument();
    expect(screen.queryByText(/项配置/)).toBeNull();
  });

  it("security Tab：API 密钥管理仅展示前 3 个服务商，requiresApiKey 两侧分支", () => {
    useProviderSlice.setState({
      providers: [
        makeProvider({ id: "p1", label: "OpenAI 云端", requiresApiKey: true }),
        makeProvider({ id: "p2", label: "Ollama 本地", requiresApiKey: false }),
        makeProvider({ id: "p3", label: "Zhipu 备用", requiresApiKey: true }),
        makeProvider({ id: "p4", label: "第四家应被截断", requiresApiKey: true }),
      ],
    });
    renderPanel();
    expect(screen.getByText("OpenAI 云端")).toBeInTheDocument();
    expect(screen.getByText("Ollama 本地")).toBeInTheDocument();
    expect(screen.getByText("Zhipu 备用")).toBeInTheDocument();
    expect(screen.queryByText("第四家应被截断")).toBeNull();
    expect(screen.getAllByText(TC("settings.keyStored", "密钥已存储")).length).toBe(2);
    expect(screen.getByText(TC("settings.noKeyRequired", "无需密钥"))).toBeInTheDocument();
  });
});

// ============================================================
// data Tab — 导出 / 复制 / 导入
// ============================================================

describe("UnifiedSettingsPanel — data Tab：导出与复制", () => {
  function gotoDataTab() {
    fireEvent.click(screen.getByRole("button", { name: T("settings.dataManagement") }));
  }

  it("导出全部数据：真实 exportStoreData + blob 下载 + toast 成功", () => {
    const anchorSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    renderPanel();
    gotoDataTab();
    fireEvent.click(screen.getByText(TC("settings.exportAll", "导出全部数据")));
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:mock-url");
    expect(toast.success).toHaveBeenCalledWith(TC("settings.exportSuccess", "数据导出成功"));
    anchorSpy.mockRestore();
  });

  it("导出全部数据：exportStoreData 抛异常 → toast 失败（catch 分支）", () => {
    m.exportStoreDataThrow = true;
    renderPanel();
    gotoDataTab();
    fireEvent.click(screen.getByText(TC("settings.exportAll", "导出全部数据")));
    expect(toast.error).toHaveBeenCalledWith(TC("settings.exportFailed", "数据导出失败"));
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("全量备份：真实 downloadFullBackup 成功路径（localStorage + fake-indexeddb）", async () => {
    localStorage.setItem("yyc3-backup-me", "hello");
    const anchorSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    renderPanel();
    gotoDataTab();
    fireEvent.click(screen.getByText(TC("settings.fullBackup", "全量备份")));
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(TC("settings.exportSuccess", "全量备份导出成功"));
    });
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    anchorSpy.mockRestore();
  }, 15000);

  it("全量备份：downloadFullBackup 拒绝 → toast 失败（catch 分支）", async () => {
    m.downloadFullBackupOverride = async () => {
      throw new Error("disk full");
    };
    renderPanel();
    gotoDataTab();
    fireEvent.click(screen.getByText(TC("settings.fullBackup", "全量备份")));
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(TC("settings.exportFailed", "全量备份导出失败"));
    });
  });

  it("复制到剪贴板：点击后写剪贴板并切换为已复制态（copied 两态分支）", async () => {
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
    renderPanel();
    gotoDataTab();
    const copyBtn = screen.getByText(TC("settings.copyToClipboard", "复制到剪贴板"));
    // 未复制态：Copy 图标 + 完整文案
    fireEvent.click(copyBtn);
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });
    // copied → 显示 已复制
    await waitFor(() => {
      expect(screen.getByText(TC("common.copied", "已复制"))).toBeInTheDocument();
    });
    expect(screen.queryByText(TC("settings.copyToClipboard", "复制到剪贴板"))).toBeNull();
    writeText.mockRestore();
  });
});

describe("UnifiedSettingsPanel — data Tab：导入与全量恢复", () => {
  function gotoDataTab() {
    fireEvent.click(screen.getByRole("button", { name: T("settings.dataManagement") }));
  }

  function hiddenImportInput(container: HTMLElement): HTMLInputElement {
    const input = container.querySelector('input[type="file"]');
    expect(input).not.toBeNull();
    return input as HTMLInputElement;
  }

  it("选择备份文件：点击按钮触发隐藏 input 的 click", () => {
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
    const { container } = renderPanel();
    gotoDataTab();
    fireEvent.click(screen.getByText(TC("settings.selectFile", "选择备份文件")));
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(hiddenImportInput(container)).toBeTruthy();
    clickSpy.mockRestore();
  });

  it("导入：合法 JSON → 真实 importStoreData 成功 + toast + 存储列表刷新", async () => {
    const { container } = renderPanel();
    gotoDataTab();
    const input = hiddenImportInput(container);
    setFiles(input, [makeFile(JSON.stringify({ config: { autoRefresh: false } }), "imp.json")]);
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(TC("settings.importSuccess", "数据导入成功"));
    });
    // input 值被清空（允许重复选择同一文件）
    expect(input.value).toBe("");
  });

  it("导入：非法 JSON → importStoreData 返回 false → toast 失败", async () => {
    const { container } = renderPanel();
    gotoDataTab();
    setFiles(hiddenImportInput(container), [makeFile("{oops", "bad.json")]);
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(TC("settings.importFailed", "数据导入失败"));
    });
  });

  it("导入：importStoreData 抛异常 → catch 分支（无效的数据文件）", async () => {
    m.importStoreDataOverride = () => {
      throw new Error("kaboom");
    };
    const { container } = renderPanel();
    gotoDataTab();
    setFiles(hiddenImportInput(container), [makeFile("{}", "x.json")]);
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(TC("settings.importInvalid", "无效的数据文件"));
    });
  });

  it("导入：未选择文件时静默返回（files 空分支）", () => {
    const { container } = renderPanel();
    gotoDataTab();
    setFiles(hiddenImportInput(container), []);
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("全量恢复：动态创建 file input，合法备份成功导入", async () => {
    const createSpy = vi.spyOn(document, "createElement");
    renderPanel();
    gotoDataTab();
    fireEvent.click(screen.getByText(TC("settings.fullRestore", "全量恢复")));
    const created = lastCreatedFileInput(createSpy);
    const backup = JSON.stringify({
      _version: 1,
      _exportedAt: new Date().toISOString(),
      _tool: "yyc3-full-backup",
      localStorage: { "yyc3-restored-key": "restored" },
      indexedDB: {},
      globalStore: "",
    });
    setFiles(created, [makeFile(backup, "full.json")]);
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(TC("settings.importSuccess", "全量恢复成功"));
    });
    // localStorage 恢复生效 + 切到存储 Tab 可见恢复键（refreshStorageInfo 已更新）
    expect(localStorage.getItem("yyc3-restored-key")).toBe("restored");
    fireEvent.click(screen.getByRole("button", { name: T("settings.storage") }));
    expect(screen.getByText("yyc3-restored-key")).toBeInTheDocument();
    createSpy.mockRestore();
  });

  it("全量恢复：备份标记缺失 → result.success=false → toast 失败并拼接错误", async () => {
    const createSpy = vi.spyOn(document, "createElement");
    renderPanel();
    gotoDataTab();
    fireEvent.click(screen.getByText(TC("settings.fullRestore", "全量恢复")));
    const created = lastCreatedFileInput(createSpy);
    setFiles(created, [makeFile(JSON.stringify({ _tool: "wrong" }), "w.json")]);
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        `${TC("settings.importFailed", "全量恢复失败")}: Invalid backup file: missing _tool marker`,
      );
    });
    createSpy.mockRestore();
  });
});

// ============================================================
// data Tab — 清除数据（AlertDialog）
// ============================================================

describe("UnifiedSettingsPanel — data Tab：清除数据确认", () => {
  function gotoDataTab() {
    fireEvent.click(screen.getByRole("button", { name: T("settings.dataManagement") }));
  }

  it("取消：确认弹窗可打开并取消关闭", async () => {
    localStorage.setItem("yyc3-keep-me", "1");
    renderPanel();
    gotoDataTab();
    fireEvent.click(screen.getByText(TC("settings.clearAllData", "清除所有数据")));
    expect(await screen.findByText(TC("settings.confirmClear", "确认清除数据？"))).toBeInTheDocument();
    fireEvent.click(screen.getByText(TC("common.cancel", "取消")));
    await waitFor(() => {
      expect(screen.queryByText(TC("settings.confirmClear", "确认清除数据？"))).toBeNull();
    });
    // 未执行清除
    expect(localStorage.getItem("yyc3-keep-me")).toBe("1");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("确认清除：清空 localStorage / sessionStorage 并刷新列表", async () => {
    localStorage.setItem("yyc3-doomed", "1");
    sessionStorage.setItem("yyc3-session-doomed", "1");
    renderPanel();
    gotoDataTab();
    fireEvent.click(screen.getByText(TC("settings.clearAllData", "清除所有数据")));
    const confirmBtn = await screen.findByText(TC("common.confirm", "确认清除"));
    fireEvent.click(confirmBtn);
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(TC("settings.clearSuccess", "数据已清除"));
    });
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});

// ============================================================
// storage Tab — 存储统计
// ============================================================

describe("UnifiedSettingsPanel — storage Tab", () => {
  function gotoStorageTab() {
    fireEvent.click(screen.getByRole("button", { name: T("settings.storage") }));
  }

  it("列出 store/session/cache 三类键并标注类型，非 yyc3- 键被排除", () => {
    localStorage.setItem("yyc3-settings-ssot", "loom");
    localStorage.setItem("yyc3-session", "s");
    localStorage.setItem("yyc3-extra-cache", JSON.stringify({ a: 1 }));
    localStorage.setItem("foreign-key", "should be excluded");
    renderPanel();
    gotoStorageTab();
    expect(screen.getByText("yyc3-settings-ssot")).toBeInTheDocument();
    expect(screen.getByText("yyc3-session")).toBeInTheDocument();
    expect(screen.getByText("yyc3-extra-cache")).toBeInTheDocument();
    expect(screen.queryByText("foreign-key")).toBeNull();
    // 类型徽章三分支（store 徽章可能与 Tab 标签文案重名，按行内 span 统计）
    expect(screen.getAllByText(TC("settings.store", "存储")).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(TC("settings.session", "会话"))).toBeInTheDocument();
    expect(screen.getAllByText(TC("settings.cache", "缓存")).length).toBeGreaterThanOrEqual(1);
    // 总量文案与本地复算一致（formatBytes 非零分支 + reduce 求和）
    const expectedTotal = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))
      .filter((k): k is string => !!k && k.startsWith("yyc3-"))
      .reduce((sum, k) => sum + new Blob([localStorage.getItem(k) ?? ""]).size, 0);
    expect(screen.getByText(formatBytesExpected(expectedTotal))).toBeInTheDocument();
    expect(screen.getByText(TC("settings.totalUsage", "总使用量"))).toBeInTheDocument();
  });

  it("超过 5MB 时总量封顶展示且进度条渲染（Math.min 分支右端）", () => {
    localStorage.setItem("yyc3-huge", "x".repeat(6 * 1024 * 1024));
    renderPanel();
    gotoStorageTab();
    // 总量与该键行大小均格式化为 6 MB
    expect(screen.getAllByText("6 MB").length).toBeGreaterThanOrEqual(1);
    expect(document.querySelector('[role="progressbar"]')).not.toBeNull();
    expect(screen.getByText(TC("settings.storageLimit", "浏览器本地存储限制约 5MB"))).toBeInTheDocument();
  });

  it("刷新按钮重新读取 localStorage（新增键后可见）", () => {
    renderPanel();
    gotoStorageTab();
    expect(screen.queryByText("yyc3-later")).toBeNull();
    localStorage.setItem("yyc3-later", "v");
    fireEvent.click(within(rowOf(TC("settings.storageUsage", "存储空间使用"))).getByRole("button"));
    expect(screen.getByText("yyc3-later")).toBeInTheDocument();
  });

  it("数据概览：四个计数与真实 slice 状态一致", () => {
    useProviderSlice.setState({
      providers: [
        makeProvider({ id: "p1", label: "A" }),
        makeProvider({ id: "p2", label: "B" }),
        makeProvider({ id: "p3", label: "C" }),
      ],
      configuredModels: [],
    });
    useFollowUpSlice.setState({
      followUps: [makeFollowUp({ id: "f1", taskName: "巡检" })],
    });
    renderPanel();
    gotoStorageTab();
    const expectedProviders = useProviderSlice.getState().providers.length;
    const expectedConns = useDbConnSlice.getState().connections.length;
    const expectedFollowUps = useFollowUpSlice.getState().followUps.length;
    expect(within(statCard(TC("settings.providers", "模型提供商"))).getByText(String(expectedProviders))).toBeInTheDocument();
    expect(within(statCard(TC("settings.configuredModels", "已配置模型"))).getByText("0")).toBeInTheDocument();
    expect(within(statCard(TC("settings.connections", "数据库连接"))).getByText(String(expectedConns))).toBeInTheDocument();
    expect(within(statCard(TC("settings.followUps", "跟进事项"))).getByText(String(expectedFollowUps))).toBeInTheDocument();
  });
});

// ============================================================
// data Tab — 加密引擎可用性分支
// ============================================================

describe("UnifiedSettingsPanel — 加密引擎可用性", () => {
  it("isCryptoAvailable=true 显示加密引擎可用", () => {
    m.cryptoAvailable = true;
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: T("settings.dataManagement") }));
    expect(screen.getByText(TC("settings.cryptoAvailable", "加密引擎可用"))).toBeInTheDocument();
  });

  it("isCryptoAvailable=false 显示加密引擎不可用", () => {
    m.cryptoAvailable = false;
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: T("settings.dataManagement") }));
    expect(screen.getByText(TC("settings.cryptoUnavailable", "加密引擎不可用"))).toBeInTheDocument();
  });
});

// ============================================================
// about Tab
// ============================================================

describe("UnifiedSettingsPanel — about Tab", () => {
  it("展示版本、核心原则四条与用户权利四条", () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: T("settings.about") }));
    expect(screen.getByText("v1.0.0")).toBeInTheDocument();
    const list = screen.getByText(TC("settings.corePrinciples", "核心原则")).closest("div");
    expect(list).not.toBeNull();
    expect(within(list as HTMLElement).getByText(TC("settings.principle1", "纯开源：所有代码完全开源，可审计"))).toBeInTheDocument();
    expect(within(list as HTMLElement).getByText(TC("settings.principle4", "数据完全隔离：不上传任何数据到服务器"))).toBeInTheDocument();
    expect(screen.getByText(`• ${TC("settings.right2", "随时导出所有数据")}`)).toBeInTheDocument();
    expect(screen.getByText(`• ${TC("settings.right3", "随时清除所有数据")}`)).toBeInTheDocument();
    expect(screen.getByText(`• ${TC("settings.right4", "离线使用所有功能")}`)).toBeInTheDocument();
  });
});

// ============================================================
// i18n 全空 → t() 返回空串 → 全量走 || 回退文案（批量 fallback 分支）
// ============================================================

describe("UnifiedSettingsPanel — i18n 全空回退文案", () => {
  it("t 返回空串时四个 Tab 全部展示硬编码回退文案，导入导出 toast 走回退文案", async () => {
    m.i18nEmptyAll = true;
    m.cryptoAvailable = false;
    const anchorSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    useProviderSlice.setState({
      providers: [
        makeProvider({ id: "p1", label: "Prov-1", requiresApiKey: true }),
        makeProvider({ id: "p2", label: "Prov-2-free", requiresApiKey: false }),
      ],
    });
    localStorage.setItem("yyc3-session", "s");

    renderPanel();
    // 头部
    expect(screen.getByText("统一设置管理")).toBeInTheDocument();
    expect(screen.getByText("数据完全本地化，绝对安全，随心驾驭")).toBeInTheDocument();
    expect(screen.getByText("本地模式")).toBeInTheDocument();

    // security Tab 回退文案
    expect(screen.getByText("安全隔离")).toBeInTheDocument();
    expect(screen.getByText("数据隔离验证")).toBeInTheDocument();
    expect(screen.getByText("验证您的数据完全存储在本地，不上传任何信息")).toBeInTheDocument();
    expect(screen.getAllByText("已验证").length).toBeGreaterThanOrEqual(5);
    expect(screen.getByText("统一设置")).toBeInTheDocument();
    const togglesCount = Object.keys(realSSOTStore.getState().toggles).length;
    expect(screen.getByText(`${togglesCount} 项配置`)).toBeInTheDocument();
    expect(screen.getByText("API 密钥管理")).toBeInTheDocument();
    expect(screen.getByText("您的 API 密钥仅存储在本地浏览器中，永远不会上传到任何服务器")).toBeInTheDocument();
    expect(screen.getByText("Prov-1")).toBeInTheDocument();
    expect(screen.getByText("密钥已存储")).toBeInTheDocument();
    expect(screen.getByText("Prov-2-free")).toBeInTheDocument();
    expect(screen.getByText("无需密钥")).toBeInTheDocument();

    // data Tab 回退文案 + 导出/复制/导入回退 toast
    fireEvent.click(screen.getByRole("button", { name: "数据管理" }));
    expect(screen.getByText("数据导出")).toBeInTheDocument();
    expect(screen.getByText("将所有设置和数据导出为 JSON 文件，便于备份或迁移")).toBeInTheDocument();
    fireEvent.click(screen.getByText("导出全部数据"));
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith("数据导出成功");
    });
    m.downloadFullBackupOverride = async () => {
      throw new Error("boom");
    };
    fireEvent.click(screen.getByText("全量备份"));
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("全量备份导出失败");
    });
    // 导出失败回退文案（exportStoreData 抛异常）
    m.exportStoreDataThrow = true;
    fireEvent.click(screen.getByText("导出全部数据"));
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("数据导出失败");
    });
    m.exportStoreDataThrow = false;
    fireEvent.click(screen.getByText("复制到剪贴板"));
    await waitFor(() => {
      expect(screen.getByText("已复制")).toBeInTheDocument();
    });
    expect(screen.getByText("数据导入")).toBeInTheDocument();
    expect(screen.getByText("从备份文件恢复设置和数据")).toBeInTheDocument();
    fireEvent.click(screen.getByText("选择备份文件"));
    const { container } = { container: document.body };
    const hiddenInput = container.querySelector('input[type="file"]');
    expect(hiddenInput).not.toBeNull();
    Object.defineProperty(hiddenInput, "files", {
      value: [makeFile("{bad", "bad.json")],
      configurable: true,
    });
    fireEvent.change(hiddenInput as HTMLInputElement);
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("数据导入失败");
    });
    // 导入成功回退文案
    Object.defineProperty(hiddenInput, "files", {
      value: [makeFile(JSON.stringify({ config: { autoRefresh: false } }), "ok.json")],
      configurable: true,
    });
    fireEvent.change(hiddenInput as HTMLInputElement);
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith("数据导入成功");
    });
    // 导入抛异常回退文案
    m.importStoreDataOverride = () => {
      throw new Error("x");
    };
    Object.defineProperty(hiddenInput, "files", {
      value: [makeFile("{}", "t.json")],
      configurable: true,
    });
    fireEvent.change(hiddenInput as HTMLInputElement);
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("无效的数据文件");
    });
    m.importStoreDataOverride = undefined;
    expect(screen.getByText("加密引擎不可用")).toBeInTheDocument();
    // 清除数据弹窗回退文案
    expect(screen.getByText("清除数据")).toBeInTheDocument();
    expect(screen.getByText("清除所有本地存储的数据，此操作不可恢复")).toBeInTheDocument();
    fireEvent.click(screen.getByText("清除所有数据"));
    expect(await screen.findByText("确认清除数据？")).toBeInTheDocument();
    expect(screen.getByText("此操作将清除所有本地数据，包括设置、模型配置、数据库连接等。此操作不可恢复。")).toBeInTheDocument();
    fireEvent.click(screen.getByText("取消"));
    await waitFor(() => {
      expect(screen.queryByText("确认清除数据？")).toBeNull();
    });
    // 确认清除回退 toast（数据已清除）
    fireEvent.click(screen.getByText("清除所有数据"));
    fireEvent.click(await screen.findByText("确认清除"));
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith("数据已清除");
    });
    // 清除后重新播种两类键，供 storage Tab 徽章回退文案断言
    localStorage.setItem("yyc3-settings-ssot", "x");
    localStorage.setItem("yyc3-session", "s");

    // storage Tab 回退文案
    fireEvent.click(screen.getByRole("button", { name: "存储空间" }));
    expect(screen.getByText("存储空间使用")).toBeInTheDocument();
    expect(screen.getByText("总使用量")).toBeInTheDocument();
    expect(screen.getByText("浏览器本地存储限制约 5MB")).toBeInTheDocument();
    // 清除后 storageInfo 已空，点刷新按钮重新读取
    fireEvent.click(within(rowOf(TC("settings.storageUsage", "存储空间使用"))).getByRole("button"));
    expect(screen.getByText("yyc3-session")).toBeInTheDocument();
    expect(screen.getByText("会话")).toBeInTheDocument();
    // store 徽章回退文案
    expect(screen.getAllByText("存储").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("数据概览")).toBeInTheDocument();
    expect(screen.getByText("模型提供商")).toBeInTheDocument();
    expect(screen.getByText("已配置模型")).toBeInTheDocument();
    expect(screen.getByText("数据库连接")).toBeInTheDocument();
    expect(screen.getByText("跟进事项")).toBeInTheDocument();

    // about Tab 回退文案
    fireEvent.click(screen.getByRole("button", { name: "关于" }));
    expect(screen.getByText("核心原则")).toBeInTheDocument();
    expect(screen.getByText("纯开源：所有代码完全开源，可审计")).toBeInTheDocument();
    expect(screen.getByText("本地化存储：所有数据存储在本地浏览器")).toBeInTheDocument();
    expect(screen.getByText("一用户一端：单用户单设备，无云端同步")).toBeInTheDocument();
    expect(screen.getByText("数据完全隔离：不上传任何数据到服务器")).toBeInTheDocument();
    expect(screen.getByText("用户权利")).toBeInTheDocument();
    expect(screen.getByText("• 完全掌控自己的数据")).toBeInTheDocument();
    expect(screen.getByText("• 随时导出所有数据")).toBeInTheDocument();
    expect(screen.getByText("• 随时清除所有数据")).toBeInTheDocument();
    expect(screen.getByText("• 离线使用所有功能")).toBeInTheDocument();

    // 未初始化回退文案
    m.ssotOverride = { toggles: undefined as unknown as Record<string, boolean> };
    fireEvent.click(screen.getByRole("button", { name: "安全隔离" }));
    expect(screen.getByText("未初始化")).toBeInTheDocument();
    m.ssotOverride = undefined;

    // 全量备份成功回退文案（真实 downloadFullBackup）
    m.downloadFullBackupOverride = undefined;
    fireEvent.click(screen.getByRole("button", { name: "数据管理" }));
    fireEvent.click(screen.getByText("全量备份"));
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith("全量备份导出成功");
    });
    // 加密引擎可用回退文案
    m.cryptoAvailable = true;
    fireEvent.click(screen.getByRole("button", { name: "存储空间" }));
    fireEvent.click(screen.getByRole("button", { name: "数据管理" }));
    expect(screen.getByText("加密引擎可用")).toBeInTheDocument();
    m.cryptoAvailable = false;

    // 全量恢复：动态 input 未选文件 → 静默返回
    const createSpy = vi.spyOn(document, "createElement");
    fireEvent.click(screen.getByRole("button", { name: "数据管理" }));
    fireEvent.click(screen.getByText("全量恢复"));
    const created = lastCreatedFileInput(createSpy);
    setFiles(created, []);
    expect(toast.success).not.toHaveBeenCalledWith("全量恢复成功");
    // 全量恢复成功回退文案（合法备份）
    const backup = JSON.stringify({
      _version: 1,
      _exportedAt: new Date().toISOString(),
      _tool: "yyc3-full-backup",
      localStorage: { "yyc3-fb-key": "fb" },
      indexedDB: {},
      globalStore: "",
    });
    setFiles(created, [makeFile(backup, "full.json")]);
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith("全量恢复成功");
    });
    // 全量恢复失败回退文案（备份标记缺失）
    fireEvent.click(screen.getByText("全量恢复"));
    const created2 = lastCreatedFileInput(createSpy);
    setFiles(created2, [makeFile(JSON.stringify({ _tool: "wrong" }), "w.json")]);
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        "全量恢复失败: Invalid backup file: missing _tool marker",
      );
    });
    createSpy.mockRestore();
    anchorSpy.mockRestore();
  }, 20000);
});
