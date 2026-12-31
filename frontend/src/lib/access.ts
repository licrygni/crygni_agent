import type { CurrentUser } from "@/store/authStore";

const grants: Record<string, string[]> = {
  "/dashboard": [],
  "/marketplace": ["agent:use"],
  "/chat": ["agent:use", "kb:read"],
  "/evaluation": ["evaluation:manage","kb:read","kb:manage"],
  "/knowledge": ["kb:read"],
  "/studio": ["agent:studio", "kb:read", "model:read"],
  "/models": ["model:read"],
  "/system/users": ["user:list"],
  "/system/roles": ["role:list"],
  "/system/permissions": ["permission:manage"],
};

export function canView(path: string, user: CurrentUser | null) {
  const codes = grants[path];
  return !!user && !!codes && codes.every((code) => user.permissions?.includes(code));
}
