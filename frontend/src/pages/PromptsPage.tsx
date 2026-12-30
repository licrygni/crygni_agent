import React, { useMemo, useState } from "react";
import { FileCode2, History, Copy, Plus, Sparkles } from "lucide-react";
import { INITIAL_PROMPTS, type PromptTemplateItem } from "@/data/mockSeed";
import { Badge, Button, Card, Input, Textarea } from "@/components/ui/primitives";
import { extractPromptVariables } from "@/lib/utils";
import { toast } from "@/components/ui/Toast";

export function PromptsPage() {
  const [prompts, setPrompts] = useState<PromptTemplateItem[]>(INITIAL_PROMPTS);
  const [selectedId, setSelectedId] = useState(INITIAL_PROMPTS[0].id);
  const [varValues, setVarValues] = useState<Record<string, string>>({
    company_name: "晨光科技",
    assistant_role: "HR 制度合规助手",
    user_role: "普通员工",
    contact_owner: "人力资源部 HRBP",
    service_name: "crygni_agent_api",
    tech_stack: "FastAPI + SQLAlchemy Async + MySQL 8.0",
    contract_type: "SaaS 年度采购",
  });

  const current = prompts.find((p) => p.id === selectedId) ?? prompts[0];
  const variables = useMemo(() => extractPromptVariables(current.content), [current.content]);

  const renderedPreview = useMemo(() => {
    let text = current.content;
    for (const v of variables) {
      const replacement = varValues[v] || `{{${v}}}`;
      text = text.replaceAll(`{{${v}}}`, replacement);
    }
    return text;
  }, [current.content, variables, varValues]);

  const updateCurrentContent = (val: string) => {
    setPrompts((prev) => prev.map((p) => (p.id === current.id ? { ...p, content: val } : p)));
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">提示词工程模板库</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            集中沉淀企业级 System Prompt，自动提取 <code className="font-mono">{`{{变量}}`}</code> 并支持版本追溯与一键导入编排台
          </p>
        </div>
        <Button
          onClick={() => {
            const newP: PromptTemplateItem = {
              id: `prm-${Date.now()}`,
              name: "新建企业提示词模板",
              category: "自定义",
              description: "双击下方内容编写你的系统提示词与 {{变量}}",
              version: "v1.0",
              updatedBy: "admin",
              updatedAt: "刚刚",
              usedByAgents: 0,
              content: "你是 {{company_name}} 的专属助手，请基于知识库严谨回答用户问题。",
              versions: [{ version: "v1.0", note: "初始化创建", author: "admin", date: "今天" }],
            };
            setPrompts((prev) => [newP, ...prev]);
            setSelectedId(newP.id);
            toast.success("已新建提示词模板");
          }}
        >
          <Plus className="h-4 w-4" />
          新建模板
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left List */}
        <div className="lg:col-span-4 space-y-2.5">
          {prompts.map((p) => {
            const active = p.id === selectedId;
            return (
              <Card
                key={p.id}
                onClick={() => setSelectedId(p.id)}
                className={`p-4 cursor-pointer transition-all ${
                  active
                    ? "border-blue-500 ring-2 ring-blue-500/15 bg-blue-50/25 dark:bg-blue-950/25"
                    : "hover:border-slate-300 dark:hover:border-slate-700"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold text-sm text-slate-900 dark:text-white">
                    {p.name}
                  </div>
                  <Badge variant="outline" className="font-mono text-[10px]">
                    {p.version}
                  </Badge>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 line-clamp-2">
                  {p.description}
                </p>
                <div className="flex items-center justify-between mt-3 text-[11px] text-slate-400">
                  <Badge variant="default" className="text-[10px]">
                    {p.category}
                  </Badge>
                  <span>被 {p.usedByAgents} 个 Agent 引用</span>
                </div>
              </Card>
            );
          })}
        </div>

        {/* Right Editor + Live Variable Preview */}
        <div className="lg:col-span-8 space-y-4">
          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileCode2 className="h-4 w-4 text-blue-600" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">{current.name}</h2>
                <Badge variant="blue" className="font-mono">
                  {current.version}
                </Badge>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  navigator.clipboard.writeText(renderedPreview);
                  toast.success("已复制渲染后的完整 Prompt");
                }}
              >
                <Copy className="h-3.5 w-3.5" />
                复制渲染结果
              </Button>
            </div>

            <Textarea
              rows={8}
              value={current.content}
              onChange={(e) => updateCurrentContent(e.target.value)}
              className="font-mono text-xs leading-relaxed"
            />

            {/* Extracted Variables Fill Form */}
            {variables.length > 0 && (
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <Sparkles className="h-3.5 w-3.5 text-violet-600" />
                  自动提取变量调试表单（共 {variables.length} 个）
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {variables.map((v) => (
                    <div key={v} className="space-y-1">
                      <label className="text-[11px] font-mono text-violet-700 dark:text-violet-300">
                        {`{{${v}}}`}
                      </label>
                      <Input
                        value={varValues[v] ?? ""}
                        onChange={(e) =>
                          setVarValues((prev) => ({ ...prev, [v]: e.target.value }))
                        }
                        placeholder={`输入 ${v} 测试值...`}
                        className="h-8 text-xs"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Rendered Preview */}
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-500">变量替换实时预览</div>
              <pre className="rounded-xl bg-slate-950 text-slate-200 p-4 text-xs font-mono whitespace-pre-wrap leading-relaxed">
                {renderedPreview}
              </pre>
            </div>
          </Card>

          {/* Version History */}
          <Card className="p-5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <History className="h-4 w-4 text-blue-600" />
              版本变更记录
            </div>
            <div className="space-y-2">
              {current.versions.map((ver) => (
                <div
                  key={ver.version}
                  className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {ver.version}
                    </Badge>
                    <span className="text-slate-700 dark:text-slate-200">{ver.note}</span>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    {ver.author} · {ver.date}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
