import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Pencil, Plus, RefreshCw, Search, Trash2, CheckSquare } from "lucide-react";
import {
  assignRolePermissions,
  createRole,
  deleteRole,
  listAllPermissions,
  searchRoles,
  updateRole,
} from "@/api/rbac";
import { Badge, Button, Card, Input, Pagination, Textarea } from "@/components/ui/primitives";
import { Drawer } from "@/components/ui/Drawer";
import { toast } from "@/components/ui/Toast";
import type { RoleItem } from "@/data/mockSeed";
import { groupPermissionsByModule } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";

export function RolesPage() {
  const queryClient = useQueryClient();
  const mode = useAuthStore((s) => s.mode);

  const permissions = useAuthStore((s) => s.user?.permissions ?? []);
  const canEdit = mode === "demo" || permissions.includes("role:manage");
  const canAssign = canEdit && (mode === "demo" || permissions.includes("permission:manage"));
  const [page, setPage] = useState(1);
  const [keyword, setKeyword] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const pageSize = 10;

  // Create / Edit Drawer
  const [formOpen, setFormOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<RoleItem | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  // Grouped Permission Tree Drawer
  const [permRole, setPermRole] = useState<RoleItem | null>(null);
  const [selectedPermIds, setSelectedPermIds] = useState<number[]>([]);

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["roles", mode, page, keyword],
    queryFn: () => searchRoles({ page, page_size: pageSize, keyword }),
  });

  const { data: allPermissions = [] } = useQuery({
    queryKey: ["permissions-all", mode],
    queryFn: listAllPermissions,
    enabled: canAssign,
  });

  const groupedPermissions = useMemo(
    () => groupPermissionsByModule(allPermissions),
    [allPermissions]
  );

  const saveRoleMut = useMutation({
    mutationFn: async () => {
      if (editingRole) {
        return updateRole(editingRole.id, { name: name.trim(), description: description.trim() });
      }
      return createRole({ code: code.trim(), name: name.trim(), description: description.trim() });
    },
    onSuccess: () => {
      toast.success(editingRole ? "角色已更新" : "角色创建成功");
      setFormOpen(false);
      queryClient.invalidateQueries({ queryKey: ["roles"] });
      queryClient.invalidateQueries({ queryKey: ["roles-all"] });
    },
    onError: (err: Error) => toast.error("保存角色失败", err.message),
  });

  const deleteMut = useMutation({
    mutationFn: deleteRole,
    onSuccess: () => {
      toast.success("角色已删除");
      queryClient.invalidateQueries({ queryKey: ["roles"] });
      queryClient.invalidateQueries({ queryKey: ["roles-all"] });
    },
    onError: (err: Error) => toast.error("删除失败", err.message),
  });

  const assignPermMut = useMutation({
    mutationFn: ({ roleId, permIds }: { roleId: number; permIds: number[] }) =>
      assignRolePermissions(roleId, permIds),
    onSuccess: () => {
      toast.success("权限树授权已更新");
      setPermRole(null);
      queryClient.invalidateQueries({ queryKey: ["roles"] });
      queryClient.invalidateQueries({ queryKey: ["roles-all"] });
    },
    onError: (err: Error) => toast.error("配置权限失败", err.message),
  });

  const openCreate = () => {
    setEditingRole(null);
    setCode("");
    setName("");
    setDescription("");
    setFormOpen(true);
  };

  const openEdit = (role: RoleItem) => {
    setEditingRole(role);
    setCode(role.code);
    setName(role.name);
    setDescription(role.description || "");
    setFormOpen(true);
  };

  const openPermDrawer = (role: RoleItem) => {
    setPermRole(role);
    setSelectedPermIds((role.permissions ?? []).map((p) => p.id));
  };

  const togglePerm = (id: number) => {
    setSelectedPermIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleGroupAll = (ids: number[]) => {
    const allChecked = ids.every((id) => selectedPermIds.includes(id));
    if (allChecked) {
      setSelectedPermIds((prev) => prev.filter((id) => !ids.includes(id)));
    } else {
      setSelectedPermIds((prev) => Array.from(new Set([...prev, ...ids])));
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">角色与权限树管理</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            支持按权限编码前缀（如 <code className="font-mono">user:*</code>、<code className="font-mono">kb:*</code>）自动分组展示与批量勾选授权
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
            刷新
          </Button>
          <Button disabled={!canEdit} onClick={openCreate}>
            <Plus className="h-4 w-4" />
            新建角色
          </Button>
        </div>
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 border-b border-slate-200/80 dark:border-slate-800">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              setKeyword(searchInput);
            }}
            className="flex items-center gap-2 w-full sm:w-auto"
          >
            <div className="relative flex-1 sm:w-72">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="按角色名称或编码搜索..."
                className="pl-9"
              />
            </div>
            <Button type="submit" variant="secondary">
              查询
            </Button>
          </form>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 text-xs text-slate-500">
                <th className="py-3 px-4 font-medium">角色名称</th>
                <th className="py-3 px-4 font-medium">角色编码</th>
                <th className="py-3 px-4 font-medium">描述</th>
                <th className="py-3 px-4 font-medium">已绑权限</th>
                <th className="py-3 px-4 font-medium text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-xs text-slate-400">
                    正在加载角色数据...
                  </td>
                </tr>
              ) : (data?.items.length ?? 0) === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-xs text-slate-400">
                    暂无角色记录
                  </td>
                </tr>
              ) : (
                data!.items.map((role) => (
                  <tr
                    key={role.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3.5 px-4 font-semibold text-slate-900 dark:text-slate-100">
                      {role.name}
                    </td>
                    <td className="py-3.5 px-4">
                      <Badge variant="outline" className="font-mono">
                        {role.code}
                      </Badge>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400 max-w-md">
                      {role.description || "—"}
                    </td>
                    <td className="py-3.5 px-4">
                      <Badge variant="blue" className="tabular-nums">
                        {role.permissions?.length ?? 0} 项权限
                      </Badge>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={!canAssign} onClick={() => openPermDrawer(role)}
                        >
                          <KeyRound className="h-3.5 w-3.5 text-blue-600" />
                          配置权限树
                        </Button>
                        <Button size="sm" variant="ghost" disabled={!canEdit} onClick={() => openEdit(role)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={!canEdit} onClick={() => {
                            if (window.confirm(`确认删除角色「${role.name}」？`)) {
                              deleteMut.mutate(role.id);
                            }
                          }}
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

        <Pagination
          page={page}
          pageSize={pageSize}
          total={data?.total ?? 0}
          onChange={setPage}
        />
      </Card>

      {/* Create / Edit Role Drawer */}
      <Drawer
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingRole ? `编辑角色 · ${editingRole.name}` : "新建企业角色"}
        subtitle="角色编码将同步用于知识库文档的 RBAC 权限过滤元数据"
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>
              取消
            </Button>
            <Button
              loading={saveRoleMut.isPending}
              onClick={() => {
                if (!editingRole && !code.trim()) {
                  toast.error("请输入角色编码");
                  return;
                }
                if (!name.trim()) {
                  toast.error("请输入角色名称");
                  return;
                }
                saveRoleMut.mutate();
              }}
            >
              保存
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              角色编码 <span className="text-rose-500">*</span>
            </label>
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              disabled={!!editingRole}
              placeholder="例如：hr_admin、rd_lead"
              className="font-mono"
            />
            {editingRole && (
              <p className="text-[11px] text-slate-400">角色编码作为唯一标识创建后不可修改</p>
            )}
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              角色名称 <span className="text-rose-500">*</span>
            </label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：HR 知识库管理员"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              职责说明
            </label>
            <Textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="描述该角色可访问的 Agent、知识库密级与管理范围..."
            />
          </div>
        </div>
      </Drawer>

      {/* Grouped Permission Tree Drawer */}
      <Drawer
        open={!!permRole}
        onClose={() => setPermRole(null)}
        title={`配置权限树 · ${permRole?.name ?? ""}`}
        subtitle={`已选中 ${selectedPermIds.length} / ${allPermissions.length} 项权限（按模块前缀自动归类）`}
        widthClass="max-w-xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPermRole(null)}>
              取消
            </Button>
            <Button
              loading={assignPermMut.isPending}
              onClick={() =>
                permRole &&
                assignPermMut.mutate({ roleId: permRole.id, permIds: selectedPermIds })
              }
            >
              保存权限树
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {groupedPermissions.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              暂无权限点，请先在「权限管理」中录入权限
            </div>
          ) : (
            groupedPermissions.map((group) => {
              const groupIds = group.items.map((p) => p.id);
              const allSelected = groupIds.every((id) => selectedPermIds.includes(id));
              return (
                <div
                  key={group.moduleKey}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
                >
                  <div className="flex items-center justify-between bg-slate-50 dark:bg-slate-800/60 px-4 py-2.5 border-b border-slate-200/80 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <CheckSquare className="h-3.5 w-3.5 text-blue-600" />
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        {group.moduleLabel}
                      </span>
                      <span className="text-[11px] font-mono text-slate-400">
                        ({group.moduleKey}:*)
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleGroupAll(groupIds)}
                      className="text-xs text-blue-600 hover:underline cursor-pointer"
                    >
                      {allSelected ? "取消全选" : "全选本组"}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3">
                    {group.items.map((perm) => {
                      const checked = selectedPermIds.includes(perm.id);
                      return (
                        <label
                          key={perm.id}
                          className={`flex items-start gap-2.5 rounded-lg border p-2.5 cursor-pointer transition-colors ${
                            checked
                              ? "border-blue-400 bg-blue-50/50 dark:bg-blue-950/30"
                              : "border-slate-200/70 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePerm(perm.id)}
                            className="mt-0.5 h-3.5 w-3.5 rounded text-blue-600"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-slate-800 dark:text-slate-100">
                              {perm.name}
                            </div>
                            <div className="text-[11px] font-mono text-slate-400 truncate">
                              {perm.code}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </Drawer>
    </div>
  );
}
