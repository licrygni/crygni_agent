import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatNumber(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return String(num);
}

export function maskSecret(value: string): string {
  if (!value) return "";
  if (value.length <= 8) return "••••••••";
  return `${value.slice(0, 5)}••••••••${value.slice(-4)}`;
}

export function extractPromptVariables(template: string): string[] {
  const matches = template.match(/\{\{\s*([a-zA-Z0-9_\u4e00-\u9fa5]+)\s*\}\}/g);
  if (!matches) return [];
  const names = matches.map((m) => m.replace(/\{\{|\}\}/g, "").trim());
  return Array.from(new Set(names));
}

export function groupPermissionsByModule<
  T extends { id: number; code: string; name: string; description?: string | null }
>(permissions: T[]): Array<{ moduleKey: string; moduleLabel: string; items: T[] }> {
  const labelMap: Record<string, string> = {
    user: "用户管理",
    role: "角色管理",
    permission: "权限管理",
    agent: "智能体中心",
    kb: "知识库 RAG",
    model: "大模型管理",
    prompt: "提示词库",
    audit: "审计与监控",
    system: "系统设置",
  };

  const groups = new Map<string, T[]>();
  for (const perm of permissions) {
    const prefix = perm.code.includes(":") ? perm.code.split(":")[0].toLowerCase() : "other";
    const list = groups.get(prefix) ?? [];
    list.push(perm);
    groups.set(prefix, list);
  }

  return Array.from(groups.entries()).map(([moduleKey, items]) => ({
    moduleKey,
    moduleLabel: labelMap[moduleKey] ?? `${moduleKey.toUpperCase()} 模块`,
    items,
  }));
}
