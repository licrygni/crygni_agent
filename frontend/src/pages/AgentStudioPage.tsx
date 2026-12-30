import React, { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Save,
  Rocket,
  Sliders,
  Database,
  FileCode2,
  ShieldCheck,
  Theater,
  Send,
  Trash2,
  Activity,
  FileText,
  Sparkles,
  Bot,
} from "lucide-react";
import {
  INITIAL_AGENTS,
  INITIAL_KNOWLEDGE_BASES,
  INITIAL_PROMPTS,
  ROLE_LABELS,
  simulatePermissionAwareRAG,
  type AgentItem,
  type ChatMessage,
  type MessageTrace,
} from "@/data/mockSeed";
import { Badge, Button, Input, Switch, Textarea } from "@/components/ui/primitives";
import { TraceXRayDrawer } from "@/components/ai/TraceXRayDrawer";
import { CitationDrawer } from "@/components/ai/CitationDrawer";
import { WidgetPublishDrawer } from "@/components/ai/WidgetPublishDrawer";
import { extractPromptVariables } from "@/lib/utils";
import { toast } from "@/components/ui/Toast";

const DEBUG_ROLES = [
  { key: "employee", label: "普通员工（受限视角）", roles: ["employee"] },
  { key: "hr_admin", label: "HR 管理员（含机密薪酬）", roles: ["hr_admin", "employee"] },
  { key: "rd_lead", label: "研发负责人（含生产 SOP）", roles: ["rd_lead", "employee"] },
  { key: "super_admin", label: "超级管理员（全权限）", roles: ["super_admin"] },
];

export function AgentStudioPage() {
  const [searchParams] = useSearchParams();
  const initId = searchParams.get("agent") || INITIAL_AGENTS[0].id;

  const [agents, setAgents] = useState<AgentItem[]>(INITIAL_AGENTS);
  const [selectedId, setSelectedId] = useState(initId);
  const agent = agents.find((a) => a.id === selectedId) ?? agents[0];

  // Right Live Debug State
  const [debugRoleKey, setDebugRoleKey] = useState("employee");
  const [debugInput, setDebugInput] = useState("");
  const [debugMessages, setDebugMessages] = useState<ChatMessage[]>([]);

  // Drawers
  const [publishOpen, setPublishOpen] = useState(false);
  const [activeTrace, setActiveTrace] = useState<MessageTrace | null>(null);
  const [activeCitation, setActiveCitation] = useState<
    NonNullable<ChatMessage["citations"]>[number] | null
  >(null);

  const promptVars = useMemo(
    () => extractPromptVariables(agent.systemPrompt),
    [agent.systemPrompt]
  );

  const updateAgent = (patch: Partial<AgentItem>) => {
    setAgents((prev) => prev.map((a) => (a.id === agent.id ? { ...a, ...patch } : a)));
  };

  const toggleKb = (kbId: string) => {
    const exists = agent.kbIds.includes(kbId);
    updateAgent({
      kbIds: exists ? agent.kbIds.filter((id) => id !== kbId) : [...agent.kbIds, kbId],
    });
  };

  const toggleAllowedRole = (roleCode: string) => {
    const exists = agent.allowedRoles.includes(roleCode);
    updateAgent({
      allowedRoles: exists
        ? agent.allowedRoles.filter((r) => r !== roleCode)
        : [...agent.allowedRoles, roleCode],
    });
  };

  const currentDebugRole = DEBUG_ROLES.find((r) => r.key === debugRoleKey) ?? DEBUG_ROLES[0];

  const runDebugQuery = (text?: string) => {
    const query = (text ?? debugInput).trim();
    if (!query) return;
    setDebugInput("");

    const sim = simulatePermissionAwareRAG({
      query,
      agent,
      activeRoles: currentDebugRole.roles,
      roleLabel: currentDebugRole.label,
    });

    const now = new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
    setDebugMessages((prev) => [
      ...prev,
      { id: `du-${Date.now()}`, role: "user", content: query, timestamp: now },
      {
        id: `da-${Date.now() + 1}`,
        role: "assistant",
        content: sim.answer,
        thinking: sim.thinking,
        citations: sim.citations,
        trace: sim.trace,
        timestamp: now,
      },
    ]);
  };

  return (
    <div className="flex flex-col h-[calc(100vh-3.5rem)] overflow-hidden">
      {/* Studio Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-2.5 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <Sliders className="h-4 w-4 text-blue-600" />
            <select
              value={selectedId}
              onChange={(e) => {
                setSelectedId(e.target.value);
                setDebugMessages([]);
              }}
              className="h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-sm font-semibold text-slate-900 dark:text-white outline-none"
            >
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.version})
                </option>
              ))}
            </select>
          </div>
          <Badge variant={agent.status === "published" ? "emerald" : "amber"}>
            {agent.status === "published" ? "已发布" : "草稿"}
          </Badge>
          <span className="text-xs text-slate-400 hidden 2xl:inline truncate">
            左侧调整模型、提示词与 RAG 参数，右侧切换角色视角验证权限隔离与链路指标
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => toast.success("编排草稿已保存", `${agent.name} 配置已本地暂存`)}
          >
            <Save className="h-3.5 w-3.5" />
            保存草稿
          </Button>
          <Button size="sm" variant="ai" onClick={() => setPublishOpen(true)}>
            <Rocket className="h-3.5 w-3.5" />
            发布与嵌入挂件
          </Button>
        </div>
      </div>

      {/* Main Split Pane */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0 overflow-hidden">
        {/* LEFT: Configuration Pane */}
        <div className="lg:col-span-6 xl:col-span-6 border-r border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-y-auto p-5 space-y-6">
          {/* 1. Model & Hyperparams */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                1. 模型引擎与采样参数
              </h3>
              <Badge variant="outline" className="font-mono text-[10px]">
                支持主备降级
              </Badge>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  绑定大模型
                </label>
                <select
                  value={agent.modelId}
                  onChange={(e) => updateAgent({ modelId: e.target.value })}
                  className="h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-mono text-slate-800 dark:text-slate-100 outline-none"
                >
                  <option value="deepseek-chat">deepseek-chat (DeepSeek-V3)</option>
                  <option value="deepseek-reasoner">deepseek-reasoner (DeepSeek-R1)</option>
                  <option value="qwen-max">qwen-max (通义千问 Max)</option>
                  <option value="qwen-plus">qwen-plus (通义千问 Plus)</option>
                  <option value="qwen2.5:14b-instruct">qwen2.5:14b (内网 Ollama)</option>
                </select>
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <label className="font-medium text-slate-700 dark:text-slate-300">
                    温度 Temperature
                  </label>
                  <span className="font-mono text-blue-600">{agent.temperature.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={agent.temperature}
                  onChange={(e) => updateAgent({ temperature: Number(e.target.value) })}
                  className="w-full accent-blue-600 mt-2"
                />
              </div>
            </div>
          </section>

          {/* 2. System Prompt */}
          <section className="space-y-2.5 pt-4 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <FileCode2 className="h-3.5 w-3.5 text-blue-600" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  2. 系统提示词 (System Prompt)
                </h3>
              </div>
              <select
                defaultValue=""
                onChange={(e) => {
                  const found = INITIAL_PROMPTS.find((p) => p.id === e.target.value);
                  if (found) {
                    updateAgent({ systemPrompt: found.content });
                    toast.info("已导入提示词模板", `${found.name} (${found.version})`);
                  }
                }}
                className="h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 text-[11px] text-slate-600 dark:text-slate-300 outline-none"
              >
                <option value="" disabled>
                  从提示词库一键导入...
                </option>
                {INITIAL_PROMPTS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.version})
                  </option>
                ))}
              </select>
            </div>
            <Textarea
              rows={6}
              value={agent.systemPrompt}
              onChange={(e) => updateAgent({ systemPrompt: e.target.value })}
              className="font-mono text-xs leading-relaxed"
            />
            {promptVars.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-slate-400">自动识别模板变量：</span>
                {promptVars.map((v) => (
                  <Badge key={v} variant="violet" className="font-mono">
                    {`{{${v}}}`}
                  </Badge>
                ))}
              </div>
            )}
          </section>

          {/* 3. Knowledge Base (RAG) */}
          <section className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Database className="h-3.5 w-3.5 text-blue-600" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  3. 挂载企业知识库 & 检索策略
                </h3>
              </div>
              <span className="text-[11px] text-slate-400">已选 {agent.kbIds.length} 个</span>
            </div>

            <div className="space-y-2">
              {INITIAL_KNOWLEDGE_BASES.map((kb) => {
                const active = agent.kbIds.includes(kb.id);
                return (
                  <label
                    key={kb.id}
                    className={`flex items-center justify-between gap-3 rounded-xl border p-3 cursor-pointer transition-all ${
                      active
                        ? "border-blue-500 bg-blue-50/40 dark:bg-blue-950/30"
                        : "border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={() => toggleKb(kb.id)}
                        className="mt-0.5 h-4 w-4 rounded text-blue-600"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {kb.name}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          {kb.docCount} 份文档 · {kb.totalChunks} 切片 · {kb.embeddingModel}
                        </div>
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 p-3 border border-slate-200/70 dark:border-slate-800 text-xs">
              <div>
                <div className="text-slate-500 text-[11px]">Top-K 召回</div>
                <Input
                  type="number"
                  min={1}
                  max={10}
                  value={agent.topK}
                  onChange={(e) => updateAgent({ topK: Number(e.target.value) })}
                  className="h-7 mt-1 font-mono text-xs"
                />
              </div>
              <div>
                <div className="text-slate-500 text-[11px]">相似度阈值</div>
                <Input
                  type="number"
                  step={0.05}
                  min={0.1}
                  max={0.95}
                  value={agent.scoreThreshold}
                  onChange={(e) => updateAgent({ scoreThreshold: Number(e.target.value) })}
                  className="h-7 mt-1 font-mono text-xs"
                />
              </div>
              <div className="flex flex-col justify-between">
                <div className="text-slate-500 text-[11px]">BGE Rerank 重排</div>
                <div className="mt-1.5">
                  <Switch
                    checked={agent.rerankEnabled}
                    onChange={(v) => updateAgent({ rerankEnabled: v })}
                  />
                </div>
              </div>
            </div>
          </section>

          {/* 4. RBAC Visibility ACL */}
          <section className="space-y-2.5 pt-4 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                4. 智能体可见范围授权（RBAC）
              </h3>
            </div>
            <div className="flex flex-wrap gap-2">
              {["*", "super_admin", "hr_admin", "rd_lead", "employee"].map((r) => {
                const selected = agent.allowedRoles.includes(r);
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => toggleAllowedRole(r)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      selected
                        ? "border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"
                        : "border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                  >
                    {ROLE_LABELS[r] || r}
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* RIGHT: Live Preview & Permission-Aware Debug Pane */}
        <div className="lg:col-span-6 xl:col-span-6 flex flex-col min-h-0 bg-slate-50/70 dark:bg-slate-950">
          {/* Debug Toolbar with Signature Role Perspective Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-300">
                <Theater className="h-4 w-4" />
                模拟角色视角：
              </span>
              <select
                value={debugRoleKey}
                onChange={(e) => {
                  setDebugRoleKey(e.target.value);
                  toast.info(
                    "已切换调试角色视角",
                    "再次发送同一句机密问题，对比 RBAC 检索拦截与放行差异！"
                  );
                }}
                className="h-7 rounded-lg border border-blue-300 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/50 px-2 text-xs font-medium text-blue-800 dark:text-blue-200 outline-none"
              >
                {DEBUG_ROLES.map((r) => (
                  <option key={r.key} value={r.key}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setDebugMessages([])}
              disabled={debugMessages.length === 0}
            >
              <Trash2 className="h-3.5 w-3.5" />
              清空对话
            </Button>
          </div>

          {/* Debug Chat Stream */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {debugMessages.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900/60 p-5 space-y-3.5 my-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <Sparkles className="h-4 w-4 text-blue-600" />
                  实时预览与「权限隔离 RAG」演练台
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  点下面任意测试问题直接试跑：先保持顶部为 <strong>「普通员工」</strong> 问薪酬问题，系统会自动拦截机密文档；再切换为 <strong>「HR 管理员」</strong> 问同一句，即可查看完整授权回答与 X-Ray 透视！
                </p>
                <div className="flex flex-col gap-2">
                  {[
                    "P7 职级的薪酬带宽和 S 级年终奖系数是多少？",
                    "试用期员工可以请年假吗？弹性打卡怎么算？",
                    "FastAPI 报 QueuePool limit reached 连接池耗尽怎么排查？",
                  ].map((q) => (
                    <button
                      key={q}
                      onClick={() => runDebugQuery(q)}
                      className="text-left rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:border-blue-400 hover:bg-blue-50/40 transition-colors cursor-pointer"
                    >
                      ▶ {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              debugMessages.map((msg) => (
                <div key={msg.id} className="space-y-1.5">
                  {msg.role === "user" ? (
                    <div className="flex justify-end">
                      <div className="rounded-2xl rounded-tr-sm bg-blue-600 text-white px-3.5 py-2 text-xs max-w-[85%]">
                        {msg.content}
                      </div>
                    </div>
                  ) : (
                    <div className="flex gap-2.5">
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white mt-0.5">
                        <Bot className="h-3.5 w-3.5" />
                      </div>
                      <div className="flex-1 rounded-2xl rounded-tl-sm border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5 shadow-2xs">
                        <div className="ai-markdown text-xs sm:text-sm text-slate-800 dark:text-slate-100">
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                        </div>

                        {msg.citations && msg.citations.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                            {msg.citations.map((c) => (
                              <button
                                key={c.chunkId}
                                onClick={() => setActiveCitation(c)}
                                className="inline-flex items-center gap-1 rounded bg-blue-50 dark:bg-blue-950/50 px-2 py-0.5 text-[11px] text-blue-700 dark:text-blue-300 hover:bg-blue-100 cursor-pointer"
                              >
                                <FileText className="h-3 w-3" /> [{c.index}] {c.docTitle.slice(0, 14)}...
                              </button>
                            ))}
                          </div>
                        )}

                        {msg.trace && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 px-2.5 py-1.5 text-[11px]">
                            <div className="flex items-center gap-2 text-slate-500 tabular-nums">
                              <span>视角：{msg.trace.roleLabel.split("（")[0]}</span>
                              <span>·</span>
                              <span>TTFT {msg.trace.ttftMs}ms</span>
                              {msg.trace.hits.some((h) => h.filteredReason === "rbac_denied") && (
                                <Badge variant="rose" className="text-[10px]">
                                  RBAC 已拦截机密
                                </Badge>
                              )}
                            </div>
                            <button
                              onClick={() => setActiveTrace(msg.trace!)}
                              className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline cursor-pointer"
                            >
                              <Activity className="h-3 w-3" />
                              打开 X-Ray 透视
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Debug Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runDebugQuery();
            }}
            className="border-t border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex items-center gap-2"
          >
            <Input
              value={debugInput}
              onChange={(e) => setDebugInput(e.target.value)}
              placeholder={`以「${currentDebugRole.label.split("（")[0]}」视角输入调试问题...`}
            />
            <Button type="submit" disabled={!debugInput.trim()}>
              <Send className="h-3.5 w-3.5" />
              调试
            </Button>
          </form>
        </div>
      </div>

      {/* Drawers */}
      <WidgetPublishDrawer
        agent={agent}
        open={publishOpen}
        onClose={() => setPublishOpen(false)}
      />
      <TraceXRayDrawer
        trace={activeTrace}
        open={!!activeTrace}
        onClose={() => setActiveTrace(null)}
      />
      <CitationDrawer
        citation={activeCitation}
        open={!!activeCitation}
        onClose={() => setActiveCitation(null)}
      />
    </div>
  );
}
