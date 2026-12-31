import { useState, useRef } from "react";
import { useQuery, useIsFetching, useQueryClient, useMutation } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowRight, Check, FlaskConical, ListChecks, Play, Plus } from "lucide-react";
import { Badge, Button, Card, Input } from "@/components/ui/primitives";
import { Drawer } from "@/components/ui/Drawer";
import { toast } from "@/components/ui/Toast";
import { useAuthStore } from "@/store/authStore";
import {
  api,
  list,
  useRows,
  type Kb,
  type Doc,
  type Model,
  type Advanced,
  type RetrievalMode,
} from "@/api/live";
import { Page, Notice, selectClass } from "./Common";
import { ModePicker, AdvancedOptions, defaults, labels, needsVector } from "./RetrievalSettings";

type Dataset = { id: number; kb_id: number; name: string; revision: number; case_count: number };
type Spec = {
  query: string;
  persona: string;
  expected_document_ids: number[];
  forbidden_document_ids: number[];
  expected_excerpt?: string | null;
};
type Case = { id: number; spec: Spec };
type Config = Advanced & { mode: RetrievalMode; top_k: number; score_threshold: number };
type Run = {
  id: number;
  state: string;
  total: number;
  finished: number;
  failed: number;
  error: string | null;
  config: Config;
  group_key: string;
  revision: number;
  index_version: string | null;
  violations: number;
  metrics: {
    hits: number;
    positives: number;
    empty_passes: number;
    negatives: number;
    p95_ms: number;
    errors: number;
    mrr: number | null;
    cost: number | null;
    rerank_pairs: number;
    mean_stage_ms: Record<string, number>;
  };
};
type Result = {
  case_id: number;
  state: string;
  elapsed_ms: number;
  detail: {
    rank: number | null;
    verdict: string;
    code?: number;
    ranking?: { chunk_id: number; document_id: number; score: number; rerank_score: number | null }[];
  };
};
const dsPath = "/evaluation-datasets";
const runsPath = "/evaluation-runs";
const status: Record<string, string> = {
  queued: "排队",
  running: "运行中",
  failed: "中断",
  completed: "完成",
};
const verdict: Record<string, string> = {
  forbidden: "禁止来源",
  hit: "命中",
  empty: "正确拒答",
  miss: "漏检",
  false_hit: "误命中",
  error: "执行异常",
};
const setup = (c: Config) =>
  [
    labels[c.mode],
    "K=" + c.top_k,
    "阈值 " + c.score_threshold,
    c.rerank_model_id && (c.rerank_model_id === 2147483646 ? "本机 BGE 重排" : "重排 #" + c.rerank_model_id),
    c.rewrite && "改写",
    c.parent_context && "父段",
  ]
    .filter(Boolean)
    .join(" · ");
const ratio = (a: number, b: number) => (b ? a + "/" + b : "—");

function useExperimentAction<T>(fn: () => Promise<T>, done: (result: T) => void) {
  const client = useQueryClient();
  const queries = {
    predicate: (q: { queryKey: readonly unknown[] }) =>
      q.queryKey[0] === "live" && String(q.queryKey[1]).startsWith("/evaluation-"),
  };
  return useMutation({
    mutationFn: fn,
    onSuccess: async (result) => {
      await client.cancelQueries(queries);
      await client.invalidateQueries(queries);
      done(result);
    },
    onError: (error: Error) => toast.error("评测操作未完成", error.message),
  });
}

function AddCase({ dataset, docs, close }: { dataset: Dataset; docs: Doc[]; close: () => void }) {
  const [query, setQuery] = useState("");
  const [persona, setPersona] = useState("employee");
  const [expected, setExpected] = useState<number[]>([]);
  const [forbidden, setForbidden] = useState<number[]>([]);
  const [empty, setEmpty] = useState(false);
  const [excerpt, setExcerpt] = useState("");
  const save = useExperimentAction(
    () =>
      api(dsPath + "/" + dataset.id + "/cases", "POST", {
        query,
        persona,
        expected_document_ids: expected,
        forbidden_document_ids: forbidden,
        expect_empty: empty,
        expected_excerpt: empty ? null : excerpt.trim() || null,
      }),
    () => {
      toast.success("已添加用例");
      close();
    },
  );
  const pick = (ids: number[], id: number) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  return (
    <Drawer
      open
      title="添加用例"
      onClose={close}
      footer={
        <Button
          loading={save.isPending}
          disabled={!query.trim() || (!empty && !expected.length)}
          onClick={() => save.mutate()}
        >
          添加用例
        </Button>
      }
    >
      <div className="space-y-5 text-sm">
        <label className="block space-y-2">
          <span>测试问题</span>
          <Input
            placeholder="例如 年假怎么申请？"
            value={query}
            maxLength={2000}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <label className="block space-y-2">
          <span>评测身份</span>
          <select className={selectClass} value={persona} onChange={(e) => setPersona(e.target.value)}>
            <option value="employee">普通员工</option>
            <option value="hr_admin">人事人员</option>
          </select>
        </label>
        <label className="flex gap-2">
          <input
            type="checkbox"
            checked={empty}
            onChange={(e) => {
              setEmpty(e.target.checked);
              setExpected([]);
            }}
          />
          预期无结果
        </label>
        <div className="grid grid-cols-[1fr_56px_56px] gap-2 text-xs text-slate-500">
          <span>资料来源</span>
          <span>应命中</span>
          <span>禁止</span>
        </div>
        {docs.map((d) => (
          <div key={d.id} className="grid grid-cols-[1fr_56px_56px] gap-2 items-center">
            <span className="break-all">{d.title}</span>
            <input
              aria-label={"应命中 " + d.title}
              type="checkbox"
              disabled={empty || forbidden.includes(d.id)}
              checked={expected.includes(d.id)}
              onChange={() => setExpected(pick(expected, d.id))}
            />
            <input
              aria-label={"禁止 " + d.title}
              type="checkbox"
              disabled={expected.includes(d.id)}
              checked={forbidden.includes(d.id)}
              onChange={() => setForbidden(pick(forbidden, d.id))}
            />
          </div>
        ))}
        {!empty && (
          <Input
            placeholder="预期原句（可选，包含该文字才算命中）"
            value={excerpt}
            maxLength={900}
            onChange={(e) => setExcerpt(e.target.value)}
          />
        )}
        <p className="text-xs leading-5 text-slate-500">
          同题任一预期来源命中即可。出现禁止来源即判失败，执行异常单独统计。
        </p>
      </div>
    </Drawer>
  );
}

function Results({ run, group, cases }: { run: Run; group: Run[]; cases: Case[] }) {
  const [filter, setFilter] = useState("all");
  const [compare, setCompare] = useState(0);
  const rows = useRows<Result>(runsPath + "/" + run.id + "/results");
  const other = useRows<Result>(runsPath + "/" + compare + "/results", !!compare);
  const before = new Map(other.data?.map((x) => [x.case_id, x]));
  const specs = new Map(cases.map((c) => [c.id, c.spec]));
  const metrics = run.metrics;
  const visible = rows.data?.filter((r) => {
    const prev = before.get(r.case_id);
    if (filter === "changed") return prev && (prev.state !== r.state || prev.detail.rank !== r.detail.rank);
    return filter === "all" || r.state === filter;
  });
  return (
    <div className="border-t border-slate-200 dark:border-slate-700 p-5 space-y-4">
      <div className="flex gap-3 flex-wrap items-center text-sm">
        <strong className="mr-auto">实验 #{run.id} · 逐题结果</strong>
        <select
          aria-label="对照实验"
          className={selectClass + " max-w-xs"}
          value={compare}
          onChange={(e) => {
            setCompare(+e.target.value);
            setFilter("all");
          }}
        >
          <option value={0}>选择同组实验作为对照</option>
          {group
            .filter((g) => g.id !== run.id && g.state === "completed")
            .map((g) => (
              <option value={g.id} key={g.id}>
                #{g.id} · {setup(g.config)}
              </option>
            ))}
        </select>
        <select
          aria-label="结果筛选"
          className={selectClass + " max-w-36"}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="all">全部结果</option>
          <option value="failed">未通过</option>
          <option value="error">执行异常</option>
          {!!compare && <option value="changed">判分或排名变化</option>}
        </select>
      </div>
      <p className="text-xs leading-6 text-slate-500">
        MRR {metrics.mrr?.toFixed(3) ?? "—"} · 重排 {metrics.rerank_pairs} 对 · API 费用{" "}
        {metrics.cost === 0 ? "¥0" : "未知"} · 阶段均耗时（ms）{" "}
        {Object.entries(metrics.mean_stage_ms)
          .map(([name, n]) => name + " " + n)
          .join(" / ")}
      </p>
      <Notice error={rows.error || other.error} />
      {visible?.map((r) => {
        const prev = before.get(r.case_id),
          spec = specs.get(r.case_id);
        const outcome = (x: Result) =>
          verdict[x.detail.verdict] + (x.detail.rank ? " #" + x.detail.rank : "");
        return (
          <div key={r.case_id} className="rounded-lg bg-slate-50 dark:bg-slate-800 p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500">{spec?.persona === "employee" ? "员工" : "人事"}</span>
              <strong className="flex-1 min-w-36 break-all">{spec?.query}</strong>
              {prev && (
                <>
                  <span className="text-xs">
                    {outcome(prev)} · {prev.elapsed_ms} ms
                  </span>
                  <ArrowRight className="size-3" />
                </>
              )}
              <Badge variant={r.state === "passed" ? "emerald" : "rose"}>{outcome(r)}</Badge>
              <span className="text-xs">{r.elapsed_ms} ms</span>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              {r.detail.code
                ? "请求异常 " + r.detail.code
                : r.detail.ranking
                    ?.map(
                      (x, i) =>
                        "#" +
                        (i + 1) +
                        " 文档 " +
                        x.document_id +
                        " / 分块 " +
                        x.chunk_id +
                        " · " +
                        (x.rerank_score ?? x.score).toFixed(3),
                    )
                    .join("    ") || "无可展示候选"}
            </p>
          </div>
        );
      })}
      {!rows.isLoading && !visible?.length && <p className="text-sm text-slate-500">没有符合条件的结果</p>}
    </div>
  );
}

function Experiment({ dataset, base }: { dataset: Dataset; base?: Kb }) {
  const refreshing = useIsFetching({ queryKey: ["live", dsPath], exact: true }) > 0;
  const client = useQueryClient();
  const cases = useRows<Case>(dsPath + "/" + dataset.id + "/cases");
  const docs = useRows<Doc>("/knowledge-bases/" + dataset.kb_id + "/documents");
  const readModels = useAuthStore((s) => s.user?.permissions?.includes("model:read"));
  const models = useRows<Model>("/models", !!readModels);
  const ready = docs.data?.filter((d) => d.enabled && d.status === "ready") ?? [];
  const [adding, setAdding] = useState(false),
    [view, setView] = useState("runs");
  const [selected, setSelected] = useState(0);
  const [config, setConfig] = useState<Config>({ mode: "keyword", top_k: 3, score_threshold: 0.55 });
  const key = useRef("");
  const change = (fields: Partial<Config>) => {
    key.current = "";
    setConfig((c) => ({ ...c, ...fields }));
  };
  const history = runsPath + "?dataset_id=" + dataset.id;
  const runs = useQuery({
    queryKey: ["live", history],
    queryFn: () => list<Run>(history),
    refetchInterval: (q) =>
      q.state.data?.some((r) => ["queued", "running"].includes(r.state)) ? 1500 : false,
  });
  const submit = useExperimentAction(
    () => {
      key.current ||= crypto.randomUUID();
      return api<Run>(
        runsPath,
        "POST",
        { dataset_id: dataset.id, expected_revision: dataset.revision, ...config },
        key.current,
      ).catch((e) => {
        client.invalidateQueries({ queryKey: ["live", dsPath] });
        throw e;
      });
    },
    (r) => {
      key.current = "";
      setSelected(r.id);
      setView("runs");
      toast.success("实验已排队");
    },
  );
  const active = runs.data?.find((r) => r.id === selected) ?? runs.data?.[0];
  const needsIndex = needsVector(config.mode) && !base?.active_index;
  return (
    <section className="space-y-4 min-w-0">
      <Notice error={cases.error || docs.error || runs.error || models.error} />
      <Card className="p-5 space-y-5">
        <header className="flex items-center gap-3 flex-wrap">
          <div className="mr-auto">
            <h2 className="text-lg font-semibold break-all">{dataset.name}</h2>
            <p className="text-xs text-slate-500 mt-1">
              {base?.name} · 修订 {dataset.revision} · {dataset.case_count} 道题
            </p>
          </div>
          <Button variant="secondary" disabled={!ready.length} onClick={() => setAdding(true)}>
            <Plus className="size-4" />
            添加用例
          </Button>
        </header>
        {!ready.length && (
          <p className="rounded-lg bg-blue-50 dark:bg-blue-950 p-3 text-sm">
            请先到{" "}
            <Link className="text-blue-600 underline" to="/knowledge">
              知识库
            </Link>{" "}
            上传虚构资料，等待文档就绪。
          </p>
        )}
        <fieldset disabled={submit.isPending} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-[2fr_1fr_1.5fr] text-sm">
            <label className="space-y-2">
              <span>检索方式</span>
              <ModePicker
                value={config.mode}
                change={(mode) => change({ mode, score_threshold: defaults[mode] })}
              />
            </label>
            <label className="space-y-2">
              <span>Top K</span>
              <select
                className={selectClass}
                value={config.top_k}
                onChange={(e) => change({ top_k: +e.target.value })}
              >
                {Array.from({ length: 20 }, (_, i) => (
                  <option key={i + 1}>{i + 1}</option>
                ))}
              </select>
            </label>
            <label className="space-y-3">
              <span>最低分 {config.score_threshold.toFixed(2)}</span>
              <input
                className="block w-full"
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={config.score_threshold}
                onChange={(e) => change({ score_threshold: +e.target.value })}
              />
            </label>
          </div>
          <AdvancedOptions value={config} change={change} models={models.data} />
        </fieldset>
        <div className="flex flex-wrap items-center gap-3 border-t pt-4 border-slate-200 dark:border-slate-700">
          <p className="flex-1 min-w-48 text-xs text-slate-500">
            {needsIndex
              ? "请先为评测库构建向量索引。"
              : needsVector(config.mode)
                ? "全部测试问题将发送至当前向量模型。"
                : "评测只执行检索，不生成对话答案。"}
          </p>
          <Button
            loading={submit.isPending}
            disabled={
              refreshing ||
              cases.isFetching ||
              cases.data?.length !== dataset.case_count ||
              needsIndex ||
              !dataset.case_count ||
              !ready.length
            }
            onClick={() => submit.mutate()}
          >
            <Play className="size-4" />
            启动实验
          </Button>
        </div>
      </Card>
      <Card className="overflow-hidden">
        <div className="flex gap-6 px-5 border-b border-slate-200 dark:border-slate-700">
          {[
            ["runs", "实验对比"],
            ["cases", "测试用例"],
          ].map(([code, title]) => (
            <button
              key={code}
              onClick={() => setView(code)}
              className={
                "py-4 text-sm border-b-2 cursor-pointer " +
                (view === code
                  ? "border-blue-600 font-semibold text-blue-600"
                  : "border-transparent text-slate-500")
              }
            >
              {title}
            </button>
          ))}
        </div>
        {view === "cases" ? (
          <div className="divide-y divide-slate-100 dark:divide-slate-700">
            {cases.data?.map(({ id, spec }) => (
              <div key={id} className="px-5 py-4 text-sm">
                <Badge variant="blue">{spec.persona === "employee" ? "员工" : "人事"}</Badge>{" "}
                <strong className="break-all">{spec.query}</strong>
                <p className="text-xs text-slate-500 mt-2">
                  {spec.expected_document_ids.length
                    ? "应命中文档 " + spec.expected_document_ids.join("、")
                    : "预期无结果"}{" "}
                  · 禁止来源 {spec.forbidden_document_ids.join("、") || "无"}
                </p>
                {spec.expected_excerpt && <p className="text-xs mt-2 break-all">{spec.expected_excerpt}</p>}
              </div>
            ))}
            {!cases.data?.length && (
              <p className="p-5 text-sm text-slate-500">还没有用例，请选择评测身份并标记预期来源。</p>
            )}
          </div>
        ) : (
          <>
            {active ? (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs whitespace-nowrap">
                    <thead className="text-slate-500 bg-slate-50 dark:bg-slate-800">
                      <tr>
                        {["实验 / 对照组", "命中", "正确拒答", "越权", "异常", "P95"].map((t) => (
                          <th className="py-3 px-4 font-medium" key={t}>
                            {t}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {runs.data?.map((r) => {
                        const m = r.metrics,
                          done = r.state === "completed";
                        return (
                          <tr
                            key={r.id}
                            className={
                              "border-t border-slate-100 dark:border-slate-700 " +
                              (r.id === active.id ? "bg-blue-50 dark:bg-blue-950" : "")
                            }
                          >
                            <td className="py-3 px-4">
                              <button
                                onClick={() => setSelected(r.id)}
                                className="text-left cursor-pointer text-blue-600 font-medium hover:underline"
                              >
                                #{r.id} · {setup(r.config)}
                              </button>
                              <p className="text-slate-500 mt-1">
                                {r.group_key.slice(0, 8)} · {status[r.state]} {r.finished}/{r.total}
                              </p>
                            </td>
                            <td className="px-4">{done ? ratio(m.hits, m.positives) : "—"}</td>
                            <td className="px-4">{done ? ratio(m.empty_passes, m.negatives) : "—"}</td>
                            <td className={"px-4 " + (r.violations ? "text-rose-600 font-bold" : "")}>
                              {r.violations}
                            </td>
                            <td className="px-4">{m.errors ?? "—"}</td>
                            <td className="px-4">{done ? m.p95_ms + " ms" : "—"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {active.error && (
                  <p role="alert" className="px-5 py-3 text-rose-600 text-sm">
                    {active.error}
                  </p>
                )}
                {active.state === "completed" && (
                  <Results
                    key={active.id}
                    run={active}
                    group={runs.data?.filter((r) => r.group_key === active.group_key) ?? []}
                    cases={cases.data ?? []}
                  />
                )}
              </>
            ) : (
              <div className="flex gap-4 items-center p-6 text-sm text-slate-500">
                <ListChecks className="size-6 text-blue-500" />
                添加用例并运行第一次实验后，即可在这里核对每题的排名、拒答和权限。
              </div>
            )}
          </>
        )}
      </Card>
      {adding && <AddCase dataset={dataset} docs={ready} close={() => setAdding(false)} />}
    </section>
  );
}

export function LiveEvaluation() {
  const datasets = useRows<Dataset>(dsPath);
  const bases = useQuery({
    queryKey: ["live", "/knowledge-bases"],
    queryFn: () => list<Kb>("/knowledge-bases"),
    refetchInterval: (q) =>
      q.state.data?.some((b) => b.evaluation_only && ["queued", "processing"].includes(b.vector_status))
        ? 2000
        : false,
  });
  const options = bases.data?.filter((b) => b.evaluation_only && b.can_manage) ?? [];
  const [selected, setSelected] = useState(0),
    [open, setOpen] = useState(false);
  const [kbId, setKbId] = useState(0),
    [name, setName] = useState("");
  const current = datasets.data?.find((d) => d.id === selected) ?? datasets.data?.[0];
  const create = useExperimentAction(
    () => api<Dataset>(dsPath, "POST", { name, kb_id: kbId }),
    (row) => {
      setSelected(row.id);
      setName("");
      setOpen(false);
    },
  );
  return (
    <Page
      title="检索评测"
      subtitle="在专用库回放同一组问题，检查原文依据、拒答和权限。"
      action={
        <Button
          onClick={() => {
            setKbId(options[0]?.id ?? 0);
            setOpen(true);
          }}
        >
          <Plus className="size-4" />
          新建测试集
        </Button>
      }
    >
      <Notice error={datasets.error || bases.error} />
      {current ? (
        <div className="grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)] items-start">
          <Card className="p-2">
            <p className="px-3 py-2 text-xs text-slate-500">我的测试集 · {datasets.data?.length}</p>
            {datasets.data?.map((d) => (
              <button
                className={
                  "w-full flex gap-2 items-center rounded-lg p-3 text-sm cursor-pointer " +
                  (current.id === d.id
                    ? "bg-blue-50 dark:bg-blue-950 text-blue-600"
                    : "hover:bg-slate-50 dark:hover:bg-slate-800")
                }
                key={d.id}
                onClick={() => setSelected(d.id)}
              >
                <span className="truncate">{d.name}</span>
                <span className="ml-auto text-xs">{d.case_count}</span>
                {d.id === current.id && <Check className="size-3" />}
              </button>
            ))}
          </Card>
          <Experiment key={current.id} dataset={current} base={options.find((b) => b.id === current.kb_id)} />
        </div>
      ) : (
        !datasets.isLoading && (
          <Card className="p-10 text-center space-y-4">
            <FlaskConical className="size-9 text-blue-600 mx-auto" />
            <h2 className="font-semibold text-lg">用同一道题比较检索效果</h2>
            <p className="text-sm leading-6 max-w-lg mx-auto text-slate-500">
              {options.length
                ? "选择一个评测专用库，添加有依据和无依据的问题。先运行关键词基线，再切换到混合检索。"
                : "新建知识库时勾选「评测专用库」，上传虚构资料。每个测试集只关联一个专用库，普通文档不会参加评测。"}
            </p>
            {!options.length && (
              <Link to="/knowledge" className="text-blue-600 text-sm inline-flex items-center gap-2">
                前往知识库 <ArrowRight className="size-4" />
              </Link>
            )}
          </Card>
        )
      )}
      <Drawer
        open={open}
        title="新建测试集"
        onClose={() => setOpen(false)}
        footer={
          <Button disabled={!kbId || !name.trim()} loading={create.isPending} onClick={() => create.mutate()}>
            创建测试集
          </Button>
        }
      >
        <div className="space-y-4 text-sm">
          <Input
            placeholder="测试集名称"
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <select
            aria-label="评测专用库"
            className={selectClass}
            value={kbId}
            onChange={(e) => setKbId(+e.target.value)}
          >
            {options.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          {!options.length && (
            <Link to="/knowledge" className="text-blue-600">
              先创建评测专用库 →
            </Link>
          )}
        </div>
      </Drawer>
    </Page>
  );
}
