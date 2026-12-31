import { ModePicker, AdvancedOptions, defaults, needsVector } from "./RetrievalSettings";
import { useState, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Database, Download, Plus, Search, Upload, Trash2 } from "lucide-react";
import { Badge, Button, Card, Input, Textarea } from "@/components/ui/primitives";
import { Drawer } from "@/components/ui/Drawer";
import { toast } from "@/components/ui/Toast";
import { useAuthStore } from "@/store/authStore";
import {
  api,
  list,
  openAccess,
  downloadDocument,
  useRows,
  useAction,
  type Policy,
  type Kb,
  type Doc,
  type Advanced,
  type Hit,
  type Model,
  type RetrievalMode,
} from "@/api/live";
import { Access, Page, Notice, selectClass } from "./Common";

const statusLabels: Record<string, string> = {
  queued: "排队中",
  processing: "处理中",
  ready: "关键词就绪",
  failed: "处理失败",
};

function DocumentList({ kb, onPolicy }: { kb: Kb; onPolicy: (url: string) => void }) {
  const client = useQueryClient();
  const path = "/knowledge-bases/" + kb.id + "/documents";
  const docs = useQuery({
    queryKey: ["live", path, kb.active_index],
    queryFn: () => list<Doc>(path),
    refetchInterval: (q) =>
      q.state.data?.some((d) => ["queued", "processing"].includes(d.status)) ? 2000 : false,
    refetchOnWindowFocus: true,
  });
  useEffect(() => {
    if (docs.data) client.invalidateQueries({ queryKey: ["live", "/knowledge-bases"] });
  }, [client, docs.data]);
  const [focus, setFocus] = useState<Doc | null>(null);
  const chunks = useQuery({
    queryKey: ["live", "chunks", focus?.id],
    enabled: !!focus,
    queryFn: () =>
      api<{ items: { id: number; position: number; content: string }[]; total: number }>(
        "/documents/" + focus?.id + "/chunks?page_size=20",
      ),
  });
  const [action, setAction] = useState("");
  async function act(doc: Doc, operation: string) {
    const url = "/documents/" + doc.id;
    if (operation === "delete" && !window.confirm("确认删除《" + doc.title + "》及其原件和分块？")) return;
    setAction(operation);
    try {
      if (operation === "delete") await api(url, "DELETE");
      if (operation === "toggle") await api(url, "PATCH", { enabled: !doc.enabled });
      if (operation === "retry") await api(url + "/retry", "POST", undefined, crypto.randomUUID());
      if (operation === "download")
        await downloadDocument(doc.id, doc.title + (doc.title.match(/\.(md|txt)$/i) ? "" : ".txt"));
      await docs.refetch();
    } catch (err) {
      toast.error("操作失败", (err as Error).message);
    } finally {
      setAction("");
    }
  }

  return (
    <Card className="overflow-hidden">
      <div className="px-5 py-4 flex justify-between items-center">
        <h2 className="font-semibold">知识文档</h2>
        <Button size="sm" variant="ghost" onClick={() => docs.refetch()}>
          刷新
        </Button>
      </div>
      <Notice error={docs.error} />
      {docs.data?.length === 0 && (
        <p className="p-7 text-sm text-center text-slate-500">
          还没有可见文档。{kb.can_manage ? "从右上角上传第一份资料。" : ""}
        </p>
      )}
      {docs.data?.map((d) => (
        <div
          key={d.id}
          className="border-t border-slate-100 dark:border-slate-800 px-5 py-4 flex items-center justify-between gap-3 flex-wrap"
        >
          <div className="min-w-0">
            <h3 className="text-sm font-medium break-all">{d.title}</h3>
            <div className="flex gap-2 items-center mt-2 text-xs text-slate-500">
              <Badge
                variant={
                  d.status === "failed"
                    ? "rose"
                    : !d.enabled
                      ? "default"
                      : d.status === "ready"
                        ? "emerald"
                        : "amber"
                }
              >
                {d.enabled ? statusLabels[d.status] : "已停用"}
              </Badge>
              {d.enabled && kb.active_index && d.vector_version === kb.active_index && (
                <Badge variant="blue">向量就绪</Badge>
              )}
              {d.chunk_count} 段 · {Math.ceil(d.size_bytes / 1024)} KB
            </div>
          </div>
          <div className="flex flex-wrap gap-1">
            {d.status === "ready" && d.enabled && (
              <>
                <Button size="sm" variant="secondary" onClick={() => setFocus(d)}>
                  预览分块
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  title="下载原文"
                  disabled={!!action}
                  onClick={() => act(d, "download")}
                >
                  <Download className="size-4" />
                </Button>
              </>
            )}
            {kb.can_manage && (
              <>
                {d.status === "failed" && (
                  <Button size="sm" disabled={!!action} onClick={() => act(d, "retry")}>
                    重试
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => onPolicy("/documents/" + d.id)}>
                  权限
                </Button>
                <Button size="sm" variant="ghost" disabled={!!action} onClick={() => act(d, "toggle")}>
                  {d.enabled ? "停用" : "启用"}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  title="删除文档"
                  disabled={!!action}
                  onClick={() => act(d, "delete")}
                >
                  <Trash2 className="size-4 text-rose-500" />
                </Button>
              </>
            )}
          </div>
        </div>
      ))}
      <Drawer
        open={!!focus}
        onClose={() => setFocus(null)}
        title={focus?.title ?? "文档预览"}
        subtitle="按原文顺序预览前 20 个分块"
      >
        <Notice error={chunks.error} />
        {focus &&
          chunks.data?.items.map((c) => (
            <div className="mb-5" key={c.id}>
              <Badge>第 {c.position + 1} 段</Badge>
              <p className="text-sm mt-2 whitespace-pre-wrap break-words">{c.content}</p>
            </div>
          ))}
      </Drawer>
    </Card>
  );
}

const vectorLabels: Record<string, string> = {
  off: "未启用",
  idle: "等待可用文档",
  queued: "排队中",
  processing: "正在构建",
  failed: "构建失败",
  ready: "已就绪",
};

function ModelSelect({
  models,
  value,
  onChange,
}: {
  models: Model[];
  value: number;
  onChange: (id: number) => void;
}) {
  return (
    <select
      className={selectClass}
      aria-label="向量模型"
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    >
      <option value={0}>仅关键词</option>
      {!!value && !models.some((m) => m.id === value) && (
        <option disabled value={value}>
          当前模型不可用
        </option>
      )}
      {models.map((m) => (
        <option key={m.id} value={m.id} disabled={!m.enabled}>
          {m.name} · {m.dimension} 维{!m.enabled && "（不可用）"}
        </option>
      ))}
    </select>
  );
}

const costHint = "启用后，新增、重新启用文档或重建会把全库已启用的片段发送至所选向量模型，在线服务可能计费。";

function IndexPanel({ kb, models }: { kb: Kb; models: Model[] }) {
  const [target, setTarget] = useState(kb.embedding_model_id ?? 0);
  const pending = ["queued", "processing"].includes(kb.vector_status);
  const save = useAction(
    () =>
      api("/knowledge-bases/" + kb.id, "PATCH", {
        embedding_model_id: target || null,
        rebuild: !!target,
      }),
    () => toast.success(target ? "已提交索引任务" : "已关闭向量检索"),
  );
  return (
    <Card className="p-5 space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-semibold">向量索引</h2>
        <Badge variant={kb.vector_status === "failed" ? "rose" : kb.active_index ? "emerald" : "default"}>
          {vectorLabels[kb.vector_status]}
        </Badge>
        {kb.active_index && (
          <span className="text-xs text-slate-500">
            使用中 · {models.find((m) => m.id === kb.active_model_id)?.name || "当前模型"} · {kb.index_kind} ·{" "}
            {kb.active_index.slice(-8)}
          </span>
        )}
      </div>
      {kb.can_manage && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1">
              <ModelSelect models={models} value={target} onChange={setTarget} />
            </div>
            <Button
              variant="secondary"
              loading={save.isPending}
              disabled={(!target && !kb.embedding_model_id) || (!!target && pending)}
              onClick={() => {
                if (
                  window.confirm(
                    target ? costHint + "确认开始构建？" : "关闭后会移除索引，向量助手将无法检索。确认关闭？",
                  )
                )
                  save.mutate();
              }}
            >
              {!target
                ? "关闭索引"
                : target !== kb.embedding_model_id
                  ? "绑定并构建"
                  : kb.vector_status === "failed"
                    ? "重试构建"
                    : "重建索引"}
            </Button>
          </div>
          <p className="text-xs text-slate-500">
            {models.length ? costHint : "请先在模型管理中添加向量模型，或配置服务端 EMBEDDING_BASE_URL。"}
          </p>
          {pending && (
            <div className="space-y-1 text-xs">
              <progress
                aria-label="构建进度"
                className="w-full"
                max={kb.vector_total || 1}
                value={kb.vector_total ? kb.vector_done : undefined}
              />
              {kb.vector_total ? kb.vector_done + " / " + kb.vector_total + " 个片段" : "正在准备片段"}
            </div>
          )}
          {kb.vector_error && (
            <p role="alert" className="text-sm text-rose-600">
              {kb.vector_error}。{kb.active_index ? "旧索引仍可用。" : "可继续使用关键词检索。"}
            </p>
          )}
        </>
      )}
    </Card>
  );
}

function HitTest({ kb, models }: { kb: Kb; models?: Model[] }) {
  const [advanced, setAdvanced] = useState<Advanced>({});
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<RetrievalMode>("keyword");
  const [topK, setTopK] = useState(4);
  const [threshold, setThreshold] = useState(0.55);
  const results = useAction(() =>
    api<{ hits: Hit[]; elapsed_ms: number }>("/knowledge-bases/" + kb.id + "/search", "POST", {
      ...advanced,
      query: query.trim(),
      mode,
      top_k: topK,
      score_threshold: threshold,
    }),
  );
  return (
    <Card className="p-5 space-y-3">
      <h2 className="font-semibold">检索测试</h2>
      <fieldset disabled={results.isPending} className="grid gap-4 sm:grid-cols-3 items-center text-sm">
        <ModePicker
          value={mode}
          ready={!!kb.active_index}
          change={(next) => {
            setMode(next);
            setThreshold(defaults[next]);
            results.reset();
          }}
        />
        <label>
          最多 {topK} 个片段
          <input
            className="w-full"
            type="range"
            min={1}
            max={20}
            value={topK}
            onChange={(e) => {
              setTopK(+e.target.value);
              results.reset();
            }}
          />
        </label>
        <label>
          最低{mode === "vector" ? "余弦相似度" : "相关度"} {threshold.toFixed(2)}
          <input
            className="w-full"
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={threshold}
            onChange={(e) => {
              setThreshold(+e.target.value);
              results.reset();
            }}
          />
        </label>
      </fieldset>
      <fieldset disabled={results.isPending}>
        <AdvancedOptions
          models={models}
          value={advanced}
          change={(p) => {
            setAdvanced({ ...advanced, ...p });
            results.reset();
          }}
        />
      </fieldset>
      {needsVector(mode) && <p className="text-xs text-slate-500">问题将发送给当前生效的向量模型。</p>}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          results.mutate();
        }}
      >
        <Input
          placeholder="用当前账号查找原文，例如 年假怎么申请？"
          value={query}
          disabled={results.isPending}
          onChange={(e) => {
            setQuery(e.target.value);
            results.reset();
          }}
        />
        <Button disabled={!query.trim()} loading={results.isPending}>
          <Search className="size-4" />
          检索
        </Button>
      </form>
      {results.data && (
        <p className="text-xs text-slate-500">
          {results.data.hits.length} 个命中 · {results.data.elapsed_ms} ms
        </p>
      )}
      {results.data?.hits.map((h) => (
        <div key={h.chunk_id} className="rounded-lg bg-slate-50 dark:bg-slate-800 p-4 text-sm">
          <div className="flex justify-between">
            <strong>{h.title}</strong>
            <span className="flex gap-2 flex-wrap text-xs items-center">
              {Object.entries(h.ranks ?? {}).map(([k, r]) => (
                <span key={k}>
                  {k} #{r}
                </span>
              ))}
              <Badge variant="blue">
                {mode === "hybrid" ? "RRF " : ""}
                {h.score.toFixed(3)}
              </Badge>
              {h.rerank_score != null && <Badge variant="emerald">重排 {h.rerank_score.toFixed(3)}</Badge>}
            </span>
          </div>
          <p className="mt-2 whitespace-pre-wrap break-words">{h.excerpt}</p>
        </div>
      ))}
    </Card>
  );
}

export function LiveKnowledge() {
  const bases = useQuery({
    queryKey: ["live", "/knowledge-bases"],
    queryFn: () => list<Kb>("/knowledge-bases"),
    refetchInterval: (q) =>
      q.state.data?.some((b) => ["queued", "processing"].includes(b.vector_status)) ? 2000 : false,
  });
  const readModels = useAuthStore((s) => s.user?.permissions?.includes("model:read"));
  const models = useRows<Model>("/models", !!readModels);
  const embeddings = models.data?.filter((m) => m.kind === "embedding") ?? [];
  const canEvaluate = useAuthStore((s) => s.user?.permissions?.includes("evaluation:manage"));
  const [evaluationOnly, setEvaluationOnly] = useState(false);
  const [embeddingId, setEmbeddingId] = useState(0);
  const [selected, setSelected] = useState(0);
  const kb = bases.data?.find((x) => x.id === selected) ?? bases.data?.[0];
  const canCreate = useAuthStore((s) => s.user?.permissions?.includes("kb:manage"));
  const [panel, setPanel] = useState("");
  const [name, setName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [policy, setPolicy] = useState<Policy>(openAccess);
  const [target, setTarget] = useState("");
  const [stagedId, setStagedId] = useState(0);
  const [keys, setKeys] = useState<string[]>([]);
  function open(type: string) {
    setPanel(type);
    setEmbeddingId(0);
    setEvaluationOnly(false);
    setName("");
    setFile(null);
    setPolicy(openAccess);
    setStagedId(0);
    setKeys([crypto.randomUUID(), crypto.randomUUID()]);
  }
  async function editPolicy(url: string) {
    try {
      const data = await api<Policy>(url + "/access");
      open("修改访问范围");
      setTarget(url);
      setPolicy(data);
    } catch (e) {
      toast.error("读取权限失败", (e as Error).message);
    }
  }
  const save = useAction(
    async () => {
      if (panel === "新建知识库") {
        const created = await api<Kb>("/knowledge-bases", "POST", {
          name: name.trim(),
          access: policy,
          evaluation_only: evaluationOnly,
          embedding_model_id: embeddingId || null,
        });
        setSelected(created.id);
      } else if (panel === "上传文档" && kb && file) {
        let file_id = stagedId;
        if (!file_id) {
          const form = new FormData();
          form.append("file", file);
          file_id = (await api<{ id: number }>("/files", "POST", form, keys[0])).id;
          setStagedId(file_id);
        }
        await api(
          "/knowledge-bases/" + kb.id + "/documents",
          "POST",
          { file_id, title: name.trim(), access: policy },
          keys[1],
        );
      } else if (panel === "修改访问范围") {
        await api(target + "/access", "PUT", policy);
      }
    },
    () => {
      toast.success(panel === "上传文档" ? "已提交文档，处理完成后即可检索" : "已保存");
      setPanel("");
    },
  );

  return (
    <Page
      title="知识库"
      subtitle="上传 UTF-8 文本或 Markdown，按当前账号的权限测试检索。"
      action={
        canCreate && (
          <Button onClick={() => open("新建知识库")}>
            <Plus className="size-4" />
            新建知识库
          </Button>
        )
      }
    >
      <Notice error={bases.error} />
      <div className="grid lg:grid-cols-[240px_minmax(0,1fr)] gap-5 items-start">
        <Card className="p-2">
          {bases.data?.length === 0 && <p className="text-sm p-4 text-slate-500">暂无可访问的知识库</p>}
          {bases.data?.map((b) => (
            <button
              key={b.id}
              className={
                "text-sm w-full flex items-center gap-2 rounded-lg text-left p-3 cursor-pointer " +
                (b.id === kb?.id
                  ? "bg-blue-50 text-blue-600 dark:bg-blue-950"
                  : "hover:bg-slate-100 dark:hover:bg-slate-800")
              }
              onClick={() => setSelected(b.id)}
            >
              <Database className="size-4 shrink-0" />
              <span className="truncate">
                {b.name}
                {b.evaluation_only && " · 评测"}
              </span>
            </button>
          ))}
        </Card>
        {kb && (
          <div key={kb.id} className="space-y-4">
            <div className="flex gap-2 flex-wrap items-center">
              <h2 className="flex-1 font-semibold break-words">{kb.name}</h2>
              {kb.can_manage && (
                <>
                  {kb.evaluation_only ? (
                    <Badge variant="blue">评测专用 · 仅负责人可见</Badge>
                  ) : (
                    <Button variant="secondary" onClick={() => editPolicy("/knowledge-bases/" + kb.id)}>
                      知识库权限
                    </Button>
                  )}
                  <Button onClick={() => open("上传文档")}>
                    <Upload className="size-4" />
                    上传文档
                  </Button>
                </>
              )}
            </div>
            {(kb.can_manage || kb.embedding_model_id) && (
              <IndexPanel key={kb.embedding_model_id} kb={kb} models={embeddings} />
            )}
            <DocumentList kb={kb} onPolicy={editPolicy} />
            <HitTest key={kb.active_index} kb={kb} models={models.data} />
          </div>
        )}
      </div>
      <Drawer
        open={!!panel}
        title={panel}
        onClose={() => {
          if (!save.isPending) setPanel("");
        }}
        footer={
          <Button
            loading={save.isPending}
            disabled={
              (panel !== "修改访问范围" && !name.trim()) ||
              (panel === "上传文档" && !file) ||
              (policy.visibility === "restricted" && !policy.role_ids.length)
            }
            onClick={() => save.mutate()}
          >
            确认保存
          </Button>
        }
      >
        <div className="space-y-5">
          {panel === "上传文档" && (
            <div className="space-y-2">
              <div className="text-sm">选择文件 · 最大 10 MiB</div>
              <input
                type="file"
                className="text-sm file:bg-blue-50 file:text-blue-600 file:p-2 file:mr-3 file:rounded-lg"
                accept=".md,.txt"
                disabled={save.isPending || !!stagedId}
                onChange={(e) => {
                  const chosen = e.target.files?.[0] ?? null;
                  setFile(chosen);
                  setName(chosen?.name ?? "");
                  setKeys([crypto.randomUUID(), crypto.randomUUID()]);
                }}
              />
            </div>
          )}
          {panel !== "修改访问范围" && (
            <Input
              value={name}
              maxLength={panel === "上传文档" ? 200 : 100}
              onChange={(e) => setName(e.target.value)}
              placeholder={panel === "上传文档" ? "文档标题" : "知识库名称"}
            />
          )}
          {panel === "新建知识库" && (
            <label className="block space-y-2 text-sm">
              <span>向量模型（可选）</span>
              <ModelSelect models={embeddings} value={embeddingId} onChange={setEmbeddingId} />
            </label>
          )}
          {((panel === "新建知识库" && !!embeddingId) ||
            (panel === "上传文档" && !!kb?.embedding_model_id)) && (
            <p className="text-xs text-slate-500">{costHint}</p>
          )}
          {panel === "新建知识库" && canEvaluate && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={evaluationOnly}
                onChange={(e) => {
                  setEvaluationOnly(e.target.checked);
                  setPolicy(openAccess);
                }}
              />
              评测专用库 · 仅上传虚构资料，不能绑定正式助手
            </label>
          )}
          {!(panel === "新建知识库" && evaluationOnly) && <Access value={policy} onChange={setPolicy} />}
        </div>
      </Drawer>
    </Page>
  );
}
