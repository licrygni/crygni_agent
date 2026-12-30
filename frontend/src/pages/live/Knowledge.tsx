import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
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
  type Hit,
} from "@/api/live";
import { Access, Page, Notice } from "./Common";

const statusLabels: Record<string, string> = {
  queued: "排队中",
  processing: "处理中",
  ready: "可检索",
  failed: "处理失败",
};

function DocumentList({ kb, onPolicy }: { kb: Kb; onPolicy: (url: string) => void }) {
  const path = "/knowledge-bases/" + kb.id + "/documents";
  const docs = useQuery({
    queryKey: ["live", path],
    queryFn: () => list<Doc>(path),
    refetchInterval: (q) =>
      q.state.data?.some((d) => ["queued", "processing"].includes(d.status)) ? 2000 : false,
    refetchOnWindowFocus: true,
  });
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

function HitTest({ kb }: { kb: Kb }) {
  const [query, setQuery] = useState("");
  const results = useAction(() =>
    api<{ hits: Hit[]; elapsed_ms: number }>("/knowledge-bases/" + kb.id + "/search", "POST", {
      query: query.trim(),
    }),
  );
  return (
    <Card className="p-5 space-y-3">
      <h2 className="font-semibold">检索测试</h2>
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
          onChange={(e) => setQuery(e.target.value)}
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
            <Badge variant="blue">{h.score.toFixed(2)}</Badge>
          </div>
          <p className="mt-2 whitespace-pre-wrap break-words">{h.excerpt}</p>
        </div>
      ))}
    </Card>
  );
}

export function LiveKnowledge() {
  const bases = useRows<Kb>("/knowledge-bases");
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
        const created = await api<Kb>("/knowledge-bases", "POST", { name: name.trim(), access: policy });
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
              <span className="truncate">{b.name}</span>
            </button>
          ))}
        </Card>
        {kb && (
          <div key={kb.id} className="space-y-4">
            <div className="flex gap-2 flex-wrap items-center">
              <h2 className="flex-1 font-semibold break-words">{kb.name}</h2>
              {kb.can_manage && (
                <>
                  <Button variant="secondary" onClick={() => editPolicy("/knowledge-bases/" + kb.id)}>
                    知识库权限
                  </Button>
                  <Button onClick={() => open("上传文档")}>
                    <Upload className="size-4" />
                    上传文档
                  </Button>
                </>
              )}
            </div>
            <DocumentList kb={kb} onPolicy={editPolicy} />
            <HitTest kb={kb} />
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
          <Access value={policy} onChange={setPolicy} />
        </div>
      </Drawer>
    </Page>
  );
}
