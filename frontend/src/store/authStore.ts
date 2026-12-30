import { create } from "zustand";
import { persist } from "zustand/middleware";

export type AppMode = "real" | "demo";
export type DemoPersona = "admin" | "hr_manager" | "employee";

export interface CurrentUser {
  id: number;
  username: string;
  email: string;
  is_active: boolean;
  displayName?: string;
  department?: string;
  roles: string[]; // role codes, e.g. ["super_admin"]
  permissions?: string[];
  roleNames: string[]; // human labels, e.g. ["超级管理员"]
}

interface AuthState {
  token: string | null;
  mode: AppMode;
  demoPersona: DemoPersona;
  user: CurrentUser | null;
  theme: "light" | "dark";
  sidebarCollapsed: boolean;
  loginReal: (token: string, user: CurrentUser) => void;
  loginDemo: (persona: DemoPersona) => void;
  switchDemoPersona: (persona: DemoPersona) => void;
  setUser: (user: CurrentUser) => void;
  logout: () => void;
  toggleTheme: () => void;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
}

export const DEMO_USERS: Record<DemoPersona, CurrentUser> = {
  admin: {
    id: 1,
    username: "admin",
    email: "admin@chenguang.ai",
    is_active: true,
    displayName: "林致远（超管）",
    department: "AI 平台研发中心",
    roles: ["super_admin", "hr_admin", "rd_lead"],
    roleNames: ["超级管理员"],
  },
  hr_manager: {
    id: 2,
    username: "hr_chen",
    email: "chen.hr@chenguang.ai",
    is_active: true,
    displayName: "陈思语（HR 运营）",
    department: "人力资源部",
    roles: ["hr_admin", "employee"],
    roleNames: ["HR 知识库管理员"],
  },
  employee: {
    id: 3,
    username: "staff_zhang",
    email: "zhang.ming@chenguang.ai",
    is_active: true,
    displayName: "张明（普通员工）",
    department: "产品研发部",
    roles: ["employee"],
    roleNames: ["普通员工"],
  },
};

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      mode: "demo",
      demoPersona: "admin",
      user: null,
      theme: "light",
      sidebarCollapsed: false,

      loginReal: (token, user) =>
        set({
          token,
          mode: "real",
          user,
        }),

      loginDemo: (persona) =>
        set({
          token: `demo-token-${persona}`,
          mode: "demo",
          demoPersona: persona,
          user: DEMO_USERS[persona],
        }),

      switchDemoPersona: (persona) =>
        set({
          token: `demo-token-${persona}`,
          mode: "demo",
          demoPersona: persona,
          user: DEMO_USERS[persona],
        }),

      setUser: (user) => set({ user }),

      logout: () =>
        set({
          token: null,
          user: null,
        }),

      toggleTheme: () =>
        set((state) => {
          const next = state.theme === "light" ? "dark" : "light";
          if (typeof document !== "undefined") {
            document.documentElement.classList.toggle("dark", next === "dark");
          }
          return { theme: next };
        }),

      toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
      setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
    }),
    {
      name: "crygni-agent-auth-v1",
      partialize: (state) => ({
        token: state.token,
        mode: state.mode,
        demoPersona: state.demoPersona,
        user: state.user,
        theme: state.theme,
        sidebarCollapsed: state.sidebarCollapsed,
      }),
    }
  )
);
