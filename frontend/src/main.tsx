import { useAuthStore } from "@/store/authStore";
import React from "react";
import { fetchCurrentUser } from "@/api/auth";
import { ApiBizError } from "@/api/client";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import App from "./App";
import { ToastViewport } from "./components/ui/Toast";
import "./index.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, error) => !(error instanceof ApiBizError && error.code < 500) && count < 1,
      refetchOnWindowFocus: false,
    },
  },
});

// 切换账号或退出时，清除上一位用户的会话和权限数据。
useAuthStore.subscribe((next, prev) => {
  if (next.token !== prev.token) queryClient.clear();
});

// 重新回到窗口时同步权限，后端仍在每一次请求时独立鉴权。
async function refreshGrants() {
  const { token, mode } = useAuthStore.getState();
  if (mode !== "real" || !token) return;
  try {
    const me = await fetchCurrentUser(token);
    const current = useAuthStore.getState();
    if (current.token !== token) return;
    const same = (a: string[] = [], b: string[] = []) =>
      a.length === b.length && a.every((item) => b.includes(item));
    if (!same(me.permission_codes, current.user?.permissions) || !same(me.role_codes, current.user?.roles)) {
      current.setUser({
        ...me,
        roles: me.role_codes,
        permissions: me.permission_codes,
        displayName: me.username,
        roleNames: me.role_codes.length ? me.role_codes : ["已登录成员"],
      });
      await queryClient.resetQueries();
    }
  } catch {
    // 令牌失效由 HTTP 拦截器处理。临时离线时保留当前页面。
  }
}
window.addEventListener("focus", refreshGrants);
void refreshGrants();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
        <ToastViewport />
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);
