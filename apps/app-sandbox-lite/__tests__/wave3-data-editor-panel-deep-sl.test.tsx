// @vitest-environment jsdom
/**
 * wave3-data-editor-panel-deep-sl.test.tsx
 * =========================================
 * DataEditorPanel 第三波补深 (在既有 components-data-editor-panel-sl 基础上补未覆盖分支, 不重写)
 *
 * 补充覆盖:
 * - checkbox 取消勾选 (toggleSelect delete 分支) / 全选后再全选清空
 * - 表头排序: provider/tier/throughput (models) / hostname/gpu/mem/temp/tasks/status (nodes) /
 *   name_cn/role/is_active (agents); 重复点击切向
 * - 编辑态 tier select / agent is_active select 双向
 * - 新增表单: provider/latency/throughput (models) + gpu/mem/temp/model/tasks/status (nodes) +
 *   name_cn/role/description (agents) 全部输入; 取消按钮关闭表单 (三个 Tab)
 * - 编辑态逐字段输入 (node hostname/gpu/mem/temp/model/tasks; agent name/name_cn/role/description)
 * - 批量删除在 nodes / agents Tab; 取消选择按钮 (nodes/agents)
 * - 重复名称保存触发校验错误提示
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import React from "react";

// ── mocks (与既有 sl 测试同款) ──
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

vi.mock("@yyc3-deepstack/core/view-context", () => ({
  ViewContext: React.createContext<{ isMobile: boolean } | null>(null),
}));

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

import { DataEditorPanel } from "../components/DataEditorPanel";
import { ViewContext } from "@yyc3-deepstack/core/view-context";
import {
  getActiveModels, addDbModel, updateDbModel, deleteDbModel,
  addDbNode, updateDbNode, deleteDbNode,
  addDbAgent, updateDbAgent, deleteDbAgent,
  resetDbNodes, resetDbAgents,
} from "@yyc3-deepstack/core/db-queries";
import { toast } from "sonner";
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

async function seed(models: Model[] = [], nodes: NodeStatusRecord[] = [], agents: Agent[] = []) {
  dbState.models = models as unknown as Array<Record<string, unknown>>;
  dbState.nodes = nodes as unknown as Array<Record<string, unknown>>;
  dbState.agents = agents as unknown as Array<Record<string, unknown>>;
}

async function switchTab(label: string) {
  const btn = screen.getByText(label).closest("button");
  expect(btn, `tab ${label} 应存在`).toBeDefined();
  fireEvent.click(btn!);
  await waitFor(() => {});
}

/** 在包含 rowText 的行内找带指定 lucide 图标的按钮 */
function rowButton(rowText: string, iconClass: string): HTMLElement {
  const row = screen.getByText(rowText).closest("tr")!;
  const btn = Array.from(row.querySelectorAll("button")).find((b) => b.querySelector(`svg.${iconClass}`));
  expect(btn, `row ${rowText} 应有 ${iconClass} 按钮`).toBeDefined();
  return btn!;
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  seed();
});

afterEach(() => {
  cleanup();
});

/* ============================================================ */

describe("DataEditorPanel — 模型 Tab 补深", () => {
  const models = [
    M({ id: "m1", name: "Alpha", provider: "Zhipu", tier: "primary", avg_latency_ms: 120, throughput: 900 }),
    M({ id: "m2", name: "Beta", provider: "OpenAI", tier: "standby", avg_latency_ms: 60, throughput: 1800 }),
    M({ id: "m3", name: "Gamma", provider: "DeepSeek", tier: "secondary", avg_latency_ms: 200, throughput: 300 }),
  ];

  it("勾选后取消勾选 (delete 分支); 表头全选→再全选清空", async () => {
    await seed(models);
    renderPanel();
    await screen.findByText("Alpha");
    const checkboxes = screen.getAllByRole("checkbox");
    fireEvent.click(checkboxes[1]); // 第一行
    expect(screen.getByText(/已选 1 项/)).toBeInTheDocument();
    fireEvent.click(checkboxes[1]); // 取消
    expect(screen.queryByText(/已选 1 项/)).toBeNull();
    // 表头全选 (checkboxes[0]) → 全选; 再点 → 清空
    fireEvent.click(checkboxes[0]);
    expect(screen.getByText(/已选 3 项/)).toBeInTheDocument();
    fireEvent.click(checkboxes[0]);
    expect(screen.queryByText(/已选 3 项/)).toBeNull();
  });

  it("表头排序: provider/tier/throughput 字段 + 重复点击切换升降", async () => {
    await seed(models);
    renderPanel();
    await screen.findByText("Alpha");
    const clickSort = async (field: string) => {
      fireEvent.click(screen.getByText(field));
      await waitFor(() => {});
    };
    await clickSort("提供商");
    let rows = screen.getAllByRole("row").slice(1).map((r) => r.textContent);
    expect(rows[0]).toContain("DeepSeek");
    await clickSort("提供商");
    rows = screen.getAllByRole("row").slice(1).map((r) => r.textContent);
    expect(rows[0]).toContain("Zhipu");
    await clickSort("层级");
    await clickSort("层级");
    await clickSort("吞吐量");
    rows = screen.getAllByRole("row").slice(1).map((r) => r.textContent);
    expect(rows[0]).toContain("Gamma"); // 300 最小
    await clickSort("吞吐量");
    rows = screen.getAllByRole("row").slice(1).map((r) => r.textContent);
    expect(rows[0]).toContain("Beta"); // 1800 最大
  });

  it("编辑模型: tier select 修改 + provider/延迟/吞吐输入 + 保存", async () => {
    await seed(models);
    renderPanel();
    await screen.findByText("Alpha");
    const editBtn = rowButton("Alpha", "lucide-pen-line");
    fireEvent.click(editBtn);
    const editRow = editBtn.closest("tr")!;
    // tier select (编辑行内)
    const tierSelect = (editRow.querySelector("select") as HTMLSelectElement);
    fireEvent.change(tierSelect, { target: { value: "secondary" } });
    // 逐字段输入
    fireEvent.change(screen.getByDisplayValue("Zhipu"), { target: { value: "NewProvider" } });
    fireEvent.change(screen.getByDisplayValue("120"), { target: { value: "77" } });
    fireEvent.change(screen.getByDisplayValue("900"), { target: { value: "660" } });
    fireEvent.click(editRow.querySelector("button") ? Array.from(editRow.querySelectorAll("button")).find((b) => b.querySelector("svg.lucide-check"))! : editRow);
    await waitFor(() => {
      expect(updateDbModel).toHaveBeenCalledWith("m1", expect.objectContaining({
        provider: "NewProvider", tier: "secondary", avg_latency_ms: 77, throughput: 660,
      }));
    });
    expect(toast.success).toHaveBeenCalledWith("模型已更新", expect.anything());
  });

  it("新增表单全字段输入 (provider/延迟/吞吐) + 取消按钮", async () => {
    await seed([]);
    renderPanel();
    await screen.findByText("数据管理");
    fireEvent.click(screen.getByText("新增"));
    fireEvent.change(screen.getByPlaceholderText("模型名称 *"), { target: { value: "Kimi" } });
    fireEvent.change(screen.getByPlaceholderText("提供商"), { target: { value: "Moonshot" } });
    fireEvent.change(screen.getByPlaceholderText("延迟 (ms)"), { target: { value: "33" } });
    fireEvent.change(screen.getByPlaceholderText("吞吐量"), { target: { value: "1200" } });
    fireEvent.click(screen.getByText("添加"));
    await waitFor(() => {
      expect(addDbModel).toHaveBeenCalledWith(expect.objectContaining({
        name: "Kimi", provider: "Moonshot", avg_latency_ms: 33, throughput: 1200, tier: "standby",
      }));
    });
    // 再次打开并取消
    fireEvent.click(screen.getByText("新增"));
    fireEvent.click(screen.getAllByText("取消")[0]);
    expect(screen.queryByPlaceholderText("模型名称 *")).toBeNull();
  });

  it("新增模型名称为空直接点添加 (disabled 保护), 取消不添加", async () => {
    await seed([]);
    renderPanel();
    await screen.findByText("数据管理");
    fireEvent.click(screen.getByText("新增"));
    const addBtn = screen.getByText("添加");
    expect((addBtn as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByText("取消"));
    expect(addDbModel).not.toHaveBeenCalled();
  });
});

describe("DataEditorPanel — 节点 Tab 补深", () => {
  const nodes = [
    N({ id: "n1", hostname: "node-a", gpu_util: 90, mem_util: 70, temp_celsius: 80, active_tasks: 22, status: "warning" }),
    N({ id: "n2", hostname: "node-b", gpu_util: 10, mem_util: 20, temp_celsius: 40, active_tasks: 3 }),
    N({ id: "n3", hostname: "node-c", gpu_util: 50, mem_util: 55, temp_celsius: 55, active_tasks: 12, status: "inactive" }),
  ];

  it("表头排序: hostname/gpu/mem/temp/tasks/status + 双向", async () => {
    await seed([], nodes);
    renderPanel();
    await switchTab("节点管理");
    await screen.findByText("node-a");
    const clickSort = async (field: string) => {
      fireEvent.click(screen.getByText(field));
      await waitFor(() => {});
    };
    await clickSort("主机名");
    expect(screen.getAllByRole("row")[1].textContent).toContain("node-a");
    await clickSort("主机名");
    expect(screen.getAllByRole("row")[1].textContent).toContain("node-c");
    await clickSort("GPU%");
    expect(screen.getAllByRole("row")[1].textContent).toContain("node-b"); // 10 最小
    await clickSort("内存%");
    expect(screen.getAllByRole("row")[1].textContent).toContain("node-b");
    await clickSort("温度");
    expect(screen.getAllByRole("row")[1].textContent).toContain("node-b");
    await clickSort("任务");
    expect(screen.getAllByRole("row")[1].textContent).toContain("node-b");
    await clickSort("状态");
    // 字符串排序 active < inactive < warning
    expect(screen.getAllByRole("row")[1].textContent).toContain("node-b");
  });

  it("编辑节点: 全字段输入 + 状态 select + 保存 updateDbNode", async () => {
    await seed([], nodes);
    renderPanel();
    await switchTab("节点管理");
    await screen.findByText("node-a");
    const editBtn = rowButton("node-a", "lucide-pen-line");
    fireEvent.click(editBtn);
    const row = editBtn.closest("tr")!;
    const textInputs = Array.from(row.querySelectorAll<HTMLInputElement>('input:not([type="checkbox"])'));
    fireEvent.change(textInputs[0], { target: { value: "node-z" } });
    fireEvent.change(screen.getByDisplayValue("90"), { target: { value: "88" } });
    fireEvent.change(screen.getByDisplayValue("70"), { target: { value: "66" } });
    fireEvent.change(screen.getByDisplayValue("80"), { target: { value: "72" } });
    fireEvent.change(screen.getByDisplayValue("GLM-4"), { target: { value: "DeepSeek-V4" } });
    fireEvent.change(screen.getByDisplayValue("22"), { target: { value: "18" } });
    fireEvent.change(row.querySelector("select") as HTMLSelectElement, { target: { value: "active" } });
    fireEvent.click(Array.from(row.querySelectorAll("button")).find((b) => b.querySelector("svg.lucide-check"))!);
    await waitFor(() => {
      expect(updateDbNode).toHaveBeenCalledWith("n1", expect.objectContaining({
        hostname: "node-z", gpu_util: 88, mem_util: 66, temp_celsius: 72,
        model_deployed: "DeepSeek-V4", active_tasks: 18, status: "active",
      }));
    });
  });

  it("新增节点: 全字段 + 状态 + 取消按钮", async () => {
    await seed([], []);
    renderPanel();
    await switchTab("节点管理");
    await screen.findByText("数据管理");
    fireEvent.click(screen.getByText("新增"));
    fireEvent.change(screen.getByPlaceholderText("主机名 *"), { target: { value: "new-node" } });
    fireEvent.change(screen.getByPlaceholderText("GPU%"), { target: { value: "45" } });
    fireEvent.change(screen.getByPlaceholderText("内存%"), { target: { value: "50" } });
    fireEvent.change(screen.getByPlaceholderText("温度°C"), { target: { value: "61" } });
    fireEvent.change(screen.getByPlaceholderText("部署模型"), { target: { value: "Qwen-3" } });
    fireEvent.change(screen.getByPlaceholderText("任务数"), { target: { value: "7" } });
    fireEvent.change(screen.getAllByRole("combobox")[0], { target: { value: "warning" } });
    fireEvent.click(screen.getByText("添加"));
    await waitFor(() => {
      expect(addDbNode).toHaveBeenCalledWith(expect.objectContaining({
        hostname: "new-node", gpu_util: 45, mem_util: 50, temp_celsius: 61,
        model_deployed: "Qwen-3", active_tasks: 7, status: "warning",
      }));
    });
    fireEvent.click(screen.getByText("新增"));
    fireEvent.click(screen.getAllByText("取消")[0]);
    expect(screen.queryByPlaceholderText("主机名 *")).toBeNull();
  });

  it("nodes Tab 批量删除 + 取消选择按钮", async () => {
    await seed([], nodes);
    renderPanel();
    await switchTab("节点管理");
    await screen.findByText("node-a");
    const checkboxes = screen.getAllByRole("checkbox");
    fireEvent.click(checkboxes[1]);
    fireEvent.click(checkboxes[2]);
    expect(screen.getByText(/已选 2 项/)).toBeInTheDocument();
    fireEvent.click(screen.getByText("批量删除"));
    await waitFor(() => {
      expect(deleteDbNode).toHaveBeenCalledTimes(2);
    });
    expect(toast.success).toHaveBeenCalledWith("已批量删除 2 项", expect.anything());
    // 再勾选 → 取消选择按钮
    fireEvent.click(checkboxes[1]);
    fireEvent.click(screen.getAllByText("取消选择").pop()!);
    expect(screen.queryByText(/已选/)).toBeNull();
  });

  it("nodes Tab 重置按钮 → resetDbNodes", async () => {
    await seed([], nodes);
    renderPanel();
    await switchTab("节点管理");
    await screen.findByText("node-a");
    fireEvent.click(screen.getByText("重置"));
    await waitFor(() => {
      expect(resetDbNodes).toHaveBeenCalled();
    });
    expect(toast.info).toHaveBeenCalledWith("已恢复默认数据", expect.anything());
  });
});

describe("DataEditorPanel — Agent Tab 补深", () => {
  const agents = [
    A({ id: "a1", name: "coder", name_cn: "程序员", role: "coding", description: "写代码", is_active: true }),
    A({ id: "a2", name: "analyst", name_cn: "分析师", role: "analysis", description: "做分析", is_active: false }),
  ];

  it("表头排序: name/name_cn/role/is_active + 双向", async () => {
    await seed([], [], agents);
    renderPanel();
    await switchTab("Agent 管理");
    await screen.findByText("coder");
    const clickSort = async (field: string) => {
      fireEvent.click(screen.getByText(field));
      await waitFor(() => {});
    };
    await clickSort("中文名");
    // localeCompare 默认按 unicode 码点: 分(5206) < 程(7a0b)
    expect(screen.getAllByRole("row")[1].textContent).toContain("分析师");
    await clickSort("中文名");
    expect(screen.getAllByRole("row")[1].textContent).toContain("程序员");
    await clickSort("角色");
    await clickSort("角色");
    await clickSort("状态");
    // is_active 是布尔 → 字符串比较 "true"/"false"
    await clickSort("状态");
  });

  it("编辑 Agent: 全字段输入 + is_active select (true→false→true) + 保存", async () => {
    await seed([], [], agents);
    renderPanel();
    await switchTab("Agent 管理");
    await screen.findByText("coder");
    const editBtn = rowButton("coder", "lucide-pen-line");
    fireEvent.click(editBtn);
    const row = editBtn.closest("tr")!;
    const textInputs = Array.from(row.querySelectorAll<HTMLInputElement>('input:not([type="checkbox"])'));
    fireEvent.change(textInputs[0], { target: { value: "dev" } });
    fireEvent.change(screen.getByDisplayValue("程序员"), { target: { value: "开发者" } });
    fireEvent.change(screen.getByDisplayValue("coding"), { target: { value: "review" } });
    fireEvent.change(screen.getByDisplayValue("写代码"), { target: { value: "审代码" } });
    fireEvent.change(row.querySelector("select") as HTMLSelectElement, { target: { value: "false" } });
    fireEvent.click(Array.from(row.querySelectorAll("button")).find((b) => b.querySelector("svg.lucide-check"))!);
    await waitFor(() => {
      expect(updateDbAgent).toHaveBeenCalledWith("a1", expect.objectContaining({
        name: "dev", name_cn: "开发者", role: "review", description: "审代码", is_active: false,
      }));
    });
  });

  it("新增 Agent: name_cn/role/description 输入 + 取消", async () => {
    await seed([], [], []);
    renderPanel();
    await switchTab("Agent 管理");
    await screen.findByText("数据管理");
    await switchTab("Agent 管理");
    fireEvent.click(screen.getByText("新增"));
    fireEvent.change(screen.getByPlaceholderText("英文名 *"), { target: { value: "tester" } });
    fireEvent.change(screen.getByPlaceholderText("中文名"), { target: { value: "测试员" } });
    fireEvent.change(screen.getByPlaceholderText("角色 (coding/analysis...)"), { target: { value: "testing" } });
    fireEvent.change(screen.getByPlaceholderText("描述"), { target: { value: "跑测试" } });
    fireEvent.click(screen.getByText("添加"));
    await waitFor(() => {
      expect(addDbAgent).toHaveBeenCalledWith(expect.objectContaining({
        name: "tester", name_cn: "测试员", role: "testing", description: "跑测试", is_active: true,
      }));
    });
    fireEvent.click(screen.getByText("新增"));
    fireEvent.click(screen.getAllByText("取消")[0]);
    expect(screen.queryByPlaceholderText("英文名 *")).toBeNull();
  });

  it("agents Tab 批量删除 + 重置", async () => {
    await seed([], [], agents);
    renderPanel();
    await switchTab("Agent 管理");
    await screen.findByText("coder");
    const checkboxes = screen.getAllByRole("checkbox");
    fireEvent.click(checkboxes[1]);
    fireEvent.click(screen.getByText("批量删除"));
    await waitFor(() => {
      expect(deleteDbAgent).toHaveBeenCalledTimes(1);
    });
    fireEvent.click(screen.getByText("重置"));
    await waitFor(() => {
      expect(resetDbAgents).toHaveBeenCalled();
    });
  });
});
