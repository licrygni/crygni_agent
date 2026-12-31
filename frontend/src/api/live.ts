import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/store/authStore";
import { toast } from "@/components/ui/Toast";
import { httpClient, type ApiResponse, type PageResult } from "./client";

export interface Policy {
  visibility: "public" | "restricted";
  role_ids: number[];
}
export const openAccess: Policy = { visibility: "public", role_ids: [] };
export type RetrievalMode = "keyword" | "bm25" | "vector" | "hybrid";
export interface Kb {
  evaluation_only: boolean;
  embedding_model_id: number | null;
  active_model_id: number | null;
  active_index: string | null;
  index_kind: string | null;
  vector_status: string;
  vector_done: number;
  vector_total: number;
  vector_error: string | null;
  id: number;
  name: string;
  description: string;
  can_manage: boolean;
  document_count: number;
  chunk_count: number;
}
export interface Doc {
  vector_version: string | null;
  id: number;
  file_id: number;
  title: string;
  status: string;
  task_id: number;
  enabled: boolean;
  chunk_count: number;
  size_bytes: number;
}
export interface Hit {
  document_id: number;
  chunk_id: number;
  title: string;
  excerpt: string;
  score: number;
  ranks: Record<string, number>;
  rerank_score: number | null;
  evidence: string | null;
}
export interface Model {
  dimension: number | null;
  id: number;
  name: string;
  kind: string;
  enabled: boolean;
}
export interface Advanced {
  rerank_model_id?: number | null;
  rewrite?: boolean;
  parent_context?: boolean;
}
export interface AgentConfig extends Advanced {
  mode: RetrievalMode;
  name: string;
  description: string;
  model_id: number;
  kb_ids: number[];
  access: Policy;
  system_prompt: string;
  top_k: number;
  score_threshold: number;
  opening_message: string;
}
export interface Draft {
  id: number;
  config: AgentConfig;
  draft_revision: number;
  published_version: number | null;
}
export interface AgentCard {
  rerank_model_id?: number | null;
  mode: RetrievalMode;
  id: number;
  name: string;
  description: string;
  version: number;
  opening_message: string;
  model_id: number;
}
export interface Conversation {
  id: number;
  agent_id: number;
  title: string;
}
export interface Citation {
  index: number;
  title: string;
  document_id: number;
  excerpt: string;
}
export interface Message {
  id: number;
  role: "user" | "assistant";
  content: string;
  citations: Citation[];
  state: string;
}

export async function api<T>(path: string, method = "GET", data?: unknown, key?: string): Promise<T> {
  const headers: Record<string, string> = {};
  if (key) headers["Idempotency-Key"] = key;
  if (data instanceof FormData) headers["Content-Type"] = "multipart/form-data";
  const res = await httpClient.request<ApiResponse<T>>({
    method,
    url: "/api/v1" + path,
    headers,
    data,
    timeout: 60000,
  });
  return res.data.data;
}

// 小型选项列表拉取所有页。聊天记录单独按游标读取。
export async function list<T>(path: string) {
  const rows: T[] = [];
  for (let page = 1; ; page++) {
    const batch = await api<PageResult<T>>(
      path + (path.includes("?") ? "&" : "?") + "page_size=100&page=" + page,
    );
    rows.push(...batch.items);
    if (!batch.items.length || rows.length >= batch.total) return rows;
  }
}

export function useRows<T>(path: string, enabled = true) {
  return useQuery({
    queryKey: ["live", path],
    queryFn: () => list<T>(path),
    enabled,
    refetchOnWindowFocus: true,
  });
}

export function useAction<T>(action: () => Promise<T>, onSuccess?: (result: T) => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: action,
    onSuccess: (result) => {
      client.invalidateQueries({ queryKey: ["live"] });
      onSuccess?.(result);
    },
    onError: (err: Error) => toast.error("操作未完成", err.message),
  });
}

export async function downloadDocument(id: number, name: string) {
  const res = await httpClient.get("/api/v1/documents/" + id + "/content", { responseType: "blob" });
  const href = URL.createObjectURL(res.data);
  const link = document.createElement("a");
  link.href = href;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

export async function ask(
  conversationId: number,
  version: number,
  content: string,
  signal: AbortSignal,
  onText: (s: string) => void,
) {
  const token = useAuthStore.getState().token;
  const response = await fetch("/api/v1/conversations/" + conversationId + "/messages/stream", {
    method: "POST",
    signal,
    body: JSON.stringify({ content, expected_agent_version: version }),
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
      Authorization: "Bearer " + token,
      "Idempotency-Key": crypto.randomUUID(),
    },
  });
  if (
    !response.ok ||
    !response.body ||
    !response.headers.get("Content-Type")?.includes("text/event-stream")
  ) {
    if (response.status === 401 && useAuthStore.getState().token === token) useAuthStore.getState().logout();
    const err = await response.json().catch(() => null);
    throw new Error(err?.message || "对话服务不可用");
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) throw new Error("连接提前中断，请查看会话记录");
      pending = (pending + chunk.value).replace(/\r\n/g, "\n");
      const events = pending.split("\n\n");
      pending = events.pop() || "";
      for (const item of events) {
        const lines = item.split("\n");
        const name = lines
          .find((x) => x.startsWith("event:"))
          ?.slice(6)
          .trim();
        const data = JSON.parse(lines.find((x) => x.startsWith("data:"))?.slice(5) || "{}");
        if (name === "delta") onText(data.text);
        if (name === "error") throw new Error(data.message);
        if (name === "done") return;
      }
    }
  } finally {
    await reader.cancel();
  }
}
