import React, { useState } from "react";
import { ShieldAlert, CheckCircle2, Clock, Coins, Cpu, FileCode, Layers } from "lucide-react";
import { Drawer } from "@/components/ui/Drawer";
import { Badge } from "@/components/ui/primitives";
import { ROLE_LABELS, type MessageTrace } from "@/data/mockSeed";
import { cn } from "@/lib/utils";

export function TraceXRayDrawer({
  trace,
  open,
  onClose,
}: {
  trace: MessageTrace | null;
  open: boolean;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"waterfall" | "retrieval" | "prompt">("waterfall");

  if (!trace) return null;

  const stepColors: Record<MessageTrace["steps"][number]["category"], string> = {
    rewrite: "bg-sky-500",
    retrieval: "bg-blue-600",
    acl: "bg-amber-500",
    rerank: "bg-violet-600",
    llm: "bg-emerald-500",
  };

  const deniedCount = trace.hits.filter((h) => h.filteredReason === "rbac_denied").length;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="🔍 RAG 全链路透视（Trace X-Ray）"
      subtitle={`Trace ID: ${trace.traceId} · 角色视角：${trace.roleLabel}`}
      widthClass="max-w-2xl"
    >
      <div className="space-y-5">
        {/* Top Metrics Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-3">
            <div className="flex items-center gap-1 text-[11px] text-slate-500">
              <Clock className="h-3 w-3" /> 总耗时 / TTFT
            </div>
            <div className="mt-1 text-sm font-semibold tabular-nums text-slate-900 dark:text-white">
              {(trace.totalMs / 1000).toFixed(2)}s{" "}
              <span className="text-xs font-normal text-blue-600 dark:text-blue-400">
                ({trace.ttftMs}ms)
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-3">
            <div className="flex items-center gap-1 text-[11px] text-slate-500">
              <Cpu className="h-3 w-3" /> 模型路由
            </div>
            <div className="mt-1 text-xs font-mono font-semibold text-slate-900 dark:text-white truncate">
              {trace.modelUsed}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-3">
            <div className="flex items-center gap-1 text-[11px] text-slate-500">
              <Layers className="h-3 w-3" /> Token (入/出)
            </div>
            <div className="mt-1 text-sm font-semibold tabular-nums text-slate-900 dark:text-white">
              {trace.promptTokens} / {trace.completionTokens}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-3">
            <div className="flex items-center gap-1 text-[11px] text-slate-500">
              <Coins className="h-3 w-3" /> 本次成本估算
            </div>
            <div className="mt-1 text-sm font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
              ¥{trace.estimatedCostYuan.toFixed(4)}
            </div>
          </div>
        </div>

        {/* RBAC Interception Alert */}
        {deniedCount > 0 && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 p-3.5 text-xs text-amber-800 dark:text-amber-300">
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
            <div>
              <div className="font-semibold">
                RBAC 权限隔离已触发：检索阶段拦截了 {deniedCount} 条高密级文档片段
              </div>
              <div className="mt-0.5 opacity-90">
                当前视角角色为 <strong>{trace.roleLabel}</strong>，未授权的片段在送入大模型前已被元数据过滤器（Metadata Filter）直接丢弃，确保零数据泄露。
              </div>
            </div>
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
          {[
            { id: "waterfall", label: "执行时间轴 (Waterfall)" },
            { id: "retrieval", label: `召回与权限过滤 (${trace.hits.length})` },
            { id: "prompt", label: "最终 Prompt 报文" },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={cn(
                "flex-1 rounded-md py-1.5 text-xs font-medium transition-all cursor-pointer",
                tab === t.id
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs"
                  : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab 1: Waterfall */}
        {tab === "waterfall" && (
          <div className="space-y-3">
            {trace.steps.map((step) => {
              const leftPct = Math.min(95, (step.startMs / trace.totalMs) * 100);
              const widthPct = Math.max(3, (step.durationMs / trace.totalMs) * 100);
              return (
                <div
                  key={step.name}
                  className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      {step.name}
                    </span>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      {step.durationMs} ms
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 relative overflow-hidden">
                    <div
                      className={cn("absolute top-0 bottom-0 rounded-full", stepColors[step.category])}
                      style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    />
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {step.detail}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Tab 2: Retrieval & ACL Filter */}
        {tab === "retrieval" && (
          <div className="space-y-3">
            {trace.hits.map((hit) => {
              const isDenied = hit.filteredReason === "rbac_denied";
              const isLow = hit.filteredReason === "below_threshold";
              return (
                <div
                  key={hit.chunkId}
                  className={cn(
                    "rounded-xl border p-3.5 space-y-2",
                    isDenied
                      ? "border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/20"
                      : isLow
                      ? "border-slate-200 dark:border-slate-800 opacity-65"
                      : "border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/25 dark:bg-emerald-950/15"
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {isDenied ? (
                        <ShieldAlert className="h-3.5 w-3.5 text-rose-600 shrink-0" />
                      ) : !isLow ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      ) : null}
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {hit.docTitle}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="outline" className="font-mono text-[10px]">
                        向量 {hit.vectorScore.toFixed(2)} → 重排 {hit.rerankScore.toFixed(2)}
                      </Badge>
                      {isDenied ? (
                        <Badge variant="rose">RBAC 权限拦截</Badge>
                      ) : isLow ? (
                        <Badge variant="default">低于阈值过滤</Badge>
                      ) : (
                        <Badge variant="emerald">已注入上下文</Badge>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {isDenied
                      ? "🔒 [该片段为高密级内容，已按权限策略在送入 LLM 前拦截屏蔽]"
                      : hit.content}
                  </p>
                  <div className="flex items-center gap-1.5 pt-1 text-[11px] text-slate-400">
                    <span>允许访问角色：</span>
                    {hit.allowedRoles.map((r) => (
                      <Badge key={r} variant={r === "*" ? "default" : "amber"} className="text-[10px]">
                        {ROLE_LABELS[r] || r}
                      </Badge>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Tab 3: Prompt JSON */}
        {tab === "prompt" && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <FileCode className="h-3.5 w-3.5" />
              <span>实际发送给大模型的 Messages 报文快照（脱敏预览）：</span>
            </div>
            <pre className="rounded-xl bg-slate-950 text-slate-200 p-4 text-xs font-mono overflow-x-auto leading-relaxed">
              {trace.assembledPromptPreview}
            </pre>
          </div>
        )}
      </div>
    </Drawer>
  );
}
