import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import {
  createPermission,
  deletePermission,
  searchPermissions,
  updatePermission,
} from "@/api/rbac";
import { Badge, Button, Card, Input, Pagination, Textarea } from "@/components/ui/primitives";
import { Drawer } from "@/components/ui/Drawer";
import { toast } from "@/components/ui/Toast";
import type { PermissionItem } from "@/data/mockSeed";
import { useAuthStore } from "@/store/authStore";

export function PermissionsPage() {
  const queryClient = useQueryClient();
  const mode = useAuthStore((s) => s.mode);

  const [page, setPage] = useState(1);
  const [keyword, setKeyword] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const pageSize = 12;

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<PermissionItem | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["permissions", mode, page, keyword],
    queryFn: () => searchPermissions({ page, page_size: pageSize, keyword }),
  });

  const saveMut = useMutation({
    mutationFn: async () => {
      if (editing) {
        return updatePermission(editing.id, {
          name: name.trim(),
          description: description.trim(),
        });
      }
      return createPermission({
        code: code.trim(),
        name: name.trim(),
        description: description.trim(),
      });
    },
    onSuccess: () => {
      toast.success(editing ? "权限已更新" : "权限点创建成功");
      setDrawerOpen(false);
      queryClient.invalidateQueries({ queryKey: ["permissions"] });
      queryClient.invalidateQueries({ queryKey: ["permissions-all"] });
    },
    onError: (err: Error) => toast.error("操作失败", err.message),
  });

  const deleteMut = useMutation({
    mutationFn: deletePermission,
    onSuccess: () => {
      toast.success("权限已删除");
      queryClient.invalidateQueries({ queryKey: ["permissions"] });
      queryClient.invalidateQueries({ queryKey: ["permissions-all"] });
    },
    onError: (err: Error) => toast.error("删除失败", err.message),
  });

  const openCreate = () => {
    setEditing(null);
    setCode("");
    setName("");
    setDescription("");
    setDrawerOpen(true);
  };

  const openEdit = (perm: PermissionItem) => {
    setEditing(perm);
    setCode(perm.code);
    setName(perm.name);
    setDescription(perm.description || "");
    setDrawerOpen(true);
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">细粒度权限管理</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            推荐使用 <code className="font-mono">模块:动作</code> 命名规范（如 <code className="font-mono">agent:publish</code>、<code className="font-mono">kb:manage</code>），角色授权抽屉会自动按前缀分组
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
            刷新
          </Button>
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            新建权限点
          </Button>
        </div>
      </div>

      <Card>
        <div className="flex items-center justify-between gap-3 p-4 border-b border-slate-200/80 dark:border-slate-800">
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
                placeholder="按权限编码或名称搜索..."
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
                <th className="py-3 px-4 font-medium">权限编码</th>
                <th className="py-3 px-4 font-medium">权限名称</th>
                <th className="py-3 px-4 font-medium">归属模块</th>
                <th className="py-3 px-4 font-medium">描述</th>
                <th className="py-3 px-4 font-medium text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-xs text-slate-400">
                    正在加载权限点...
                  </td>
                </tr>
              ) : (data?.items.length ?? 0) === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-xs text-slate-400">
                    暂无权限记录
                  </td>
                </tr>
              ) : (
                data!.items.map((perm) => {
                  const mod = perm.code.includes(":") ? perm.code.split(":")[0] : "general";
                  return (
                    <tr
                      key={perm.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <Badge variant="outline" className="font-mono text-blue-700 dark:text-blue-300">
                          {perm.code}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                        {perm.name}
                      </td>
                      <td className="py-3 px-4">
                        <Badge variant="default" className="font-mono text-[11px]">
                          {mod}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400">
                        {perm.description || "—"}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button size="sm" variant="ghost" onClick={() => openEdit(perm)}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              if (window.confirm(`确认删除权限「${perm.code}」？`)) {
                                deleteMut.mutate(perm.id);
                              }
                            }}
                            className="text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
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

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={editing ? `编辑权限 · ${editing.code}` : "新建权限点"}
        subtitle="遵循后端 PermissionUpdate 规范：权限编码创建后只读不可修改"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDrawerOpen(false)}>
              取消
            </Button>
            <Button
              loading={saveMut.isPending}
              onClick={() => {
                if (!editing && !code.trim()) {
                  toast.error("请输入权限编码");
                  return;
                }
                if (!name.trim()) {
                  toast.error("请输入权限名称");
                  return;
                }
                saveMut.mutate();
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
              权限标识 Code <span className="text-rose-500">*</span>
            </label>
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              disabled={!!editing}
              placeholder="例如：kb:upload 或 agent:publish"
              className="font-mono"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              权限名称 <span className="text-rose-500">*</span>
            </label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：上传知识库文档"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              权限描述
            </label>
            <Textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="说明该权限控制的页面或接口能力..."
            />
          </div>
        </div>
      </Drawer>
    </div>
  );
}
