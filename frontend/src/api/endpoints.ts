// FastAPI 规范路径。旧客户端的兼容路由由后端保留。
export const API_ENDPOINTS = {
  captcha: {
    get: "/api/v1/captcha",
    verify: "/api/v1/captcha",
  },
  auth: {
    login: "/api/v1/auth/login",
  },
  users: {
    base: "/api/v1/users",
    me: "/api/v1/users/me",
    search: "/api/v1/users/search",
    byId: (id: number) => `/api/v1/users/${id}`,
    roles: (id: number) => `/api/v1/users/${id}/roles`,
  },
  roles: {
    search: "/api/v1/roles/search",
    list: "/api/v1/roles",
    create: "/api/v1/roles",
    byId: (id: number) => `/api/v1/roles/${id}`,
    permissions: (id: number) => `/api/v1/roles/${id}/permissions`,
  },
  permissions: {
    search: "/api/v1/permissions/search",
    list: "/api/v1/permissions",
    create: "/api/v1/permissions",
    byId: (id: number) => `/api/v1/permissions/${id}`,
  },
} as const;
