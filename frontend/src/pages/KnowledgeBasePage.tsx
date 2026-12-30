import React, { useMemo, useState } from "react";
import {
  Database,
  UploadCloud,
  FileText,
  Layers,
  Crosshair,
  ShieldCheck,
  ShieldAlert,
  Theater,
  CheckCircle2,
  HardDrive,
} from "lucide-react";
import {
  INITIAL_AGENTS,
  INITIAL_KB_CHUNKS,
  INITIAL_KB_DOCS,
  INITIAL_KNOWLEDGE_BASES,
  ROLE_LABELS,
  simulatePermissionAwareRAG,
  type KnowledgeDocument,
  type TraceRetrievalHit,
} from "@/data/mockSeed";
import { Badge, Button, Card, Input, Switch } from "@/components/ui/primitives";
import { toast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";

const TEST_ROLES = [
  { key: "employee", label: "普通员工", roles: ["employee"] },
  { key: "hr_admin", label: "HR 管理员", roles: ["hr_admin", "employee"] },
  { key: "rd_lead", label: "研发负责人", roles: ["rd_lead", "employee"] },
  { key: "super_admin", label: "超级管理员", roles: ["super_admin"] },
];

export function KnowledgeBasePage() {
  const [selectedKbId, setSelectedKbId] = useState(INITIAL_KNOWLEDGE_BASES[0].id);
  const [activeTab, setActiveTab] = useState<"docs" | "chunks" | "hit_test">("docs");
  const [docs, setDocs] = useState<KnowledgeDocument[]>(INITIAL_KB_DOCS);

  // Hit Testing state
  const [testQuery, setTestQuery] = useState("P7 职级薪酬带宽和年终奖系数是多少？");
  const [testRoleKey, setTestRoleKey] = useState("employee");
  const [hitResults, setHitResults] = useState<TraceRetrievalHit[] | null>(null);

  const currentKb =
    INITIAL_KNOWLEDGE_BASES.find((k) => k.id === selectedKbId) ?? INITIAL_KNOWLEDGE_BASES[0];

  const kbDocs = useMemo(
    () => docs.filter((d) => d.kbId === selectedKbId),
    [docs, selectedKbId]
  );

  const kbChunks = useMemo(
    () =>
      INITIAL_KB_CHUNKS.filter((c) => kbDocs.some((d) => d.id === c.docId)),
    [kbDocs]
  );

  const handleSimulatedUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split(".").pop()?.toUpperCase();
    const fileType = (ext === "PDF" || ext === "DOCX" || ext === "MD" || ext === "XLSX"
      ? ext
      : "PDF") as KnowledgeDocument["fileType"];

    const newDoc: KnowledgeDocument = {
      id: `doc-up-${Date.now()}`,
      kbId: selectedKbId,
      title: file.name,
      fileSize: `${Math.max(12, Math.round(file.size / 1024))} KB`,
      fileType,
      chunkCount: 0,
      status: "indexing",
      enabled: true,
      allowedRoles: ["*"],
      updatedAt: "刚刚",
      minioObjectKey: `chenguang-agent/${selectedKbId}/${file.name}`,
    };

    setDocs((prev) => [newDoc, ...prev]);
    toast.info("文档已上传至 MinIO 桶", "正在后台进行文本解析与 BGE-M3 向量化切片...");

    // Simulate async indexing completion
    setTimeout(() => {
      setDocs((prev) =>
        prev.map((d) =>
          d.id === newDoc.id ? { ...d, status: "ready", chunkCount: 16 } : d
        )
      );
      toast.success("文档解析与向量化完成", `《${file.name}》已生成 16 个检索切片`);
    }, 2400);
    e.target.value = "";
  };

  const runHitTest = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!testQuery.trim()) return;
    const roleObj = TEST_ROLES.find((r) => r.key === testRoleKey) ?? TEST_ROLES[0];
    const sim = simulatePermissionAwareRAG({
      query: testQuery,
      agent: INITIAL_AGENTS[0],
      activeRoles: roleObj.roles,
      roleLabel: roleObj.label,
    });
    setHitResults(sim.trace.hits);
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            企业知识库与权限隔离 RAG
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            原文件托管于你的 MinIO 桶 <code className="font-mono">chenguang-agent</code>，每个文档与切片绑定 RBAC 角色白名单
          </p>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-700 shadow-xs transition-colors">
          <UploadCloud className="h-4 w-4" />
          上传文档到当前知识库
          <input
            type="file"
            accept=".pdf,.doc,.docx,.md,.txt,.xlsx"
            onChange={handleSimulatedUpload}
            className="hidden"
          />
        </label>
      </div>

      {/* KB Selector Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {INITIAL_KNOWLEDGE_BASES.map((kb) => {
          const active = kb.id === selectedKbId;
          return (
            <Card
              key={kb.id}
              onClick={() => {
                setSelectedKbId(kb.id);
                setHitResults(null);
              }}
              className={cn(
                "p-4 cursor-pointer transition-all",
                active
                  ? "border-blue-500 ring-2 ring-blue-500/15 bg-blue-50/25 dark:bg-blue-950/25"
                  : "hover:border-slate-300 dark:hover:border-slate-700"
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
                    <Database className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {kb.name}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">{kb.embeddingModel}</div>
                  </div>
                </div>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-2.5 line-clamp-2">
                {kb.description}
              </p>
              <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 tabular-nums">
                <span>
                  {kb.docCount} 文档 · {kb.totalChunks} 切片
                </span>
                <span>绑定 {kb.boundAgentCount} 个 Agent</span>
              </div>
            </Card>
          );
        })}
      </div>

      {/* KB Detail Workspace */}
      <Card className="overflow-hidden">
        {/* Tabs Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800 px-5 pt-3">
          <div className="flex items-center gap-5">
            {[
              { id: "docs", label: "文档管理 (MinIO)", icon: FileText, count: kbDocs.length },
              { id: "chunks", label: "切片预览与元数据", icon: Layers, count: kbChunks.length },
              { id: "hit_test", label: "召回命中测试 (含权限视角)", icon: Crosshair },
            ].map((t) => {
              const Icon = t.icon;
              const isActive = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setActiveTab(t.id as typeof activeTab)}
                  className={cn(
                    "flex items-center gap-1.5 pb-3 text-xs sm:text-sm font-medium border-b-2 transition-colors cursor-pointer",
                    isActive
                      ? "border-blue-600 text-blue-700 dark:text-blue-400"
                      : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{t.label}</span>
                  {t.count !== undefined && (
                    <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] tabular-nums">
                      {t.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="pb-2.5 hidden sm:flex items-center gap-1.5 text-[11px] text-slate-400">
            <HardDrive className="h-3.5 w-3.5" />
            <span>当前库：{currentKb.name}</span>
          </div>
        </div>

        {/* Tab 1: Documents */}
        {activeTab === "docs" && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-xs text-slate-500">
                  <th className="py-3 px-5 font-medium">文档名称 / MinIO 路径</th>
                  <th className="py-3 px-4 font-medium">可见角色 (RBAC ACL)</th>
                  <th className="py-3 px-4 font-medium">切片数</th>
                  <th className="py-3 px-4 font-medium">解析状态</th>
                  <th className="py-3 px-4 font-medium text-right">启用检索</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {kbDocs.map((doc) => (
                  <tr key={doc.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                    <td className="py-3.5 px-5">
                      <div className="flex items-center gap-2.5">
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {doc.fileType}
                        </Badge>
                        <div>
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {doc.title}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                            {doc.minioObjectKey} · {doc.fileSize}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex flex-wrap gap-1">
                        {doc.allowedRoles.map((r) => (
                          <Badge
                            key={r}
                            variant={r === "*" ? "blue" : "amber"}
                            className="text-[11px]"
                          >
                            <ShieldCheck className="h-3 w-3" />
                            {ROLE_LABELS[r] || r}
                          </Badge>
                        ))}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                      {doc.chunkCount} 段
                    </td>
                    <td className="py-3.5 px-4">
                      {doc.status === "ready" ? (
                        <Badge variant="emerald">
                          <CheckCircle2 className="h-3 w-3" /> 已向量化
                        </Badge>
                      ) : (
                        <Badge variant="blue">
                          <span className="h-1.5 w-1.5 rounded-full bg-blue-600 animate-pulse-dot" />
                          解析切片中...
                        </Badge>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <Switch
                        checked={doc.enabled}
                        onChange={(val) => {
                          setDocs((prev) =>
                            prev.map((d) => (d.id === doc.id ? { ...d, enabled: val } : d))
                          );
                          toast.info(val ? "已启用该文档检索" : "已暂停该文档参与召回");
                        }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 2: Chunks Preview */}
        {activeTab === "chunks" && (
          <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {kbChunks.map((chunk) => (
              <div
                key={chunk.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Badge variant="outline" className="font-mono text-[10px]">
                      #{String(chunk.index).padStart(3, "0")}
                    </Badge>
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {chunk.docTitle}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-slate-400 shrink-0">
                    {chunk.tokens} tokens
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {chunk.content}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/60 dark:border-slate-800">
                  <div className="flex flex-wrap gap-1">
                    {chunk.keywords.map((kw) => (
                      <span
                        key={kw}
                        className="rounded bg-slate-200/70 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-600 dark:text-slate-300"
                      >
                        #{kw}
                      </span>
                    ))}
                  </div>
                  <div className="flex gap-1">
                    {chunk.allowedRoles.map((r) => (
                      <Badge key={r} variant={r === "*" ? "blue" : "amber"} className="text-[10px]">
                        {ROLE_LABELS[r] || r}
                      </Badge>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Tab 3: Permission-Aware Hit Testing */}
        {activeTab === "hit_test" && (
          <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form onSubmit={runHitTest} className="lg:col-span-5 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Theater className="h-3.5 w-3.5 text-blue-600" />
                  1. 选择模拟检索角色（验证 RBAC 元数据过滤）
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {TEST_ROLES.map((r) => (
                    <button
                      type="button"
                      key={r.key}
                      onClick={() => setTestRoleKey(r.key)}
                      className={cn(
                        "rounded-lg border px-3 py-2 text-xs font-medium text-left transition-all cursor-pointer",
                        testRoleKey === r.key
                          ? "border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"
                          : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                      )}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  2. 输入测试查询语句
                </label>
                <Input
                  value={testQuery}
                  onChange={(e) => setTestQuery(e.target.value)}
                  placeholder="例如：P7 职级薪酬带宽是多少？"
                />
              </div>

              <Button type="submit" className="w-full">
                <Crosshair className="h-4 w-4" />
                运行混合检索 + RBAC 过滤测试
              </Button>
            </form>

            <div className="lg:col-span-7 space-y-3">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                召回与权限过滤结果
              </div>
              {!hitResults ? (
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-xs text-slate-400">
                  点击左侧「运行测试」，实时观察同一问题在不同角色视角下的召回分数与 RBAC 拦截状态
                </div>
              ) : (
                hitResults.map((hit) => {
                  const isDenied = hit.filteredReason === "rbac_denied";
                  return (
                    <div
                      key={hit.chunkId}
                      className={cn(
                        "rounded-xl border p-3.5 space-y-2",
                        isDenied
                          ? "border-rose-300 dark:border-rose-900 bg-rose-50/50 dark:bg-rose-950/20"
                          : hit.filteredReason === "below_threshold"
                          ? "border-slate-200 dark:border-slate-800 opacity-60"
                          : "border-emerald-300/80 dark:border-emerald-800 bg-emerald-50/30 dark:bg-emerald-950/15"
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                          {isDenied ? (
                            <ShieldAlert className="h-4 w-4 text-rose-600" />
                          ) : (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          )}
                          {hit.docTitle}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-mono font-semibold text-blue-600 tabular-nums">
                            相似度 {(hit.rerankScore * 100).toFixed(0)}%
                          </span>
                          {isDenied ? (
                            <Badge variant="rose">RBAC 权限拦截</Badge>
                          ) : hit.filteredReason === "below_threshold" ? (
                            <Badge variant="default">低于阈值</Badge>
                          ) : (
                            <Badge variant="emerald">放行命中</Badge>
                          )}
                        </div>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-200/70 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            isDenied ? "bg-rose-500" : "bg-emerald-500"
                          }`}
                          style={{ width: `${Math.round(hit.rerankScore * 100)}%` }}
                        />
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {isDenied
                          ? "🔒 命中了高密级文档，但当前模拟角色无访问权限，已在向量层被强制过滤！"
                          : hit.content}
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
