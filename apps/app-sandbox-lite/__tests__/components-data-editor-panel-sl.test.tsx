// @vitest-environment jsdom
/**
 * components-data-editor-panel-sl.test.tsx
 * ==========================================
 * DataEditorPanel 分支/语句覆盖深测
 *
 * 覆盖:
 * - 10 个 Tab 全切换 (含 counts 徽标)
 * - 模型管理: 新增(校验禁用/成功默认值)、编辑(校验错误分支/成功保存)、删除、
 *   搜索过滤(name/provider)、排序(字符串升/降 + 数值)、批量选择/全选/批量删除/取消选择、
 *   空态(暂无模型数据/无匹配结果)、刷新、重置(models)
 * - 节点管理: 新增/编辑/删除/重置(nodes)/状态选择
 * - Agent 管理: 新增(默认 name_cn)/编辑(is_active true→false)/删除/重置(agents)
 * - Dashboard store tabs: liveNodes / modelPerf / recentOps / radarData / modelDist / logsData
 *   各 tab 的 add/edit/delete/reset + 空态
 * - isMobile 视图分支 (ViewContext.Provider)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import React from "react";

// ── mocks ──
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

vi.mock("@yyc3-deepstack/core/view-context", () => ({
  // 真实 Context, 供测试包裹 Provider 覆盖 isMobile 分支
  ViewContext: React.createContext<{ isMobile: boolean } | null>(null),
}));

// db-queries: 内存 mock + 可注入数据
const dbState = vi.hoisted(() => ({
  models: [] as Array<Record<string, unknown>>,
  nodes: [] as Array<Record<string, unknown>>,
  agents: [] as Array<Record<string, unknown>>,
}));

vi.mock("@yyc3-deepstack/core/db-queries", () => ({
  getActiveModels: vi.fn(async () => ({ data: dbState.models, error: null })),
  getNodesStatus: vi.fn(async () => ({ data: dbState.nodes, error: null })),
  getAllAgents: vi.fn(async () => ({ data: dbState.agents, error: null })),
  addDbModel: vi.fn(),
  updateDbModel: vi.fn(),
  deleteDbModel: vi.fn(),
  addDbNode: vi.fn(),
  updateDbNode: vi.fn(),
  deleteDbNode: vi.fn(),
  addDbAgent: vi.fn(),
  updateDbAgent: vi.fn(),
  deleteDbAgent: vi.fn(),
  resetDbModels: vi.fn(),
  resetDbAgents: vi.fn(),
  resetDbNodes: vi.fn(),
}));

vi.mock("../components/ConfigExportCenter", () => ({
  ConfigExportCenter: () => <div data-testid="config-export-stub">ConfigExportCenter</div>,
}));

// 使用真实 dashboard-stores (localStorage) 与真实 useValidation, 覆盖内部分支
import { DataEditorPanel } from "../components/DataEditorPanel";
import {
  nodeStore, modelPerfStore, recentOpsStore, radarStore, modelDistStore, logStore,
} from "../stores/dashboard-stores";
import {
  getActiveModels, addDbModel, updateDbModel, deleteDbModel,
  addDbNode, updateDbNode, deleteDbNode,
  addDbAgent, updateDbAgent, deleteDbAgent,
  resetDbModels, resetDbNodes, resetDbAgents,
} from "@yyc3-deepstack/core/db-queries";
import { toast } from "sonner";
import { ViewContext } from "@yyc3-deepstack/core/view-context";
import type { Model, NodeStatusRecord, Agent } from "../types";

const M = (o: Partial<Model> & { id: string; name: string }): Model => ({
  provider: "OpenAI", tier: "primary", avg_latency_ms: 100, throughput: 1000,
  created_at: "2026-01-01T00:00:00Z", ...o,
}) as Model;
const N = (o: Partial<NodeStatusRecord> & { id: string; hostname: string }): NodeStatusRecord => ({
  gpu_util: 50, mem_util: 40, temp_celsius: 60, model_deployed: "GLM-4", active_tasks: 10,
  status: "active", ...o,
}) as NodeStatusRecord;
const A = (o: Partial<Agent> & { id: string; name: string }): Agent => ({
  name_cn: o.name, role: "general", description: "desc", is_active: true, ...o,
}) as Agent;

function renderPanel(opts?: { isMobile?: boolean }) {
  const value = opts?.isMobile ? { isMobile: true } : { isMobile: false };
  return render(
    <ViewContext.Provider value={value as never}>
      <DataEditorPanel />
    </ViewContext.Provider>,
  );
}

async function switchTab(label: string) {
  const btn = screen.getByText(label).closest("button");
  expect(btn, `tab ${label} 应存在`).toBeDefined();
  fireEvent.click(btn!);
}

/** 在包含 rowText 的行内找带指定 lucide 图标的按钮 */
function rowButton(rowText: string, iconClass: string): HTMLElement {
  const row = screen.getByText(rowText).closest("tr")!;
  const btn = Array.from(row.querySelectorAll("button")).find((b) => b.querySelector(`svg.${iconClass}`));
  expect(btn, `row ${rowText} 应有 ${iconClass} 按钮`).toBeDefined();
  return btn!;
}

async function seed(models: Model[] = [], nodes: NodeStatusRecord[] = [], agents: Agent[] = []) {
  dbState.models = models as unknown as Array<Record<string, unknown>>;
  dbState.nodes = nodes as unknown as Array<Record<string, unknown>>;
  dbState.agents = agents as unknown as Array<Record<string, unknown>>;
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  nodeStore.reset();
  modelPerfStore.reset();
  recentOpsStore.reset();
  radarStore.reset();
  modelDistStore.reset();
  logStore.reset();
  seed();
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe("DataEditorPanel — Header / Tabs / 搜索", () => {
  it("渲染标题、副标题与刷新/重置/新增按钮", async () => {
    renderPanel();
    expect(await screen.findByText("数据管理")).toBeInTheDocument();
    expect(screen.getByText("刷新")).toBeInTheDocument();
    expect(screen.getByText("重置")).toBeInTheDocument();
    expect(screen.getByText("新增")).toBeInTheDocument();
  });

  it("渲染全部 10 个 Tab", async () => {
    renderPanel();
    await screen.findByText("数据管理");
    for (const label of ["模型管理", "节点管理", "Agent 管理", "实时节点", "模型性能", "操作记录", "雷达数据", "模型分布", "日志管理", "配置中心"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it("models/nodes/agents Tab 显示数据计数徽标; store Tab 显示 store.count()", async () => {
    await seed([M({ id: "m1", name: "A" }), M({ id: "m2", name: "B" })],
      [N({ id: "n1", hostname: "h1" }), N({ id: "n2", hostname: "h2" }), N({ id: "n3", hostname: "h3" })],
      [A({ id: "a1", name: "x" })]);
    renderPanel();
    await screen.findByText("A");
    expect(screen.getByText("模型管理").closest("button")!.textContent).toContain("2");
    expect(screen.getByText("节点管理").closest("button")!.textContent).toContain("3");
    expect(screen.getByText("Agent 管理").closest("button")!.textContent).toContain("1");
    expect(screen.getByText("实时节点").closest("button")!.textContent).toContain(String(nodeStore.count()));
    expect(screen.getByText("日志管理").closest("button")!.textContent).toContain(String(logStore.count()));
    expect(screen.getByText("配置中心").closest("button")!.textContent).toBe("配置中心");
  });

  it("切换到配置中心 Tab: 隐藏搜索/刷新/重置/新增, 渲染 ConfigExportCenter", async () => {
    renderPanel();
    await screen.findByText("数据管理");
    await switchTab("配置中心");
    expect(screen.getByTestId("config-export-stub")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("搜索...")).toBeNull();
    expect(screen.queryByText("刷新")).toBeNull();
    expect(screen.queryByText("重置")).toBeNull();
    expect(screen.queryByText("新增")).toBeNull();
  });

  it("搜索框输入触发过滤 (按名称与 provider)", async () => {
    await seed([M({ id: "m1", name: "Alpha", provider: "Meta" }), M({ id: "m2", name: "Beta", provider: "Zhipu" })]);
    renderPanel();
    await screen.findByText("Alpha");
    const input = screen.getByPlaceholderText("搜索...");
    fireEvent.change(input, { target: { value: "zhipu" } });
    expect(screen.queryByText("Alpha")).toBeNull();
    expect(screen.getByText("Beta")).toBeInTheDocument();
    fireEvent.change(input, { target: { value: "alpha" } });
    expect(screen.getByText("Alpha")).toBeInTheDocument();
    expect(screen.queryByText("Beta")).toBeNull();
  });

  it("搜索无匹配 → 「无匹配结果」; 清空搜索恢复", async () => {
    await seed([M({ id: "m1", name: "Alpha" })]);
    renderPanel();
    await screen.findByText("Alpha");
    fireEvent.change(screen.getByPlaceholderText("搜索..."), { target: { value: "zzz" } });
    expect(screen.getByText("无匹配结果")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("搜索..."), { target: { value: "" } });
    expect(screen.getByText("Alpha")).toBeInTheDocument();
  });

  it("刷新按钮重新调用 loadData", async () => {
    renderPanel();
    await screen.findByText("数据管理");
    expect(getActiveModels).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText("刷新"));
    await waitFor(() => expect(getActiveModels).toHaveBeenCalledTimes(2));
  });

  it("isMobile=true 时新增表单使用 grid-cols-1 布局", async () => {
    await seed([M({ id: "m1", name: "Alpha" })]);
    renderPanel({ isMobile: true });
    await screen.findByText("Alpha");
    fireEvent.click(screen.getByText("新增"));
    const form = screen.getByText("新增模型").closest("div")!;
    expect(form.querySelector(".grid-cols-1")).not.toBeNull();
  });
});

describe("DataEditorPanel — 模型管理 CRUD", () => {
  it("空数据 → 「暂无模型数据」空态", async () => {
    renderPanel();
    await screen.findByText("数据管理");
    expect(await screen.findByText("暂无模型数据")).toBeInTheDocument();
  });

  it("新增模型: 名称为空时按钮禁用; 填写后添加成功 (默认 provider/tier/数值)", async () => {
    renderPanel();
    await screen.findByText("数据管理");
    fireEvent.click(screen.getByText("新增"));
    const form = screen.getByText("新增模型").closest("div")!;
    const addBtn = screen.getByText("添加").closest("button")!;
    expect(addBtn).toBeDisabled();
    fireEvent.change(form.querySelector("input[placeholder=\"模型名称 *\"]")!, { target: { value: "  GLM-5  " } });
    expect(addBtn).not.toBeDisabled();
    const tierSelect = form.querySelector("select")! as HTMLSelectElement;
    expect(tierSelect.value).toBe("standby");
    fireEvent.change(tierSelect, { target: { value: "secondary" } });
    fireEvent.click(addBtn);
    expect(addDbModel).toHaveBeenCalledWith(expect.objectContaining({
      name: "GLM-5",
      provider: "Custom",
      tier: "secondary",
      avg_latency_ms: 100,
      throughput: 500,
    }));
    expect(toast.success).toHaveBeenCalledWith("模型已添加", expect.any(Object));
    await waitFor(() => expect(screen.queryByText("新增模型")).toBeNull());
  });

  it("新增模型取消按钮关闭表单", async () => {
    renderPanel();
    await screen.findByText("数据管理");
    fireEvent.click(screen.getByText("新增"));
    fireEvent.click(screen.getAllByText("取消")[0]);
    expect(screen.queryByText("新增模型")).toBeNull();
  });

  it("编辑模型: 名称含非法字符 → 校验错误提示且不调用 updateDbModel", async () => {
    await seed([M({ id: "m1", name: "Alpha" })]);
    renderPanel();
    await screen.findByText("Alpha");
    const rowEl = screen.getByText("Alpha").closest("tr")!;
    fireEvent.click(rowButton("Alpha", "lucide-pen-line"));
    const nameInput = (rowEl.querySelectorAll("input")[1] as HTMLInputElement); // [0]=checkbox
    expect(nameInput.value).toBe("Alpha");
    fireEvent.change(nameInput, { target: { value: "bad<name" } });
    fireEvent.click(screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-check"))!);
    await waitFor(() => {
      expect(screen.getByText(/模型名称包含非法字符/)).toBeInTheDocument();
    });
    expect(updateDbModel).not.toHaveBeenCalled();
    // CellInput 错误态边框分支
    expect(nameInput.className).toContain("rgba(255,51,102");
    // 修正名称后可保存
    fireEvent.change(nameInput, { target: { value: "Fixed" } });
    fireEvent.click(screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-check"))!);
    await waitFor(() => expect(updateDbModel).toHaveBeenCalledWith("m1", expect.objectContaining({ name: "Fixed" })));
  });

  it("编辑模型: 延迟超出范围 → 校验错误; 修正后保存成功", async () => {
    await seed([M({ id: "m1", name: "Alpha", avg_latency_ms: 100 })]);
    renderPanel();
    await screen.findByText("Alpha");
    fireEvent.click(rowButton("Alpha", "lucide-pen-line"));
    const latency = screen.getAllByRole("spinbutton")[0] as HTMLInputElement;
    expect(latency.value).toBe("100");
    fireEvent.change(latency, { target: { value: "-5" } });
    fireEvent.click(screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-check"))!);
    await waitFor(() => expect(screen.getByText(/不能小于 0/)).toBeInTheDocument());
    expect(updateDbModel).not.toHaveBeenCalled();
    fireEvent.change(screen.getAllByRole("spinbutton")[0], { target: { value: "42" } });
    fireEvent.click(screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-check"))!);
    await waitFor(() => {
      expect(updateDbModel).toHaveBeenCalledWith("m1", expect.objectContaining({ avg_latency_ms: 42 }));
    });
    expect(toast.success).toHaveBeenCalledWith("模型已更新", expect.any(Object));
  });

  it("编辑模型: 修改 provider/throughput 并保存; 取消编辑恢复展示态", async () => {
    await seed([M({ id: "m1", name: "Alpha", provider: "Meta", throughput: 1000 })]);
    renderPanel();
    await screen.findByText("Alpha");
    const rowEl2 = screen.getByText("Alpha").closest("tr")!;
    fireEvent.click(rowButton("Alpha", "lucide-pen-line"));
    fireEvent.change((rowEl2.querySelectorAll("input")[2] as HTMLInputElement), { target: { value: "Zhipu" } }); // [0]=checkbox,[1]=name
    fireEvent.change(rowEl2.querySelectorAll("input[type=number]")[1], { target: { value: "777" } });
    fireEvent.click(screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-check"))!);
    await waitFor(() => {
      expect(updateDbModel).toHaveBeenCalledWith("m1", expect.objectContaining({ provider: "Zhipu", throughput: 777 }));
    });
    // 再进入编辑后取消
    fireEvent.click(rowButton("Alpha", "lucide-pen-line"));
    fireEvent.click(screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-x"))!);
    await waitFor(() => expect(screen.getByText("Alpha")).toBeInTheDocument());
  });

  it("删除模型: 调用 deleteDbModel + toast", async () => {
    await seed([M({ id: "m1", name: "Alpha" })]);
    renderPanel();
    await screen.findByText("Alpha");
    fireEvent.click(rowButton("Alpha", "lucide-trash2"));
    expect(deleteDbModel).toHaveBeenCalledWith("m1");
    expect(toast.success).toHaveBeenCalledWith("模型已删除", expect.any(Object));
  });

  it("行 checkbox 单选 → 批量操作栏出现; 取消选择清空", async () => {
    await seed([M({ id: "m1", name: "Alpha" })]);
    renderPanel();
    await screen.findByText("Alpha");
    fireEvent.click(screen.getAllByRole("checkbox")[1]);
    expect(screen.getByText("已选 1 项")).toBeInTheDocument();
    fireEvent.click(screen.getByText("取消选择"));
    expect(screen.queryByText("已选 1 项")).toBeNull();
  });

  it("批量删除: 调用 deleteDbModel 并清空选择", async () => {
    await seed([M({ id: "m1", name: "A" }), M({ id: "m2", name: "B" })]);
    renderPanel();
    await screen.findByText("A");
    fireEvent.click(screen.getAllByRole("checkbox")[1]);
    fireEvent.click(screen.getAllByRole("checkbox")[2]);
    expect(screen.getByText("已选 2 项")).toBeInTheDocument();
    fireEvent.click(screen.getByText("批量删除"));
    expect(deleteDbModel).toHaveBeenCalledWith("m1");
    expect(deleteDbModel).toHaveBeenCalledWith("m2");
    await waitFor(() => expect(screen.queryByText("已选 2 项")).toBeNull());
  });

  it("表头全选 checkbox: 未全选 → 全选; 已全选 → 清空", async () => {
    await seed([M({ id: "m1", name: "A" }), M({ id: "m2", name: "B" })]);
    renderPanel();
    await screen.findByText("A");
    const headerCb = screen.getAllByRole("checkbox")[0] as HTMLInputElement;
    expect(headerCb.checked).toBe(false);
    fireEvent.click(headerCb);
    expect(screen.getByText("已选 2 项")).toBeInTheDocument();
    expect((screen.getAllByRole("checkbox")[0] as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getAllByRole("checkbox")[0]);
    expect(screen.queryByText("已选 2 项")).toBeNull();
  });

  it("排序: 名称字符串升/降序; 延迟数值升/降序", async () => {
    await seed([
      M({ id: "m1", name: "Charlie", avg_latency_ms: 300 }),
      M({ id: "m2", name: "Alpha", avg_latency_ms: 900 }),
      M({ id: "m3", name: "Bravo", avg_latency_ms: 100 }),
    ]);
    renderPanel();
    await screen.findByText("Charlie");
    const names = () => screen.getAllByRole("cell")
      .filter((c) => ["Charlie", "Alpha", "Bravo"].includes(c.textContent || ""))
      .map((c) => c.textContent);
    const lats = () => screen.getAllByRole("cell")
      .filter((c) => ["100", "300", "900"].includes(c.textContent || ""))
      .map((c) => c.textContent);
    fireEvent.click(screen.getByText("名称"));
    expect(names()).toEqual(["Alpha", "Bravo", "Charlie"]);
    fireEvent.click(screen.getByText("名称"));
    expect(names()).toEqual(["Charlie", "Bravo", "Alpha"]);
    fireEvent.click(screen.getByText("延迟(ms)"));
    expect(lats()).toEqual(["100", "300", "900"]);
    fireEvent.click(screen.getByText("延迟(ms)"));
    expect(lats()).toEqual(["900", "300", "100"]);
  });

  it("Tab 点击会重置编辑/新增/搜索/选择状态", async () => {
    await seed([M({ id: "m1", name: "Alpha" })]);
    renderPanel();
    await screen.findByText("Alpha");
    fireEvent.click(screen.getByText("新增"));
    fireEvent.click(screen.getAllByRole("checkbox")[1]);
    expect(screen.getByText("已选 1 项")).toBeInTheDocument();
    await switchTab("节点管理");
    await switchTab("模型管理");
    await waitFor(() => expect(screen.queryByText("已选 1 项")).toBeNull());
    expect(screen.queryByText("新增模型")).toBeNull();
    expect((screen.getByPlaceholderText("搜索...") as HTMLInputElement).value).toBe("");
  });
});

describe("DataEditorPanel — 节点管理", () => {
  it("空态 + 新增节点成功 (默认 temp=40)", async () => {
    renderPanel();
    await screen.findByText("数据管理");
    await switchTab("节点管理");
    expect(screen.getByText("暂无节点数据")).toBeInTheDocument();
    fireEvent.click(screen.getByText("新增"));
    const form = screen.getByText("新增节点").closest("div")!;
    const addBtn = screen.getByText("添加").closest("button")!;
    expect(addBtn).toBeDisabled();
    fireEvent.change(form.querySelector("input[placeholder=\"主机名 *\"]")!, { target: { value: "GPU-NEW-01" } });
    fireEvent.change(form.querySelector("input[placeholder=\"GPU%\"]")!, { target: { value: "88" } });
    expect(addBtn).not.toBeDisabled();
    fireEvent.click(addBtn);
    expect(addDbNode).toHaveBeenCalledWith(expect.objectContaining({
      hostname: "GPU-NEW-01", gpu_util: 88, mem_util: 0, temp_celsius: 40, status: "active",
    }));
    expect(toast.success).toHaveBeenCalledWith("节点已添加", expect.any(Object));
  });

  it("编辑节点: 状态 select + 保存调用 updateDbNode", async () => {
    await seed([], [N({ id: "n1", hostname: "GPU-A100-01", status: "active", gpu_util: 87 })]);
    renderPanel();
    await switchTab("节点管理");
    await screen.findByText("GPU-A100-01");
    fireEvent.click(rowButton("GPU-A100-01", "lucide-pen-line"));
    const selects = screen.getAllByRole("combobox");
    expect((selects[0] as HTMLSelectElement).value).toBe("active");
    fireEvent.change(selects[0], { target: { value: "warning" } });
    fireEvent.click(screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-check"))!);
    await waitFor(() => {
      expect(updateDbNode).toHaveBeenCalledWith("n1", expect.objectContaining({ status: "warning", gpu_util: 87 }));
    });
    expect(toast.success).toHaveBeenCalledWith("节点已更新", expect.any(Object));
  });

  it("删除节点 + 展示态渲染 (GPU%/内存%/温度/任务数/状态)", async () => {
    await seed([], [N({ id: "n1", hostname: "GPU-A100-01", gpu_util: 87, mem_util: 72, temp_celsius: 68, active_tasks: 128, model_deployed: "GLM-4", status: "warning" })]);
    renderPanel();
    await switchTab("节点管理");
    await screen.findByText("GPU-A100-01");
    expect(screen.getByText("87%")).toBeInTheDocument();
    expect(screen.getByText("72%")).toBeInTheDocument();
    expect(screen.getByText("68°C")).toBeInTheDocument();
    expect(screen.getByText("128")).toBeInTheDocument();
    expect(screen.getByText("warning")).toBeInTheDocument();
    expect(screen.getByText("GLM-4")).toBeInTheDocument();
    fireEvent.click(rowButton("GPU-A100-01", "lucide-trash2"));
    expect(deleteDbNode).toHaveBeenCalledWith("n1");
    expect(toast.success).toHaveBeenCalledWith("节点已删除", expect.any(Object));
  });

  it("模型部署为空 → 显示 '-'", async () => {
    await seed([], [N({ id: "n1", hostname: "h1", model_deployed: "" })]);
    renderPanel();
    await switchTab("节点管理");
    await screen.findByText("h1");
    expect(screen.getByText("-")).toBeInTheDocument();
  });

  it("重置按钮在节点 Tab → resetDbNodes", async () => {
    renderPanel();
    await screen.findByText("数据管理");
    await switchTab("节点管理");
    fireEvent.click(screen.getByText("重置"));
    expect(resetDbNodes).toHaveBeenCalledTimes(1);
    expect(toast.info).toHaveBeenCalledWith("已恢复默认数据", expect.any(Object));
  });
});

describe("DataEditorPanel — Agent 管理", () => {
  it("新增 Agent: name_cn 缺省时取 name; 默认 role/general", async () => {
    renderPanel();
    await screen.findByText("数据管理");
    await switchTab("Agent 管理");
    fireEvent.click(screen.getByText("新增"));
    const form = screen.getByText("新增 Agent").closest("div")!;
    const addBtn = screen.getByText("添加").closest("button")!;
    expect(addBtn).toBeDisabled();
    fireEvent.change(form.querySelector("input[placeholder=\"英文名 *\"]")!, { target: { value: "planner" } });
    fireEvent.change(form.querySelector("input[placeholder=\"角色 (coding/analysis...)\"]")!, { target: { value: "planning" } });
    fireEvent.click(addBtn);
    expect(addDbAgent).toHaveBeenCalledWith(expect.objectContaining({
      name: "planner", name_cn: "planner", role: "planning", is_active: true,
    }));
  });

  it("编辑 Agent: is_active true→false 保存", async () => {
    await seed([], [], [A({ id: "a1", name: "orchestrator", name_cn: "编排器", is_active: true })]);
    renderPanel();
    await switchTab("Agent 管理");
    await screen.findByText("orchestrator");
    expect(screen.getByText("启用")).toBeInTheDocument();
    fireEvent.click(rowButton("orchestrator", "lucide-pen-line"));
    const selects = screen.getAllByRole("combobox");
    expect((selects[0] as HTMLSelectElement).value).toBe("true");
    fireEvent.change(selects[0], { target: { value: "false" } });
    fireEvent.click(screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-check"))!);
    await waitFor(() => {
      expect(updateDbAgent).toHaveBeenCalledWith("a1", expect.objectContaining({ is_active: false }));
    });
  });

  it("删除 Agent + 禁用态展示", async () => {
    await seed([], [], [A({ id: "a1", name: "monitor", name_cn: "监视器", is_active: false })]);
    renderPanel();
    await switchTab("Agent 管理");
    await screen.findByText("monitor");
    expect(screen.getByText("禁用")).toBeInTheDocument();
    fireEvent.click(rowButton("monitor", "lucide-trash2"));
    expect(deleteDbAgent).toHaveBeenCalledWith("a1");
  });

  it("Agent 空态文案 + 重置 (agents Tab)", async () => {
    renderPanel();
    await screen.findByText("数据管理");
    await switchTab("Agent 管理");
    expect(screen.getByText("暂无 Agent 数据")).toBeInTheDocument();
    fireEvent.click(screen.getByText("重置"));
    expect(resetDbAgents).toHaveBeenCalledTimes(1);
  });
});

describe("DataEditorPanel — 实时节点 Tab (nodeStore)", () => {
  it("渲染 store 数据 + 新增/删除/重置", async () => {
    renderPanel();
    await screen.findByText("数据管理");
    await switchTab("实时节点");
    expect(screen.getByText("GPU-A100-01")).toBeInTheDocument();
    expect(screen.getByText(/Dashboard 实时节点/)).toBeInTheDocument();
    // 新增
    fireEvent.click(screen.getByText("新增"));
    const card = screen.getByText(/Dashboard 实时节点/).closest("div")!.parentElement!;
    const addBtn = screen.getByText("添加").closest("button")!;
    expect(addBtn).toBeDisabled();
    fireEvent.change(card.querySelector("input[placeholder=\"节点ID *\"]")!, { target: { value: "GPU-TEST-99" } });
    fireEvent.change(card.querySelector("input[placeholder=\"GPU%\"]")!, { target: { value: "66" } });
    fireEvent.click(addBtn);
    const added = nodeStore.getAll().find((n) => n.id === "GPU-TEST-99");
    expect(added).toBeDefined();
    expect(added!.gpu).toBe(66);
    expect(added!.temp).toBe(40);
    expect(toast.success).toHaveBeenCalledWith("实时节点已添加", expect.any(Object));
    // 删除 (第一行 GPU-TEST-99 之后任意一行)
    fireEvent.click(rowButton("GPU-TEST-99", "lucide-trash2"));
    expect(nodeStore.getAll().find((n) => n.id === "GPU-TEST-99")).toBeUndefined();
    expect(toast.success).toHaveBeenCalledWith("已删除", expect.any(Object));
    // 重置 (Tab 内局部重置按钮, 而非 Header 的重置)
    const liveCard = screen.getByText(/Dashboard 实时节点/).closest("div.relative.rounded-xl")!;
    const resetBtn = Array.from(liveCard.querySelectorAll("button")).find((b) => b.textContent!.includes("重置"));
    fireEvent.click(resetBtn!);
    expect(nodeStore.getAll().some((n) => n.id === "GPU-A100-01")).toBe(true);
    expect(toast.info).toHaveBeenCalledWith("已恢复默认");
  });

  it("编辑实时节点并保存 (store.update)", async () => {
    renderPanel();
    await screen.findByText("数据管理");
    await switchTab("实时节点");
    fireEvent.click(rowButton("GPU-A100-01", "lucide-pen-line"));
    const gpuInput = screen.getAllByRole("spinbutton")[0] as HTMLInputElement;
    expect(gpuInput.value).toBe("87");
    fireEvent.change(gpuInput, { target: { value: "99" } });
    fireEvent.click(screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-check"))!);
    expect(nodeStore.getById("GPU-A100-01")!.gpu).toBe(99);
    expect(toast.success).toHaveBeenCalledWith("实时节点已更新", expect.any(Object));
  });

  it("搜索过滤实时节点 (id/model) + 空态", async () => {
    renderPanel();
    await screen.findByText("数据管理");
    await switchTab("实时节点");
    fireEvent.change(screen.getByPlaceholderText("搜索..."), { target: { value: "H100" } });
    expect(screen.getByText("GPU-H100-01")).toBeInTheDocument();
    expect(screen.queryByText("GPU-A100-01")).toBeNull();
    fireEvent.change(screen.getByPlaceholderText("搜索..."), { target: { value: "no-such" } });
    expect(screen.getByText("暂无数据")).toBeInTheDocument();
  });
});

describe("DataEditorPanel — 模型性能 Tab (modelPerfStore)", () => {
  it("渲染 + 新增 + 编辑保存 (accuracy 浮点解析) + 删除 + 重置", async () => {
    renderPanel();
    await screen.findByText("数据管理");
    await switchTab("模型性能");
    expect(screen.getByText("LLaMA-70B")).toBeInTheDocument();
    expect(screen.getByText(/Dashboard 模型性能对比/)).toBeInTheDocument();
    // 新增
    fireEvent.click(screen.getByText("新增"));
    const card = screen.getByText(/Dashboard 模型性能对比/).closest("div")!.parentElement!;
    fireEvent.change(card.querySelector("input[placeholder=\"模型名称 *\"]")!, { target: { value: "Test-Model" } });
    fireEvent.change(card.querySelector("input[placeholder=\"准确率\"]")!, { target: { value: "88.5" } });
    fireEvent.click(screen.getByText("添加"));
    const added = modelPerfStore.getAll().find((m) => m.model === "Test-Model");
    expect(added!.accuracy).toBeCloseTo(88.5);
    expect(added!.speed).toBe(80);
    // 编辑 (定位到 Test-Model 行)
    fireEvent.click(rowButton("Test-Model", "lucide-pen-line"));
    const inputs = screen.getAllByRole("spinbutton") as HTMLInputElement[];
    expect(inputs[0].value).toBe("88.5");
    fireEvent.change(inputs[0], { target: { value: "99.9" } });
    fireEvent.click(screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-check"))!);
    expect(modelPerfStore.getAll().find((m) => m.model === "Test-Model")!.accuracy).toBeCloseTo(99.9);
    // 删除
    fireEvent.click(rowButton("Test-Model", "lucide-trash2"));
    expect(modelPerfStore.getAll().some((m) => m.model === "Test-Model")).toBe(false);
    // 重置
    fireEvent.click(screen.getAllByRole("button").find((b) => b.textContent!.includes("重置"))!);
    expect(modelPerfStore.count()).toBe(5);
  });
});

describe("DataEditorPanel — 操作记录 Tab (recentOpsStore)", () => {
  it("渲染 + 新增 (默认 user=admin, status=success) + 编辑 (状态 select) + 删除 + 重置", async () => {
    renderPanel();
    await screen.findByText("数据管理");
    await switchTab("操作记录");
    expect(screen.getByText("模型部署")).toBeInTheDocument();
    expect(screen.getByText(/Dashboard 最近操作/)).toBeInTheDocument();
    fireEvent.click(screen.getByText("新增"));
    const card = screen.getByText(/Dashboard 最近操作/).closest("div")!.parentElement!;
    fireEvent.change(card.querySelector("input[placeholder=\"操作类型 *\"]")!, { target: { value: "模型下线" } });
    fireEvent.change(card.querySelector("input[placeholder=\"用户\"]")!, { target: { value: "tester" } });
    fireEvent.click(screen.getByText("添加"));
    const added = recentOpsStore.getAll().find((o) => o.action === "模型下线");
    expect(added!.user).toBe("tester");
    expect(added!.status).toBe("success");
    // 编辑 (定位行): 状态改成 error
    fireEvent.click(rowButton("模型下线", "lucide-pen-line"));
    fireEvent.change(screen.getAllByRole("combobox")[0], { target: { value: "error" } });
    fireEvent.click(screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-check"))!);
    expect(recentOpsStore.getAll().find((o) => o.action === "模型下线")!.status).toBe("error");
    // 删除 + 重置
    fireEvent.click(rowButton("模型下线", "lucide-trash2"));
    expect(recentOpsStore.getAll().some((o) => o.action === "模型下线")).toBe(false);
    fireEvent.click(screen.getAllByRole("button").find((b) => b.textContent!.includes("重置"))!);
    expect(recentOpsStore.count()).toBe(5);
  });

  it("搜索过滤 action/target + 空态「暂无操作记录」", async () => {
    renderPanel();
    await screen.findByText("数据管理");
    await switchTab("操作记录");
    fireEvent.change(screen.getByPlaceholderText("搜索..."), { target: { value: "Batch" } });
    expect(screen.getByText("推理任务")).toBeInTheDocument();
    expect(screen.queryByText("模型部署")).toBeNull();
    fireEvent.change(screen.getByPlaceholderText("搜索..."), { target: { value: "@@@@" } });
    expect(screen.getByText("暂无操作记录")).toBeInTheDocument();
  });
});

describe("DataEditorPanel — 雷达数据 Tab (radarStore)", () => {
  it("渲染 + 差值正负号 + 新增/编辑/删除/重置", async () => {
    renderPanel();
    await screen.findByText("数据管理");
    await switchTab("雷达数据");
    expect(screen.getByText("inferenceSpeed")).toBeInTheDocument();
    expect(screen.getByText("+7")).toBeInTheDocument();
    expect(screen.getByText("-6")).toBeInTheDocument();
    // 新增
    fireEvent.click(screen.getByText("新增"));
    const card = screen.getByText(/Dashboard 雷达对比数据/).closest("div")!.parentElement!;
    fireEvent.change(card.querySelector("input[placeholder=\"指标名称 (英文) *\"]")!, { target: { value: "newMetric" } });
    fireEvent.change(card.querySelector("input[placeholder=\"方案 A 分值\"]")!, { target: { value: "70" } });
    fireEvent.click(screen.getByText("添加"));
    const added = radarStore.getAll().find((r) => r.metric === "newMetric");
    expect(added!.A).toBe(70);
    expect(added!.B).toBe(75);
    // 编辑 (定位行)
    fireEvent.click(rowButton("newMetric", "lucide-pen-line"));
    fireEvent.change(screen.getAllByRole("spinbutton")[0], { target: { value: "100" } });
    fireEvent.click(screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-check"))!);
    expect(radarStore.getAll().find((r) => r.metric === "newMetric")!.A).toBe(100);
    // 删除 + 重置
    fireEvent.click(rowButton("newMetric", "lucide-trash2"));
    expect(radarStore.getAll().some((r) => r.metric === "newMetric")).toBe(false);
    fireEvent.click(screen.getAllByRole("button").find((b) => b.textContent!.includes("重置"))!);
    expect(radarStore.count()).toBe(6);
  });

  it("空态「暂无雷达数据」", async () => {
    renderPanel();
    await screen.findByText("数据管理");
    radarStore.getAll().forEach((r) => radarStore.remove(r.id));
    await switchTab("雷达数据");
    expect(screen.getByText("暂无雷达数据")).toBeInTheDocument();
  });
});

describe("DataEditorPanel — 模型分布 Tab (modelDistStore)", () => {
  it("渲染 + 总计/占比条 + 新增(默认 value=10)/编辑/删除/重置 + 空态", async () => {
    renderPanel();
    await screen.findByText("数据管理");
    await switchTab("模型分布");
    expect(screen.getByText("总计: 100")).toBeInTheDocument();
    expect(screen.getByText("35.0%")).toBeInTheDocument();
    // 新增
    fireEvent.click(screen.getByText("新增"));
    const card = screen.getByText(/Dashboard 模型分布/).closest("div.relative.rounded-xl")!;
    fireEvent.change(card.querySelector("input[placeholder=\"模型名称 *\"]")!, { target: { value: "New-Dist" } });
    fireEvent.click(screen.getByText("添加"));
    expect(modelDistStore.getAll().find((m) => m.name === "New-Dist")!.value).toBe(10);
    // 编辑 (定位行)
    fireEvent.click(rowButton("New-Dist", "lucide-pen-line"));
    fireEvent.change(screen.getAllByRole("spinbutton")[0], { target: { value: "25" } });
    fireEvent.click(screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-check"))!);
    expect(modelDistStore.getAll().find((m) => m.name === "New-Dist")!.value).toBe(25);
    // 删除 + 重置
    fireEvent.click(rowButton("New-Dist", "lucide-trash2"));
    expect(modelDistStore.getAll().some((m) => m.name === "New-Dist")).toBe(false);
    fireEvent.click(screen.getAllByRole("button").find((b) => b.textContent!.includes("重置"))!);
    expect(modelDistStore.count()).toBe(5);
    // 清空后切换 Tab 重挂载 → 空态
    modelDistStore.getAll().slice().forEach((m) => modelDistStore.remove(m.id));
    await switchTab("雷达数据");
    await switchTab("模型分布");
    expect(screen.getByText("暂无分布数据")).toBeInTheDocument();
  });
});

describe("DataEditorPanel — 日志管理 Tab (logStore)", () => {
  it("渲染 (级别徽标/条数) + 新增(默认 level=info, source=system) + 编辑 + 删除 + 重置", async () => {
    renderPanel();
    await screen.findByText("数据管理");
    await switchTab("日志管理");
    expect(screen.getByText(/Dashboard 日志数据/)).toBeInTheDocument();
    expect(screen.getByText("FATAL")).toBeInTheDocument();
    expect(screen.getByText(/15 条/)).toBeInTheDocument();
    // 新增
    fireEvent.click(screen.getByText("新增"));
    const card = screen.getByText(/Dashboard 日志数据/).closest("div.relative.rounded-xl")!;
    fireEvent.change(card.querySelector("select")!, { target: { value: "error" } });
    fireEvent.change(card.querySelector("input[placeholder=\"来源 (如 GPU-A100-01)\"]")!, { target: { value: "test-src" } });
    fireEvent.change(card.querySelector("input[placeholder=\"日志内容 *\"]")!, { target: { value: "测试日志" } });
    fireEvent.click(screen.getByText("添加"));
    const added = logStore.getAll().find((l) => l.message === "测试日志");
    expect(added!.level).toBe("error");
    expect(added!.source).toBe("test-src");
    // 编辑 (定位行): level 改 warn
    fireEvent.click(rowButton("测试日志", "lucide-pen-line"));
    const sel = screen.getAllByRole("combobox")[0] as HTMLSelectElement;
    expect(sel.value).toBe("error");
    fireEvent.change(sel, { target: { value: "warn" } });
    fireEvent.click(screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-check"))!);
    expect(logStore.getAll().find((l) => l.message === "测试日志")!.level).toBe("warn");
    // 删除 + 重置
    fireEvent.click(rowButton("测试日志", "lucide-trash2"));
    expect(logStore.getAll().some((l) => l.message === "测试日志")).toBe(false);
    fireEvent.click(screen.getAllByRole("button").find((b) => b.textContent!.includes("重置"))!);
    expect(logStore.count()).toBe(15);
  });

  it("搜索 (message/source/level) + 空态「暂无日志数据」", async () => {
    renderPanel();
    await screen.findByText("数据管理");
    await switchTab("日志管理");
    fireEvent.change(screen.getByPlaceholderText("搜索..."), { target: { value: "FATAL" } });
    expect(screen.getByText("GPU 驱动崩溃, 节点进入降级模式")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("搜索..."), { target: { value: "@@@@" } });
    expect(screen.getByText("暂无日志数据")).toBeInTheDocument();
  });
});

describe("DataEditorPanel — 重置分发 (models Tab)", () => {
  it("models Tab 重置 → resetDbModels", async () => {
    renderPanel();
    await screen.findByText("数据管理");
    fireEvent.click(screen.getByText("重置"));
    expect(resetDbModels).toHaveBeenCalledTimes(1);
    expect(resetDbNodes).not.toHaveBeenCalled();
    expect(resetDbAgents).not.toHaveBeenCalled();
  });
});
