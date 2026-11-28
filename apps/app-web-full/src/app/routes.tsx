/**
 * @file: routes.ts
 * @description: YYC³ 路由表 — React.lazy 按需加载
 * @author: YanYuCloudCube Team
 * @version: v2.1.0
 * @created: 2026-04-08
 * @updated: 2026-10-08
 * @status: active
 * @tags: [module],[routes]
 */

import { ErrorBoundary } from "@yyc3/shell/error-boundary";
import { Layout } from "@yyc3/shell/layout";
import { NotFound } from "@yyc3/shell/not-found";
import { RequireRole } from "@yyc3/shell/require-role";
import { lazy, Suspense, type ComponentType } from "react";
import { createHashRouter } from "react-router";

// ============================================================
//  Loading 占位组件
// ============================================================

function RouteLoadingFallback() {
  return (
    <div className="flex items-center justify-center h-[60vh]">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-2 border-[#00ff88] border-t-transparent rounded-full animate-spin" />
        <span className="text-[#00ff88]/60 text-sm">加载中...</span>
      </div>
    </div>
  );
}

function withSuspense<T extends object>(
  LazyComponent: ComponentType<T>,
  source?: string,
): ComponentType<T> {
  return function Suspensed(props: T) {
    return (
      <ErrorBoundary level="module" source={source || LazyComponent.displayName || "Route"}>
        <Suspense fallback={<RouteLoadingFallback />}>
          <LazyComponent {...props} />
        </Suspense>
      </ErrorBoundary>
    );
  };
}

// ============================================================
//  首屏路由 — 静态导入（立即需要）
// ============================================================

// Layout, NotFound — 已在顶部静态导入

// ============================================================
//  按需加载路由 — React.lazy()
// ============================================================

const DataMonitoring = lazy(() =>
  import("@yyc3/monitor/data-monitoring").then((m) => ({ default: m.DataMonitoring })),
);
const FollowUpPanel = lazy(() =>
  import("@yyc3/monitor/follow-up-panel").then((m) => ({ default: m.FollowUpPanel })),
);
const PatrolDashboard = lazy(() =>
  import("@yyc3/monitor/patrol-dashboard").then((m) => ({ default: m.PatrolDashboard })),
);
const OperationCenter = lazy(() =>
  import("@yyc3/ops/operation-center").then((m) => ({ default: m.OperationCenter })),
);
const LocalFileManager = lazy(() =>
  import("@yyc3/ops/local-file-manager").then((m) => ({ default: m.LocalFileManager })),
);
const AISuggestionPanel = lazy(() =>
  import("@yyc3/monitor/ai-suggestion-panel").then((m) => ({ default: m.AISuggestionPanel })),
);
const ServiceLoopPanel = lazy(() =>
  import("@yyc3/ops/service-loop-panel").then((m) => ({ default: m.ServiceLoopPanel })),
);
const PWAStatusPanel = lazy(() =>
  import("@yyc3/admin/pwa-status-panel").then((m) => ({ default: m.PWAStatusPanel })),
);
// Dev 模块
const DesignSystemPage = lazy(() =>
  import("./modules/dev/design-system/DesignSystemPage").then((m) => ({ default: m.DesignSystemPage })),
);
const DevGuidePage = lazy(() =>
  import("./modules/dev/DevGuidePage").then((m) => ({ default: m.DevGuidePage })),
);
const ModelProviderPanel = lazy(() =>
  import("@yyc3/ai/model-provider-panel").then((m) => ({ default: m.ModelProviderPanel })),
);
const ThemeCustomizer = lazy(() =>
  import("./modules/dev/ThemeCustomizer").then((m) => ({ default: m.ThemeCustomizer })),
);
const CLITerminal = lazy(() =>
  import("./modules/dev/CLITerminal").then((m) => ({ default: m.CLITerminal })),
);
const IDEPanel = lazy(() =>
  import("@yyc3-deepstack/ide").then((m) => ({ default: m.IDEPanel })),
);
const OperationAudit = lazy(() =>
  import("@yyc3/admin/operation-audit").then((m) => ({ default: m.OperationAudit })),
);
const UserManagement = lazy(() =>
  import("@yyc3/admin/user-management").then((m) => ({ default: m.UserManagement })),
);
const SystemSettings = lazy(() =>
  import("./modules/admin/SystemSettings").then((m) => ({ default: m.SystemSettings })),
);
const SecurityMonitor = lazy(() =>
  import("@yyc3/admin/security-monitor").then((m) => ({ default: m.SecurityMonitor })),
);
const AlertRulesPanel = lazy(() =>
  import("@yyc3/monitor/alert-rules-panel").then((m) => ({ default: m.AlertRulesPanel })),
);
const ReportExporter = lazy(() =>
  import("@yyc3/ops/report-exporter").then((m) => ({ default: m.ReportExporter })),
);
const AIDiagnostics = lazy(() =>
  import("@yyc3/ai/aidiagnostics").then((m) => ({ default: m.AIDiagnostics })),
);
const HostFileManager = lazy(() =>
  import("@yyc3/ops/host-file-manager").then((m) => ({ default: m.HostFileManager })),
);
const DatabaseManager = lazy(() =>
  import("@yyc3/ops/database-manager").then((m) => ({ default: m.DatabaseManager })),
);
const RefactoringReport = lazy(() =>
  import("@yyc3-deepstack/ide/refactoring-report").then((m) => ({ default: m.RefactoringReport })),
);
const DataEditorPanel = lazy(() =>
  import("@yyc3/admin/data-editor-panel").then((m) => ({ default: m.DataEditorPanel })),
);
const PerformanceMonitor = lazy(() =>
  import("@yyc3/admin/performance-monitor").then((m) => ({ default: m.PerformanceMonitor })),
);
const EnvConfigEditor = lazy(() =>
  import("@yyc3/admin/env-config-editor").then((m) => ({ default: m.EnvConfigEditor })),
);
const DatabaseConnectionPanel = lazy(() =>
  import("@yyc3/ops/database-connection-panel").then((m) => ({ default: m.DatabaseConnectionPanel })),
);
const ConnectionMonitorPanel = lazy(() =>
  import("@yyc3/ops/connection-monitor-panel").then((m) => ({ default: m.ConnectionMonitorPanel })),
);
const StorageManager = lazy(() =>
  import("@yyc3/admin/storage-manager").then((m) => ({ default: m.StorageManager })),
);
const ArchitectureAudit = lazy(() =>
  import("@yyc3-deepstack/ide/architecture-audit").then((m) => ({ default: m.ArchitectureAudit })),
);
const AIFamilyPage = lazy(() =>
  import("@yyc3/ai-family/ai-family-page").then((m) => ({ default: m.AIFamilyPage })),
);
const AIFamilyRouter = lazy(() =>
  import("@yyc3/ai-family/ai-family-router").then((m) => ({ default: m.AIFamilyRouter })),
);
const ServiceConnectionTest = lazy(() =>
  import("@yyc3/ops/service-connection-test").then((m) => ({ default: m.ServiceConnectionTest })),
);
const FollowUpManager = lazy(() =>
  import("@yyc3/monitor/follow-up-manager").then((m) => ({ default: m.FollowUpManager })),
);
const ConfigCenter = lazy(() =>
  import("./modules/admin/ConfigCenter").then((m) => ({ default: m.ConfigCenter })),
);
const VariableCenter = lazy(() =>
  import("@yyc3/admin/variable-center").then((m) => ({ default: m.VariableCenter })),
);
const UnifiedSettingsPanel = lazy(() =>
  import("./modules/admin/UnifiedSettingsPanel").then((m) => ({ default: m.UnifiedSettingsPanel })),
);
const HotelDashboard = lazy(() =>
  import("@yyc3/ai-family/hotel-dashboard").then((m) => ({ default: m.HotelDashboard })),
);
const CommStationPanel = lazy(() =>
  import("@yyc3/business/comm-station-panel").then((m) => ({ default: m.CommStationPanel })),
);
const SDKChatPanel = lazy(() =>
  import("@yyc3/monitor/sdk-chat-panel").then((m) => ({ default: m.SDKChatPanel })),
);
const ConfigExportCenter = lazy(() =>
  import("@yyc3/ops/config-export-center").then((m) => ({ default: m.ConfigExportCenter })),
);

// ============================================================
//  管理路由守卫（质量审核 #3 修复）：用户/审计/设置/安全/数据编辑/
//  环境变量/存储/配置中心/变量中心/统一设置收敛为 admin 专属
// ============================================================

const OperationAuditGuarded = withSuspense(OperationAudit);
const UserManagementGuarded = withSuspense(UserManagement);
const SystemSettingsGuarded = withSuspense(SystemSettings);
const SecurityMonitorGuarded = withSuspense(SecurityMonitor);
const DataEditorPanelGuarded = withSuspense(DataEditorPanel);
const EnvConfigEditorGuarded = withSuspense(EnvConfigEditor);
const StorageManagerGuarded = withSuspense(StorageManager);
const ConfigCenterGuarded = withSuspense(ConfigCenter);
const VariableCenterGuarded = withSuspense(VariableCenter);
const UnifiedSettingsPanelGuarded = withSuspense(UnifiedSettingsPanel);

// ============================================================
//  路由表
// ============================================================

export const router = createHashRouter([
  {
    path: "/",
    Component: Layout,
    children: [
      // 首页 = AI Family 时钟环页（沉浸式布局）；数据监控迁至 /data-monitoring
      { index: true, Component: withSuspense(AIFamilyPage) },
      { path: "data-monitoring", Component: withSuspense(DataMonitoring) },
      { path: "follow-up", Component: withSuspense(FollowUpPanel) },
      { path: "follow-up-manager", Component: withSuspense(FollowUpManager) },
      { path: "patrol", Component: withSuspense(PatrolDashboard) },
      { path: "operations", Component: withSuspense(OperationCenter) },
      { path: "files", Component: withSuspense(LocalFileManager) },
      { path: "ai", Component: withSuspense(AISuggestionPanel) },
      { path: "loop", Component: withSuspense(ServiceLoopPanel) },
      { path: "pwa", Component: withSuspense(PWAStatusPanel) },
      { path: "design-system", Component: withSuspense(DesignSystemPage) },
      { path: "dev-guide", Component: withSuspense(DevGuidePage) },
      { path: "models", Component: withSuspense(ModelProviderPanel) },
      { path: "theme", Component: withSuspense(ThemeCustomizer) },
      { path: "terminal", Component: withSuspense(CLITerminal) },
      { path: "ide", Component: withSuspense(IDEPanel) },
      { path: "audit", element: <RequireRole><OperationAuditGuarded /></RequireRole> },
      { path: "users", element: <RequireRole><UserManagementGuarded /></RequireRole> },
      { path: "settings", element: <RequireRole><SystemSettingsGuarded /></RequireRole> },
      { path: "security", element: <RequireRole><SecurityMonitorGuarded /></RequireRole> },
      { path: "alerts", Component: withSuspense(AlertRulesPanel) },
      { path: "reports", Component: withSuspense(ReportExporter) },
      { path: "ai-diagnosis", Component: withSuspense(AIDiagnostics) },
      { path: "host-files", Component: withSuspense(HostFileManager) },
      { path: "database", Component: withSuspense(DatabaseManager) },
      { path: "refactoring", Component: withSuspense(RefactoringReport) },
      { path: "data-editor", element: <RequireRole><DataEditorPanelGuarded /></RequireRole> },
      { path: "performance", Component: withSuspense(PerformanceMonitor) },
      { path: "env-config", element: <RequireRole><EnvConfigEditorGuarded /></RequireRole> },
      { path: "db-connections", Component: withSuspense(DatabaseConnectionPanel) },
      { path: "connection-monitor", Component: withSuspense(ConnectionMonitorPanel) },
      { path: "architecture", Component: withSuspense(ArchitectureAudit) },
      { path: "ai-family", Component: withSuspense(AIFamilyPage) },
      { path: "ai-family/:subpage", Component: withSuspense(AIFamilyRouter) },
      { path: "connection-test", Component: withSuspense(ServiceConnectionTest) },
      { path: "storage", element: <RequireRole><StorageManagerGuarded /></RequireRole> },
      { path: "config-center", element: <RequireRole><ConfigCenterGuarded /></RequireRole> },
      { path: "variables", element: <RequireRole><VariableCenterGuarded /></RequireRole> },
      { path: "unified-settings", element: <RequireRole><UnifiedSettingsPanelGuarded /></RequireRole> },
      { path: "hotel-dashboard", Component: withSuspense(HotelDashboard) },
      { path: "hotel", Component: withSuspense(HotelDashboard) },
      { path: "comm-station", Component: withSuspense(CommStationPanel) },
      { path: "sdk-chat", Component: withSuspense(SDKChatPanel) },
      { path: "export-center", Component: withSuspense(ConfigExportCenter) },
      { path: "*", Component: NotFound },
    ],
  },
]);
