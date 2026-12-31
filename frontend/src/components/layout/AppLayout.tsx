import { canView } from "@/lib/access";
import React, { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  FlaskConical,
  Sparkles,
  MessageSquare,
  Sliders,
  Database,
  Cpu,
  FileCode2,
  Users,
  ShieldCheck,
  KeyRound,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Moon,
  LogOut,
  ChevronRight,
  Theater,
  Radio,
  Layers,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuthStore, type DemoPersona } from "@/store/authStore";
import { toast } from "@/components/ui/Toast";

interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  adminOnly?: boolean;
  studioAccess?: boolean;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: "工作台与使用",
    items: [
      { label: "数据总览", to: "/dashboard", icon: LayoutDashboard },
      { label: "智能体广场", to: "/marketplace", icon: Sparkles },
      { label: "对话工作台", to: "/chat", icon: MessageSquare },
    ],
  },
  {
    title: "AI 应用构建",
    items: [
      {
        label: "智能体编排台",
        to: "/studio",
        icon: Sliders,
        badge: "核心",
        studioAccess: true,
      },
    ],
  },
  {
    title: "AI 资产中心",
    items: [
      { label: "知识库 RAG", to: "/knowledge", icon: Database, studioAccess: true },
      { label: "检索评测", to: "/evaluation", icon: FlaskConical },
      { label: "提示词模板库", to: "/prompts", icon: FileCode2, studioAccess: true },
      { label: "大模型网关", to: "/models", icon: Cpu, adminOnly: true },
    ],
  },
  {
    title: "系统与权限 (RBAC)",
    items: [
      { label: "用户管理", to: "/system/users", icon: Users, adminOnly: true },
      { label: "角色管理", to: "/system/roles", icon: ShieldCheck, adminOnly: true },
      { label: "权限管理", to: "/system/permissions", icon: KeyRound, adminOnly: true },
    ],
  },
];

const ROUTE_TITLES: Record<string, { group: string; title: string }> = {
  "/dashboard": { group: "工作台", title: "数据总览 Dashboard" },
  "/marketplace": { group: "工作台", title: "智能体广场" },
  "/chat": { group: "使用端", title: "员工对话工作台" },
  "/studio": { group: "AI 应用构建", title: "智能体编排与调试台" },
  "/evaluation": { group: "AI 资产中心", title: "检索评测" },
  "/knowledge": { group: "AI 资产中心", title: "知识库与权限隔离 RAG" },
  "/prompts": { group: "AI 资产中心", title: "提示词工程模板库" },
  "/models": { group: "AI 资产中心", title: "大模型与网关配额" },
  "/system/users": { group: "系统与权限", title: "用户管理" },
  "/system/roles": { group: "系统与权限", title: "角色与权限树管理" },
  "/system/permissions": { group: "系统与权限", title: "细粒度权限管理" },
};

export function AppLayout() {
  const {
    user,
    mode,
    demoPersona,
    theme,
    sidebarCollapsed,
    toggleTheme,
    toggleSidebar,
    switchDemoPersona,
    logout,
  } = useAuthStore();
  const location = useLocation();
  const navigate = useNavigate();
  const [personaMenuOpen, setPersonaMenuOpen] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  const roles = user?.roles ?? [];
  const isAdmin = roles.includes("super_admin");
  const canStudio =
    roles.includes("super_admin") ||
    roles.includes("hr_admin") ||
    roles.includes("rd_lead");

  const currentMeta = ROUTE_TITLES[location.pathname] ?? {
    group: "晨光平台",
    title: "工作台",
  };

  const handleSwitchPersona = (persona: DemoPersona) => {
    switchDemoPersona(persona);
    setPersonaMenuOpen(false);
    const labelMap: Record<DemoPersona, string> = {
      admin: "超级管理员（全权限视图）",
      hr_manager: "HR 管理员（人事知识库 + 编排权限）",
      employee: "普通员工（仅使用端 + 自动拦截机密文档）",
    };
    toast.info("已切换演示角色视角", labelMap[persona]);
    if (persona === "employee" && (location.pathname.startsWith("/system") || location.pathname === "/models" || location.pathname === "/studio")) {
      navigate("/marketplace");
    }
  };

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
    toast.info("已安全退出登录");
  };

  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Left Sidebar */}
      <aside
        className={cn(
          "flex flex-col shrink-0 border-r border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 transition-all duration-200 z-20",
          sidebarCollapsed ? "w-[68px]" : "w-[238px]"
        )}
      >
        {/* Brand Header */}
        <div className="flex h-14 items-center justify-between px-3.5 border-b border-slate-200/80 dark:border-slate-800">
          <div
            onClick={() => navigate("/dashboard")}
            className="flex items-center gap-2.5 cursor-pointer min-w-0"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-sm">
              <Layers className="h-4 w-4" />
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <div className="text-sm font-semibold tracking-tight text-slate-900 dark:text-white truncate">
                  {mode === "real" ? "Crygni Agent" : "晨光智能体"}
                </div>
                <div className="text-[10px] font-mono text-slate-400 truncate">
                  Crygni Agent · v3.0
                </div>
              </div>
            )}
          </div>
          {!sidebarCollapsed && (
            <button
              onClick={toggleSidebar}
              title="折叠侧边栏"
              className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 cursor-pointer"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Navigation Groups */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5">
          {NAV_GROUPS.map((group) => {
            const visibleItems = group.items.filter((item) => {
              if (mode === "real") return canView(item.to, user);
              if (item.to === "/evaluation") return false;
              if (item.adminOnly && !isAdmin) return false;
              if (item.studioAccess && !canStudio) return false;
              return true;
            });
            if (visibleItems.length === 0) return null;

            return (
              <div key={group.title}>
                {!sidebarCollapsed && (
                  <div className="px-2.5 mb-1.5 text-[11px] font-medium tracking-wider text-slate-400 dark:text-slate-500 uppercase">
                    {group.title}
                  </div>
                )}
                <div className="space-y-0.5">
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        title={sidebarCollapsed ? item.label : undefined}
                        className={({ isActive }) =>
                          cn(
                            "group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-all",
                            sidebarCollapsed && "justify-center px-0",
                            isActive
                              ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 shadow-[inset_0_0_0_1px_rgba(37,99,235,0.14)]"
                              : "text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100"
                          )
                        }
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        {!sidebarCollapsed && (
                          <>
                            <span className="flex-1 truncate">{item.label}</span>
                            {item.badge && (
                              <span className="rounded-md bg-gradient-to-r from-blue-600 to-indigo-600 px-1.5 py-0.5 text-[10px] font-medium text-white">
                                {item.badge}
                              </span>
                            )}
                          </>
                        )}
                      </NavLink>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        {/* Bottom User Card */}
        <div className="border-t border-slate-200/80 dark:border-slate-800 p-2.5">
          {sidebarCollapsed ? (
            <button
              onClick={toggleSidebar}
              title="展开侧边栏"
              className="flex w-full items-center justify-center rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          ) : (
            <div className="flex items-center gap-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 p-2 border border-slate-200/70 dark:border-slate-700/60">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white">
                {(user?.displayName || user?.username || "U").slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                  {user?.displayName || user?.username}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {user?.roleNames?.[0] || "已登录成员"}
                </div>
              </div>
              <button
                onClick={handleLogout}
                title="退出登录"
                className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Right Main Area */}
      <div className="flex flex-1 flex-col min-w-0 overflow-hidden">
        {/* Top Bar */}
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200/90 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur px-5 z-10">
          {/* Breadcrumbs */}
          <div className="flex items-center gap-1.5 text-sm min-w-0">
            <span className="text-slate-400 dark:text-slate-500 hidden sm:inline">
              {currentMeta.group}
            </span>
            <ChevronRight className="h-3.5 w-3.5 text-slate-300 dark:text-slate-600 hidden sm:inline" />
            <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
              {currentMeta.title}
            </span>
          </div>

          {/* Right Utilities */}
          <div className="flex items-center gap-2.5">
            {/* Mode Indicator + Quick Role Persona Switcher (in Demo Mode) */}
            {mode === "real" ? (
              <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                <Radio className="h-3 w-3 animate-pulse" />
                <span>FastAPI 后端直连</span>
              </div>
            ) : (
              <div className="relative">
                <button
                  onClick={() => setPersonaMenuOpen((o) => !o)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 dark:border-blue-800/70 bg-blue-50/90 dark:bg-blue-950/50 px-3 py-1 text-xs font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-100/80 transition-colors cursor-pointer"
                >
                  <Theater className="h-3.5 w-3.5" />
                  <span>
                    样板间视角：
                    {demoPersona === "admin"
                      ? "超级管理员"
                      : demoPersona === "hr_manager"
                      ? "HR 管理员"
                      : "普通员工"}
                  </span>
                </button>
                {personaMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-30"
                      onClick={() => setPersonaMenuOpen(false)}
                    />
                    <div className="absolute right-0 mt-2 w-72 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-1.5 z-40">
                      <div className="px-2.5 py-1.5 text-[11px] font-medium text-slate-400">
                        一键切换企业角色（体验双端菜单 + RAG 隔离）
                      </div>
                      {(
                        [
                          {
                            key: "admin",
                            title: "超级管理员 (admin)",
                            desc: "全部菜单 + 模型网关 + RBAC + 高密级知识库",
                          },
                          {
                            key: "hr_manager",
                            title: "HR 知识库运营 (hr_chen)",
                            desc: "编排台 + 知识库 + 薪酬机密文档访问权",
                          },
                          {
                            key: "employee",
                            title: "普通员工 (staff_zhang)",
                            desc: "极简员工使用端，自动屏蔽薪酬/生产机密",
                          },
                        ] as const
                      ).map((item) => (
                        <button
                          key={item.key}
                          onClick={() => handleSwitchPersona(item.key)}
                          className={cn(
                            "w-full text-left rounded-lg px-2.5 py-2 transition-colors cursor-pointer",
                            demoPersona === item.key
                              ? "bg-blue-50 dark:bg-blue-950/60"
                              : "hover:bg-slate-50 dark:hover:bg-slate-800"
                          )}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                              {item.title}
                            </span>
                            {demoPersona === item.key && (
                              <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {item.desc}
                          </div>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Theme Toggle */}
            <button
              onClick={toggleTheme}
              title={theme === "light" ? "切换深色模式" : "切换浅色模式"}
              className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 dark:text-slate-300 transition-colors cursor-pointer"
            >
              {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 overflow-y-auto">
          {mode === "real" && !canView(location.pathname, user) ? (
            <div className="p-8 text-slate-500">当前账号没有此页面的访问权，或此功能尚未开放。
              <NavLink to="/dashboard" className="ml-2 text-blue-600">返回工作台</NavLink>
            </div>
          ) : <Outlet />}
        </main>
      </div>
    </div>
  );
}
