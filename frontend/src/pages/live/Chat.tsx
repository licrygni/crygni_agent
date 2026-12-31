import { useEffect, useRef, useState } from "react";
import { useSearchParams, Link } from "react-router-dom";
import type { PageResult } from "@/api/client";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, MessageSquare, Plus, Send, Bot, Trash2 } from "lucide-react";
import { Button, Input, Badge } from "@/components/ui/primitives";
import { Drawer } from "@/components/ui/Drawer";
import { toast } from "@/components/ui/Toast";
import {
  api,
  ask,
  useRows,
  downloadDocument,
  type AgentCard,
  type Citation,
  type Conversation,
  type Message,
} from "@/api/live";
import { Notice, selectClass } from "./Common";

export function LiveChat() {
  const [params, setParams] = useSearchParams();
  const client = useQueryClient();
  const agents = useRows<AgentCard>("/marketplace/agents");
  const sessions = useRows<Conversation>("/conversations");
  const explicitSession = params.has("session");
  const explicitAgent = params.has("agent");
  const selected = sessions.data?.find((c) => c.id === Number(params.get("session")));
  const agentId = explicitAgent
    ? Number(params.get("agent"))
    : explicitSession
      ? selected?.agent_id
      : agents.data?.[0]?.id;
  const agent = agents.data?.find((x) => x.id === agentId);
  const session = selected?.agent_id === agentId ? selected : undefined;
  const path = "/conversations/" + session?.id + "/messages";
  const history = useInfiniteQuery({
    queryKey: ["live", path],
    enabled: !!session,
    refetchOnWindowFocus: true,
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      api<PageResult<Message>>(
        path + "?latest=true&page_size=30" + (pageParam ? "&before_id=" + pageParam : ""),
      ),
    getNextPageParam: (page) => (page.total > page.items.length ? page.items[0]?.id : undefined),
  });
  const blocked =
    !agent ||
    !!agents.error ||
    (explicitSession && (!session || !!sessions.error || !!history.error || history.isLoading));
  useEffect(() => {
    if (!explicitSession && !explicitAgent && agentId)
      setParams({ agent: String(agentId) }, { replace: true });
  }, [agentId, explicitAgent, explicitSession, setParams]);
  const [input, setInput] = useState("");
  const [partial, setPartial] = useState("");
  const [busy, setBusy] = useState(false);
  const [question, setQuestion] = useState("");
  const [source, setSource] = useState<Citation | null>(null);
  const request = useRef<AbortController | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [history.data?.pages[0], partial, busy]);
  const select = (id: number, conv?: number) => {
    setParams({ agent: String(id), ...(conv ? { session: String(conv) } : {}) });
    setInput("");
    setSource(null);
  };

  async function send() {
    const content = input.trim();
    if (!agent || blocked || !content || busy) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setInput("");
    setQuestion(content);
    setPartial("");
    setSource(null);
    let id = session?.id;
    try {
      if (!id) {
        const chat = await api<Conversation>("/conversations", "POST", {
          agent_id: agent.id,
          title: content.slice(0, 60),
        });
        id = chat.id;
        if (controller.signal.aborted) return;
        select(agent.id, id);
        await sessions.refetch();
      }
      await ask(id, agent.version, content, controller.signal, (s) => setPartial((prev) => prev + s));
    } catch (e) {
      if (!controller.signal.aborted) {
        void agents.refetch();
        toast.error("未能完成本轮问答", (e as Error).message);
        setInput(content);
      }
    } finally {
      if (!controller.signal.aborted) {
        await Promise.all([
          sessions.refetch(),
          client.invalidateQueries({ queryKey: ["live", "/conversations/" + id + "/messages"] }),
        ]);
        setBusy(false);
        setPartial("");
        setQuestion("");
      }
    }
  }
  async function citation(id: number, index: number) {
    try {
      setSource(await api<Citation>("/messages/" + id + "/citations/" + index));
    } catch (e) {
      toast.error("引用已不可用", (e as Error).message);
      history.refetch();
    }
  }
  async function remove(c: Conversation) {
    if (!window.confirm("确认删除这次会话？")) return;
    try {
      await api("/conversations/" + c.id, "DELETE");
      if (c.id === session?.id) select(c.agent_id);
      await sessions.refetch();
    } catch (e) {
      toast.error("删除失败", (e as Error).message);
    }
  }
  const rows =
    history.data?.pages
      .slice()
      .reverse()
      .flatMap((page) => page.items) ?? [];
  return (
    <div className="flex h-full min-h-0">
      <aside className="w-56 shrink-0 p-3 space-y-3 overflow-auto bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
        <Button className="w-full" disabled={busy || !agent} onClick={() => agent && select(agent.id)}>
          <Plus className="size-4" />
          新建对话
        </Button>
        <select
          aria-label="选择助手"
          className={selectClass}
          disabled={busy}
          value={agent?.id ?? ""}
          onChange={(e) => select(+e.target.value)}
        >
          {!agent && (
            <option value="" disabled>
              请选择可用助手
            </option>
          )}
          {agents.data?.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <p className="text-xs text-slate-400 px-1">最近会话</p>
        <Notice error={sessions.error} />
        {sessions.data?.map((c) => (
          <div
            key={c.id}
            className={
              "flex text-sm rounded-lg items-center pr-2 " +
              (session?.id === c.id
                ? "bg-blue-50 text-blue-700 dark:bg-blue-950"
                : "hover:bg-slate-100 dark:hover:bg-slate-800")
            }
          >
            <button
              disabled={busy}
              className="p-2 cursor-pointer truncate text-left flex-1"
              onClick={() => select(c.agent_id, c.id)}
              title={c.title}
            >
              <MessageSquare className="size-3.5 inline mr-2" />
              {c.title}
            </button>
            <button disabled={busy} title="删除会话" onClick={() => remove(c)}>
              <Trash2 className="size-4 text-slate-400 hover:text-rose-500" />
            </button>
          </div>
        ))}
      </aside>
      <section className="flex-1 flex flex-col min-w-0">
        <div className="px-6 py-4 flex items-center gap-3 border-b border-slate-200 dark:border-slate-800">
          <Bot className="text-blue-600" />
          <strong>{agent?.name ?? session?.title ?? "当前助手不可用"}</strong>
          {agent && (
            <>
              <Badge variant="blue">{agent.model_id === 1 ? "原文检索" : "模型问答"}</Badge>
              {agent.mode !== "keyword" && (
                <Badge variant="emerald">
                  {agent.mode === "hybrid" ? "混合" : agent.mode === "bm25" ? "BM25" : "向量"}
                </Badge>
              )}
              <Badge>v{agent.version}</Badge>
            </>
          )}
        </div>
        <div className="flex-1 overflow-auto">
          <div className="mx-auto max-w-3xl p-6 space-y-6">
            <Notice error={history.error} />
            <Notice error={agents.error} />
            {blocked && !busy && (
              <p className="text-sm p-4 text-slate-500">
                {agents.isLoading || sessions.isLoading || history.isLoading ? (
                  "正在加载…"
                ) : (
                  <>
                    当前助手或会话不可用，已暂停发送。
                    <Link className="text-blue-600" to="/marketplace">
                      返回广场
                    </Link>
                  </>
                )}
              </p>
            )}
            {history.hasNextPage && (
              <Button
                variant="secondary"
                loading={history.isFetchingNextPage}
                onClick={() => history.fetchNextPage()}
              >
                加载更早的消息
              </Button>
            )}
            {agent && !blocked && !busy && !rows.length && (
              <div className="text-center py-20">
                <Bot className="mx-auto mb-4 size-12 rounded-xl p-2 bg-blue-100 text-blue-600" />
                <h2 className="font-semibold text-xl">{agent.name}</h2>
                <p className="text-slate-500 mt-3">{agent.opening_message || "请输入你的问题"}</p>
              </div>
            )}
            {rows.map((msg) => (
              <div key={msg.id} className={msg.role === "user" ? "text-right" : ""}>
                <div
                  className={
                    "text-left inline-block max-w-full rounded-2xl p-4 text-sm leading-7 whitespace-pre-wrap break-words " +
                    (msg.role === "user"
                      ? "bg-blue-600 text-white"
                      : "bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700")
                  }
                >
                  {msg.state === "redacted"
                    ? "资料访问权限已变化，这条回复已隐藏。"
                    : msg.content || (msg.state === "generating" ? "正在生成…" : "本轮未完成，请重新提问。")}
                </div>
                {!!msg.citations.length && (
                  <div className="flex gap-2 flex-wrap mt-2">
                    {msg.citations.map((c) => (
                      <Button
                        key={c.index}
                        size="sm"
                        variant="secondary"
                        onClick={() => citation(msg.id, c.index)}
                      >
                        <BookOpen className="size-3.5" />[{c.index}] {c.title}
                      </Button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {busy && (
              <>
                <div className="text-right text-sm text-blue-600 break-words">{question}</div>
                <p className="text-sm whitespace-pre-wrap break-words leading-7">
                  {partial || "正在查找可用的原文…"}
                </p>
              </>
            )}
            <div ref={bottom} />
          </div>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
          className="max-w-3xl w-full p-5 mx-auto"
        >
          <div className="flex gap-2">
            <Input
              disabled={busy || blocked}
              value={input}
              maxLength={4000}
              onChange={(e) => setInput(e.target.value)}
              placeholder="输入问题，回车发送"
            />
            <Button disabled={!input.trim() || busy || blocked} loading={busy}>
              <Send className="size-4" />
              发送
            </Button>
          </div>
          <p className="text-xs text-slate-400 mt-2">
            {(agent?.mode === "vector" || agent?.mode === "hybrid") && "问题将发送至向量模型。"}
            {!!agent?.rerank_model_id && "问题和授权片段将发送至重排模型。"}
            {!agent
              ? "请选择可用的助手。"
              : agent.model_id === 1
                ? "仅摘录当前账号有权访问的资料。"
                : "提问会把问题、获准引用的原文和同版本的可用历史发给外部模型。"}
          </p>
        </form>
      </section>
      <Drawer
        open={!!source}
        onClose={() => setSource(null)}
        title={source?.title || "引用原文"}
        subtitle="来源片段"
      >
        <p className="whitespace-pre-wrap break-words text-sm leading-7 mb-6">{source?.excerpt}</p>
        {source && (
          <Button
            onClick={() =>
              downloadDocument(
                source.document_id,
                source.title.match(/\.(txt|md)$/i) ? source.title : source.title + ".txt",
              ).catch((e) => toast.error("下载失败", e.message))
            }
          >
            下载原文
          </Button>
        )}
      </Drawer>
    </div>
  );
}
