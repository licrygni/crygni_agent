import type { ReactNode } from "react";
import { useAuthStore } from "@/store/authStore";
import { useRows, type Policy } from "@/api/live";
import { Badge } from "@/components/ui/primitives";

export function Page({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="max-w-7xl mx-auto p-5 lg:p-7 space-y-5">
      <header className="flex justify-between gap-4 flex-wrap items-center">
        <div>
          <h1 className="font-bold text-xl mb-1">{title}</h1>
          <p className="text-sm text-slate-500">{subtitle}</p>
        </div>
        {action}
      </header>
      {children}
    </div>
  );
}

export function Notice({ error }: { error?: Error | null }) {
  if (!error) return null;
  return (
    <p
      role="alert"
      className="text-sm rounded-lg bg-rose-50 text-rose-700 dark:bg-rose-950/30 dark:text-rose-300 p-3"
    >
      {error.message}
    </p>
  );
}

export const selectClass =
  "w-full rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-2 text-sm";

export function Access({ value, onChange }: { value: Policy; onChange: (p: Policy) => void }) {
  const user = useAuthStore((s) => s.user);
  const canList = user?.permissions?.includes("role:list");
  const roles = useRows<{ id: number; name: string; code: string }>("/roles/search", canList === true);
  return (
    <div className="space-y-2 text-sm">
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={value.visibility === "restricted"}
          disabled={!canList}
          onChange={(e) => onChange({ visibility: e.target.checked ? "restricted" : "public", role_ids: [] })}
        />
        仅指定角色可见
      </label>
      {value.visibility === "restricted" ? (
        <>
          <Notice error={roles.error} />
          <p className="text-xs text-slate-500">至少保留一个你自己的角色。用户需同时满足上一级资源权限。</p>
          <div className="flex gap-3 flex-wrap">
            {roles.data?.map((r) => (
              <label className="flex gap-1 items-center" key={r.id}>
                <input
                  type="checkbox"
                  checked={value.role_ids.includes(r.id)}
                  onChange={(e) =>
                    onChange({
                      ...value,
                      role_ids: e.target.checked
                        ? [...value.role_ids, r.id]
                        : value.role_ids.filter((i) => i !== r.id),
                    })
                  }
                />
                {r.name}
                {user?.roles.includes(r.code) && <Badge variant="blue">本人</Badge>}
              </label>
            ))}
          </div>
        </>
      ) : (
        <p className="text-xs text-slate-500">在上级授权范围内对所有已登录用户可见。</p>
      )}
    </div>
  );
}
