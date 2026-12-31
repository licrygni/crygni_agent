import { useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Send, Save } from "lucide-react";
import { Badge, Button, Card, Input, Textarea } from "@/components/ui/primitives";
import { toast } from "@/components/ui/Toast";
import {
  api,
  useRows,
  useAction,
  openAccess,
  type AgentConfig,
  type Draft,
  type Model,
  type Kb,
} from "@/api/live";
import { useAuthStore } from "@/store/authStore";
import { Page, Notice, Access, selectClass } from "./Common";

const initial: AgentConfig = {
  name: "",
  description: "",
  model_id: 1,
  mode: "keyword",
  kb_ids: [],
  access: openAccess,
  system_prompt: "依据知识库资料回答，并注明出处。",
  top_k: 4,
  score_threshold: 0.55,
  opening_message: "请告诉我你想查找的内容。",
};

export function LiveStudio() {
  const drafts = useRows<Draft>("/agents");
  const bases = useRows<Kb>("/knowledge-bases");
  const models = useRows<Model>("/models");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [config, setConfig] = useState<AgentConfig>(initial);
  const [dirty, setDirty] = useState(false);
  const canPublish = useAuthStore((s) => s.user?.permissions?.includes("agent:publish"));
  function update(fields: Partial<AgentConfig>) {
    setConfig({ ...config, ...fields });
    setDirty(true);
  }
  function edit(next: Draft | null) {
    setDraft(next);
    setConfig(next?.config ?? initial);
    setDirty(false);
  }
  const save = useAction(
    () =>
      draft
        ? api<Draft>("/agents/" + draft.id, "PUT", { expected_revision: draft.draft_revision, config })
        : api<Draft>("/agents", "POST", config),
    (data) => {
      edit(data);
      toast.success("已保存草稿", "发布后广场才会使用本次修改");
    },
  );
  const publish = useAction(
    () =>
      api<{ version: number }>(
        "/agents/" + draft!.id + "/publish",
        "POST",
        { expected_revision: draft!.draft_revision },
        crypto.randomUUID(),
      ),
    (result) => {
      setDraft({ ...draft!, published_version: result.version });
      toast.success("已发布版本 v" + result.version);
    },
  );
  const offline = useAction(
    () => api("/agents/" + draft!.id + "/unpublish", "POST"),
    () => {
      setDraft({ ...draft!, published_version: null });
      toast.success("助手已下架");
    },
  );
  const busy = save.isPending || publish.isPending || offline.isPending;

  return (
    <Page
      title="智能体编排台"
      subtitle="先保存草稿，再发布到智能体广场。已发布的版本不会跟随草稿修改。"
      action={
        <Button variant="secondary" disabled={busy} onClick={() => edit(null)}>
          <Plus className="size-4" />
          新建助手
        </Button>
      }
    >
      <Notice error={drafts.error || bases.error || models.error} />
      <div className="grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)] items-start">
        <Card className="p-2 space-y-1">
          {!drafts.data?.length && <p className="p-4 text-sm text-slate-500">填写配置，创建第一位助手。</p>}
          {drafts.data?.map((d) => (
            <button
              key={d.id}
              disabled={busy}
              onClick={() => edit(d)}
              className={
                "w-full flex justify-between p-3 text-sm cursor-pointer rounded-lg gap-1 " +
                (d.id === draft?.id
                  ? "bg-blue-50 text-blue-600 dark:bg-blue-950"
                  : "hover:bg-slate-100 dark:hover:bg-slate-800")
              }
            >
              <span className="truncate">{d.config.name}</span>
              <Badge variant={d.published_version ? "emerald" : "default"}>
                {d.published_version ? "v" + d.published_version : "草稿"}
              </Badge>
            </button>
          ))}
        </Card>
        <Card className="p-5 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">{draft ? "编辑助手" : "新建助手"}</h2>
            {draft && <Badge>草稿修订 {draft.draft_revision}</Badge>}
          </div>
          <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2 text-sm">
            <label className="space-y-2">
              <span>助手名称</span>
              <Input
                maxLength={100}
                placeholder="例如 人事制度助手"
                value={config.name}
                onChange={(e) => update({ name: e.target.value })}
              />
            </label>
            <label className="space-y-2">
              <span>回答方式</span>
              <select
                className={selectClass}
                value={config.model_id}
                onChange={(e) => update({ model_id: Number(e.target.value) })}
              >
                {models.data
                  ?.filter((m) => ["extractive", "llm"].includes(m.kind))
                  .map((m) => (
                    <option key={m.id} value={m.id} disabled={!m.enabled}>
                      {m.name}
                      {!m.enabled ? "（不可用）" : ""}
                    </option>
                  ))}
              </select>
            </label>
            {config.model_id !== 1 && (
              <label className="sm:col-span-2 space-y-2">
                <span>系统提示词 · 将发送已授权的片段至外部模型</span>
                <Textarea
                  rows={3}
                  value={config.system_prompt}
                  onChange={(e) => update({ system_prompt: e.target.value })}
                />
              </label>
            )}
            <label className="sm:col-span-2 space-y-2">
              <span>广场介绍</span>
              <Input
                value={config.description}
                maxLength={500}
                onChange={(e) => update({ description: e.target.value })}
                placeholder="这个助手能查到哪些信息？"
              />
            </label>
            <label className="sm:col-span-2 space-y-2">
              <span>开场白</span>
              <Input
                value={config.opening_message}
                maxLength={500}
                onChange={(e) => update({ opening_message: e.target.value })}
              />
            </label>
            <div className="sm:col-span-2 space-y-2">
              <label className="block space-y-2">
                <span>检索方式</span>
                <select
                  className={selectClass}
                  value={config.mode}
                  onChange={(e) => {
                    const mode = e.target.value === "vector" ? "vector" : "keyword";
                    update({ mode, score_threshold: mode === "vector" ? 0.54 : 0.55 });
                  }}
                >
                  <option value="keyword">关键词</option>
                  <option value="vector">向量 · 语义相似度</option>
                </select>
              </label>
              {config.mode === "vector" && (
                <p className="text-xs text-slate-500">
                  问题会发送到向量模型。所选库须有可用索引并使用同一模型版本，切换模型后请重新发布。
                </p>
              )}
              <h3>关联知识库</h3>
              <div className="flex flex-wrap gap-2">
                {bases.data?.map((b) => (
                  <label
                    key={b.id}
                    className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 flex items-center gap-2"
                  >
                    <input
                      type="checkbox"
                      checked={config.kb_ids.includes(b.id)}
                      onChange={(e) =>
                        update({
                          kb_ids: e.target.checked
                            ? [...config.kb_ids, b.id]
                            : config.kb_ids.filter((i) => i !== b.id),
                        })
                      }
                    />
                    {b.name}
                    <span className="text-xs text-slate-500">
                      {b.document_count} 份
                      {config.mode === "vector" &&
                        (b.active_index
                          ? " · " +
                            (models.data?.find((m) => m.id === b.active_model_id)?.name || b.index_kind)
                          : " · 索引未就绪")}
                    </span>
                  </label>
                ))}
                {!bases.data?.length && (
                  <Link className="text-blue-600" to="/knowledge">
                    先创建知识库并上传文档 →
                  </Link>
                )}
              </div>
            </div>
            <label className="space-y-2">
              <span>最多引用 {config.top_k} 个片段</span>
              <input
                type="range"
                min="1"
                max="20"
                className="w-full"
                value={config.top_k}
                onChange={(e) => update({ top_k: +e.target.value })}
              />
            </label>
            <label className="space-y-2">
              <span>最低相关度 {config.score_threshold.toFixed(2)}</span>
              <input
                type="range"
                min="0"
                max="1"
                step=".01"
                className="w-full"
                value={config.score_threshold}
                onChange={(e) => update({ score_threshold: +e.target.value })}
              />
            </label>
            <div className="sm:col-span-2">
              <Access value={config.access} onChange={(access) => update({ access })} />
            </div>
          </fieldset>
          <div className="flex flex-wrap gap-3 items-center">
            <Button
              variant="secondary"
              loading={save.isPending}
              disabled={
                busy ||
                !config.name.trim() ||
                !config.kb_ids.length ||
                (config.access.visibility === "restricted" && !config.access.role_ids.length)
              }
              onClick={() => save.mutate()}
            >
              <Save className="size-4" />
              保存草稿
            </Button>
            {canPublish && (
              <Button
                disabled={busy || !draft || dirty}
                loading={publish.isPending}
                onClick={() => publish.mutate()}
              >
                <Send className="size-4" />
                发布助手
              </Button>
            )}
            {draft?.published_version && (
              <>
                <Link className="text-blue-600 text-sm" to={"/chat?agent=" + draft.id}>
                  打开已发布版本 →
                </Link>
                {canPublish && (
                  <Button variant="ghost" disabled={busy} onClick={() => offline.mutate()}>
                    下架
                  </Button>
                )}
              </>
            )}
          </div>
        </Card>
      </div>
    </Page>
  );
}
