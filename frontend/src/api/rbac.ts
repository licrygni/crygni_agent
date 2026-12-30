import { httpClient, type ApiResponse, type PageResult } from "./client";
import { API_ENDPOINTS } from "./endpoints";
import {
  INITIAL_DEMO_PERMISSIONS,
  INITIAL_DEMO_ROLES,
  INITIAL_DEMO_USERS,
  type PermissionItem,
  type RoleItem,
  type UserItem,
} from "@/data/mockSeed";
import { useAuthStore } from "@/store/authStore";

// 本地演示模式的可变内存状态（让演示模式下的增删改查和授权分配也能完整交互！）
let demoPermissions: PermissionItem[] = structuredClone(INITIAL_DEMO_PERMISSIONS);
let demoRoles: RoleItem[] = structuredClone(INITIAL_DEMO_ROLES);
let demoUsers: UserItem[] = structuredClone(INITIAL_DEMO_USERS);

const isDemo = () => useAuthStore.getState().mode === "demo";

// ========================
// 用户管理 API（对接 src/modules/user/api.py）
// ========================
export async function searchUsers(params: {
  page: number;
  page_size: number;
  keyword?: string;
}): Promise<PageResult<UserItem>> {
  if (isDemo()) {
    const kw = (params.keyword || "").trim().toLowerCase();
    const filtered = kw
      ? demoUsers.filter(
          (u) => u.username.toLowerCase().includes(kw) || u.email.toLowerCase().includes(kw)
        )
      : demoUsers;
    const start = (params.page - 1) * params.page_size;
    return {
      items: filtered.slice(start, start + params.page_size),
      total: filtered.length,
      page: params.page,
      page_size: params.page_size,
    };
  }

  const res = await httpClient.get<ApiResponse<PageResult<UserItem>>>(API_ENDPOINTS.users.search, {
    params: {
      page: params.page,
      page_size: params.page_size,
      keyword: params.keyword || undefined,
    },
  });
  return res.data.data;
}

export async function getUserDetail(userId: number): Promise<UserItem> {
  if (isDemo()) {
    const found = demoUsers.find((u) => u.id === userId);
    if (!found) throw new Error("用户不存在");
    return structuredClone(found);
  }
  const res = await httpClient.get<ApiResponse<UserItem>>(API_ENDPOINTS.users.byId(userId));
  return res.data.data;
}

export async function createUser(data: {
  username: string;
  email: string;
  password: string;
}): Promise<UserItem> {
  if (isDemo()) {
    if (demoUsers.some((u) => u.username === data.username)) {
      throw new Error("用户名已存在");
    }
    if (demoUsers.some((u) => u.email === data.email)) {
      throw new Error("邮箱已存在");
    }
    const created: UserItem = {
      id: Math.max(0, ...demoUsers.map((u) => u.id)) + 1,
      username: data.username,
      email: data.email,
      is_active: true,
      roles: [],
      last_login: null,
    };
    demoUsers = [created, ...demoUsers];
    return created;
  }

  const res = await httpClient.post<ApiResponse<UserItem>>(API_ENDPOINTS.users.base, data);
  return res.data.data;
}

export async function deleteUser(userId: number): Promise<void> {
  if (isDemo()) {
    demoUsers = demoUsers.filter((u) => u.id !== userId);
    return;
  }
  await httpClient.delete(API_ENDPOINTS.users.byId(userId));
}

export async function assignUserRoles(userId: number, roleIds: number[]): Promise<UserItem> {
  if (isDemo()) {
    const matched = demoRoles.filter((r) => roleIds.includes(r.id));
    demoUsers = demoUsers.map((u) => (u.id === userId ? { ...u, roles: matched } : u));
    const updated = demoUsers.find((u) => u.id === userId)!;
    return structuredClone(updated);
  }
  const res = await httpClient.put<ApiResponse<UserItem>>(API_ENDPOINTS.users.roles(userId), {
    role_ids: roleIds,
  });
  return res.data.data;
}

// ========================
// 角色管理 API（对接 src/modules/role/api.py）
// ========================
export async function searchRoles(params: {
  page: number;
  page_size: number;
  keyword?: string;
}): Promise<PageResult<RoleItem>> {
  if (isDemo()) {
    const kw = (params.keyword || "").trim().toLowerCase();
    const filtered = kw
      ? demoRoles.filter(
          (r) =>
            r.name.toLowerCase().includes(kw) ||
            r.code.toLowerCase().includes(kw) ||
            (r.description || "").toLowerCase().includes(kw)
        )
      : demoRoles;
    const start = (params.page - 1) * params.page_size;
    return {
      items: filtered.slice(start, start + params.page_size),
      total: filtered.length,
      page: params.page,
      page_size: params.page_size,
    };
  }
  const res = await httpClient.get<ApiResponse<PageResult<RoleItem>>>(API_ENDPOINTS.roles.search, {
    params: {
      page: params.page,
      page_size: params.page_size,
      keyword: params.keyword || undefined,
    },
  });
  return res.data.data;
}

export async function listAllRoles(): Promise<RoleItem[]> {
  if (isDemo()) return structuredClone(demoRoles);
  const res = await httpClient.get<ApiResponse<RoleItem[]>>(API_ENDPOINTS.roles.list);
  return res.data.data;
}

export async function createRole(data: {
  code: string;
  name: string;
  description?: string;
}): Promise<RoleItem> {
  if (isDemo()) {
    if (demoRoles.some((r) => r.code === data.code)) throw new Error("角色编码已存在");
    const created: RoleItem = {
      id: Math.max(0, ...demoRoles.map((r) => r.id)) + 1,
      code: data.code,
      name: data.name,
      description: data.description || null,
      permissions: [],
    };
    demoRoles = [created, ...demoRoles];
    return created;
  }
  const res = await httpClient.post<ApiResponse<RoleItem>>(API_ENDPOINTS.roles.create, data);
  return res.data.data;
}

export async function updateRole(
  roleId: number,
  data: { name?: string; description?: string }
): Promise<RoleItem> {
  if (isDemo()) {
    demoRoles = demoRoles.map((r) =>
      r.id === roleId
        ? { ...r, name: data.name ?? r.name, description: data.description ?? r.description }
        : r
    );
    return structuredClone(demoRoles.find((r) => r.id === roleId)!);
  }
  const res = await httpClient.put<ApiResponse<RoleItem>>(API_ENDPOINTS.roles.byId(roleId), data);
  return res.data.data;
}

export async function deleteRole(roleId: number): Promise<void> {
  if (isDemo()) {
    demoRoles = demoRoles.filter((r) => r.id !== roleId);
    return;
  }
  await httpClient.delete(API_ENDPOINTS.roles.byId(roleId));
}

export async function assignRolePermissions(
  roleId: number,
  permissionIds: number[]
): Promise<RoleItem> {
  if (isDemo()) {
    const matched = demoPermissions.filter((p) => permissionIds.includes(p.id));
    demoRoles = demoRoles.map((r) => (r.id === roleId ? { ...r, permissions: matched } : r));
    return structuredClone(demoRoles.find((r) => r.id === roleId)!);
  }
  const res = await httpClient.put<ApiResponse<RoleItem>>(API_ENDPOINTS.roles.permissions(roleId), {
    permission_ids: permissionIds,
  });
  return res.data.data;
}

// ========================
// 权限管理 API（对接 src/modules/permission/api.py）
// ========================
export async function searchPermissions(params: {
  page: number;
  page_size: number;
  keyword?: string;
}): Promise<PageResult<PermissionItem>> {
  if (isDemo()) {
    const kw = (params.keyword || "").trim().toLowerCase();
    const filtered = kw
      ? demoPermissions.filter(
          (p) =>
            p.code.toLowerCase().includes(kw) ||
            p.name.toLowerCase().includes(kw) ||
            (p.description || "").toLowerCase().includes(kw)
        )
      : demoPermissions;
    const start = (params.page - 1) * params.page_size;
    return {
      items: filtered.slice(start, start + params.page_size),
      total: filtered.length,
      page: params.page,
      page_size: params.page_size,
    };
  }
  const res = await httpClient.get<ApiResponse<PageResult<PermissionItem>>>(
    API_ENDPOINTS.permissions.search,
    {
      params: {
        page: params.page,
        page_size: params.page_size,
        keyword: params.keyword || undefined,
      },
    }
  );
  return res.data.data;
}

export async function listAllPermissions(): Promise<PermissionItem[]> {
  if (isDemo()) return structuredClone(demoPermissions);
  const res = await httpClient.get<ApiResponse<PermissionItem[]>>(API_ENDPOINTS.permissions.list);
  return res.data.data;
}

export async function createPermission(data: {
  code: string;
  name: string;
  description?: string;
}): Promise<PermissionItem> {
  if (isDemo()) {
    if (demoPermissions.some((p) => p.code === data.code)) throw new Error("权限编码已存在");
    const created: PermissionItem = {
      id: Math.max(0, ...demoPermissions.map((p) => p.id)) + 1,
      code: data.code,
      name: data.name,
      description: data.description || null,
    };
    demoPermissions = [created, ...demoPermissions];
    return created;
  }
  const res = await httpClient.post<ApiResponse<PermissionItem>>(
    API_ENDPOINTS.permissions.create,
    data
  );
  return res.data.data;
}

export async function updatePermission(
  permissionId: number,
  data: { name?: string; description?: string }
): Promise<PermissionItem> {
  if (isDemo()) {
    demoPermissions = demoPermissions.map((p) =>
      p.id === permissionId
        ? { ...p, name: data.name ?? p.name, description: data.description ?? p.description }
        : p
    );
    return structuredClone(demoPermissions.find((p) => p.id === permissionId)!);
  }
  const res = await httpClient.put<ApiResponse<PermissionItem>>(
    API_ENDPOINTS.permissions.byId(permissionId),
    data
  );
  return res.data.data;
}

export async function deletePermission(permissionId: number): Promise<void> {
  if (isDemo()) {
    demoPermissions = demoPermissions.filter((p) => p.id !== permissionId);
    return;
  }
  await httpClient.delete(API_ENDPOINTS.permissions.byId(permissionId));
}
