import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Search, Shield, Trash2, UserPlus, RefreshCw, Mail } from "lucide-react";
import {
  assignUserRoles,
  createUser,
  deleteUser,
  getUserDetail,
  listAllRoles,
  searchUsers,
} from "@/api/rbac";
import { Badge, Button, Card, Input, Pagination } from "@/components/ui/primitives";
import { Drawer } from "@/components/ui/Drawer";
import { toast } from "@/components/ui/Toast";
import type { UserItem } from "@/data/mockSeed";
import { useAuthStore } from "@/store/authStore";

export function UsersPage() {
  const queryClient = useQueryClient();
  const mode = useAuthStore((s) => s.mode);

  const permissions = useAuthStore((s) => s.user?.permissions ?? []);
  const can = (code: string) => mode === "demo" || permissions.includes(code);
  const canAssign = can("user:assign_role") && can("role:list");
  const [page, setPage] = useState(1);
  const [keyword, setKeyword] = useState("");
  const [searchInput, setSearchInput] = useState("");

  // Create user drawer
  const [createOpen, setCreateOpen] = useState(false);
  const [formUsername, setFormUsername] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formPassword, setFormPassword] = useState("");

  // Assign role drawer
  const [roleDrawerUser, setRoleDrawerUser] = useState<UserItem | null>(null);
  const [selectedRoleIds, setSelectedRoleIds] = useState<number[]>([]);
  const [loadingUserRoles, setLoadingUserRoles] = useState(false);
  const roleRequest = React.useRef(0);
  const [loadedRoleUserId, setLoadedRoleUserId] = useState<number | null>(null);
  function closeRoleDrawer() {
    roleRequest.current++;
    setRoleDrawerUser(null);
    setLoadedRoleUserId(null);
    setSelectedRoleIds([]);
  }

  const pageSize = 10;

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["users", mode, page, keyword],
    queryFn: () => searchUsers({ page, page_size: pageSize, keyword }),
  });

  const { data: allRoles = [], isSuccess: rolesReady } = useQuery({
    queryKey: ["roles-all", mode],
    queryFn: listAllRoles,
    enabled: canAssign,
  });

  const createMut = useMutation({
    mutationFn: createUser,
    onSuccess: () => {
      toast.success("用户创建成功");
      setCreateOpen(false);
      setFormUsername("");
      setFormEmail("");
      setFormPassword("");
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (err: Error) => toast.error("创建失败", err.message),
  });

  const deleteMut = useMutation({
    mutationFn: deleteUser,
    onSuccess: () => {
      toast.success("用户已删除");
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (err: Error) => toast.error("删除失败", err.message),
  });

  const assignRoleMut = useMutation({
    mutationFn: ({ userId, roleIds }: { userId: number; roleIds: number[] }) =>
      assignUserRoles(userId, roleIds),
    onSuccess: () => {
      toast.success("角色分配已保存", "用户下次检索知识库时将自动按新角色生效");
      closeRoleDrawer();
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (err: Error) => toast.error("分配角色失败", err.message),
  });

  const openRoleDrawer = async (user: UserItem) => {
    const requestId = ++roleRequest.current;
    setSelectedRoleIds([]);
    setLoadedRoleUserId(null);
    setRoleDrawerUser(user);
    setLoadingUserRoles(true);
    try {
      const detail = await getUserDetail(user.id);
      if (requestId !== roleRequest.current || detail.id !== user.id) return;
      setLoadedRoleUserId(user.id);
      setSelectedRoleIds((detail.roles ?? []).map((r) => r.id));
    } catch (err) {
      if (requestId !== roleRequest.current) return;
      toast.error("获取用户角色失败", err instanceof Error ? err.message : "");
      setSelectedRoleIds([]);
    } finally {
      if (requestId === roleRequest.current) setLoadingUserRoles(false);
    }
  };

  const roleSelectionReady =
    canAssign &&
    rolesReady &&
    !loadingUserRoles &&
    roleDrawerUser !== null &&
    loadedRoleUserId === roleDrawerUser.id;

  const toggleRoleId = (id: number) => {
    setSelectedRoleIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setKeyword(searchInput);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formUsername.trim() || !formEmail.trim() || !formPassword.trim()) {
      toast.error("请完整填写用户名、邮箱与初始密码");
      return;
    }
    createMut.mutate({
      username: formUsername.trim(),
      email: formEmail.trim(),
      password: formPassword,
    });
  };

  const handleDelete = (user: UserItem) => {
    if (!window.confirm(`确认删除账号「${user.username}」？此操作不可撤销。`)) return;
    deleteMut.mutate(user.id);
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">用户管理</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            对接后端 <code className="font-mono">/api/v1/users</code> 系列接口，管理企业成员账号与 RBAC
            角色授权
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
            刷新
          </Button>
          <Button disabled={!can("user:create")} onClick={() => setCreateOpen(true)}>
            <UserPlus className="h-4 w-4" />
            新建用户
          </Button>
        </div>
      </div>

      {/* Filter + Table Card */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 border-b border-slate-200/80 dark:border-slate-800">
          <form onSubmit={handleSearch} className="flex items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-72">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="按用户名或邮箱搜索..."
                className="pl-9"
              />
            </div>
            <Button type="submit" variant="secondary">
              查询
            </Button>
            {keyword && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setSearchInput("");
                  setKeyword("");
                  setPage(1);
                }}
              >
                重置
              </Button>
            )}
          </form>
          <Badge variant={mode === "real" ? "emerald" : "blue"}>
            {mode === "real" ? "实时连接 MySQL" : "样板间本地交互模式"}
          </Badge>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 text-xs text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4 font-medium">ID</th>
                <th className="py-3 px-4 font-medium">用户信息</th>
                <th className="py-3 px-4 font-medium">已分配角色</th>
                <th className="py-3 px-4 font-medium">账号状态</th>
                <th className="py-3 px-4 font-medium text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-xs text-slate-400">
                    正在加载用户列表...
                  </td>
                </tr>
              ) : (data?.items.length ?? 0) === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-xs text-slate-400">
                    暂无匹配的用户记录
                  </td>
                </tr>
              ) : (
                data!.items.map((user) => (
                  <tr
                    key={user.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-500 tabular-nums">#{user.id}</td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-100 dark:bg-blue-950 text-xs font-semibold text-blue-700 dark:text-blue-300">
                          {user.username.slice(0, 1).toUpperCase()}
                        </div>
                        <div>
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {user.username}
                          </div>
                          <div className="flex items-center gap-1 text-xs text-slate-500">
                            <Mail className="h-3 w-3" />
                            {user.email}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex flex-wrap gap-1.5">
                        {user.roles && user.roles.length > 0 ? (
                          user.roles.map((r) => (
                            <Badge key={r.id} variant="blue">
                              {r.name}
                            </Badge>
                          ))
                        ) : (
                          <button
                            disabled={!canAssign}
                            onClick={() => openRoleDrawer(user)}
                            className="text-xs text-slate-400 hover:text-blue-600 cursor-pointer"
                          >
                            点击查看 / 分配角色
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <Badge variant={user.is_active ? "emerald" : "rose"}>
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            user.is_active ? "bg-emerald-500" : "bg-rose-500"
                          }`}
                        />
                        {user.is_active ? "已启用" : "已禁用"}
                      </Badge>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={!canAssign}
                          onClick={() => openRoleDrawer(user)}
                        >
                          <Shield className="h-3.5 w-3.5 text-blue-600" />
                          分配角色
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={!can("user:delete")}
                          onClick={() => handleDelete(user)}
                          className="text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <Pagination page={page} pageSize={pageSize} total={data?.total ?? 0} onChange={setPage} />
      </Card>

      {/* Create User Drawer */}
      <Drawer
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="新建企业用户"
        subtitle="提交至 POST /api/v1/users，密码将在后端使用 bcrypt 加密存储"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              取消
            </Button>
            <Button loading={createMut.isPending} onClick={handleCreateSubmit}>
              <Plus className="h-4 w-4" />
              确认创建
            </Button>
          </>
        }
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              用户名 <span className="text-rose-500">*</span>
            </label>
            <Input
              value={formUsername}
              onChange={(e) => setFormUsername(e.target.value)}
              placeholder="例如：zhang_san"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              企业邮箱 <span className="text-rose-500">*</span>
            </label>
            <Input
              type="email"
              value={formEmail}
              onChange={(e) => setFormEmail(e.target.value)}
              placeholder="zhang.san@chenguang.ai"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              初始登录密码 <span className="text-rose-500">*</span>
            </label>
            <Input
              type="password"
              value={formPassword}
              onChange={(e) => setFormPassword(e.target.value)}
              placeholder="建议 8 位以上包含字母与数字"
            />
          </div>
        </form>
      </Drawer>

      {/* Assign Roles Drawer */}
      <Drawer
        open={!!roleDrawerUser}
        onClose={() => {
          if (!assignRoleMut.isPending) closeRoleDrawer();
        }}
        title={`分配角色 · ${roleDrawerUser?.username ?? ""}`}
        subtitle="角色同时决定该员工可访问的后台菜单范围与 RAG 机密知识库边界"
        footer={
          <>
            <Button variant="secondary" disabled={assignRoleMut.isPending} onClick={closeRoleDrawer}>
              取消
            </Button>
            <Button
              loading={assignRoleMut.isPending}
              disabled={!roleSelectionReady}
              onClick={() =>
                roleSelectionReady &&
                roleDrawerUser &&
                assignRoleMut.mutate({ userId: roleDrawerUser.id, roleIds: selectedRoleIds })
              }
            >
              保存角色授权
            </Button>
          </>
        }
      >
        {loadingUserRoles ? (
          <div className="py-10 text-center text-xs text-slate-400">正在加载当前角色...</div>
        ) : !roleSelectionReady ? (
          <div className="p-5 text-sm text-slate-500">角色数据尚未就绪，无法保存。请重试。</div>
        ) : allRoles.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            暂无可选角色，请先前往「角色管理」创建角色
          </div>
        ) : (
          <div className="space-y-2.5">
            {allRoles.map((role) => {
              const checked = selectedRoleIds.includes(role.id);
              return (
                <label
                  key={role.id}
                  className={`flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer transition-all ${
                    checked
                      ? "border-blue-500 bg-blue-50/50 dark:bg-blue-950/30"
                      : "border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleRoleId(role.id)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        {role.name}
                      </span>
                      <Badge variant="outline" className="font-mono text-[10px]">
                        {role.code}
                      </Badge>
                    </div>
                    {role.description && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{role.description}</p>
                    )}
                  </div>
                </label>
              );
            })}
          </div>
        )}
      </Drawer>
    </div>
  );
}
