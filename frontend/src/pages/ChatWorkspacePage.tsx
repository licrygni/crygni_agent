import React, { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Send,
  Square,
  Plus,
  Bot,
  User,
  Sparkles,
  ChevronDown,
  ChevronRight,
  ThumbsUp,
  ThumbsDown,
  Copy,
  Activity,
  FileText,
  ShieldCheck,
  MessageSquare,
} from "lucide-react";
import {
  INITIAL_AGENTS,
  simulatePermissionAwareRAG,
  type ChatMessage,
  type MessageTrace,
} from "@/data/mockSeed";
import { useAuthStore } from "@/store/authStore";
import { Badge, Button } from "@/components/ui/primitives";
import { TraceXRayDrawer } from "@/components/ai/TraceXRayDrawer";
import { CitationDrawer } from "@/components/ai/CitationDrawer";
import { toast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";

interface SessionItem {
  id: string;
  agentId: string;
  title: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export function ChatWorkspacePage() {
  const [searchParams] = useSearchParams();
  const initialAgentId = searchParams.get("agent") || INITIAL_AGENTS[0].id;
  const user = useAuthStore((s) => s.user);

  const [selectedAgentId, setSelectedAgentId] = useState(initialAgentId);
  const currentAgent =
    INITIAL_AGENTS.find((a) => a.id === selectedAgentId) ?? INITIAL_AGENTS[0];

  const [sessions, setSessions] = useState<SessionItem[]>([
    {
      id: "sess-1",
      agentId: initialAgentId,
      title: "年假与权限隔离体验会话",
      updatedAt: "刚刚",
      messages: [],
    },
  ]);
  const [activeSessionId, setActiveSessionId] = useState("sess-1");
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [expandedThinking, setExpandedThinking] = useState<Record<string, boolean>>({});

  // Drawers
  const [activeTrace, setActiveTrace] = useState<MessageTrace | null>(null);
  const [activeCitation, setActiveCitation] = useState<
    NonNullable<ChatMessage["citations"]>[number] | null
  >(null);

  const stopRef = useRef(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const activeSession =
    sessions.find((s) => s.id === activeSessionId) ?? sessions[0];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeSession?.messages.length, streaming]);

  const activeRoles = user?.roles?.length ? user.roles : ["super_admin"];
  const roleLabel = user?.roleNames?.[0] || "超级管理员";

  const createNewSession = (agentId = selectedAgentId) => {
    const id = `sess-${Date.now()}`;
    const newSess: SessionItem = {
      id,
      agentId,
      title: "新对话",
      updatedAt: "刚刚",
      messages: [],
    };
    setSessions((prev) => [newSess, ...prev]);
    setActiveSessionId(id);
  };

  const sendMessage = async (textInput?: string) => {
    const query = (textInput ?? input).trim();
    if (!query || streaming) return;

    setInput("");
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: query,
      timestamp: new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" }),
    };

    const assistantId = `a-${Date.now() + 1}`;
    const sim = simulatePermissionAwareRAG({
      query,
      agent: currentAgent,
      activeRoles,
      roleLabel,
    });

    const placeholderAssistant: ChatMessage = {
      id: assistantId,
      role: "assistant",
      content: "",
      thinking: sim.thinking,
      citations: sim.citations,
      trace: sim.trace,
      feedback: null,
      timestamp: new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" }),
    };

    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id
          ? {
              ...s,
              title: s.messages.length === 0 ? query.slice(0, 18) : s.title,
              messages: [...s.messages, userMsg, placeholderAssistant],
            }
          : s
      )
    );

    // Simulate smooth SSE streaming token-by-token
    setStreaming(true);
    stopRef.current = false;
    let cursor = 0;
    const fullText = sim.answer;

    const timer = window.setInterval(() => {
      if (stopRef.current || cursor >= fullText.length) {
        window.clearInterval(timer);
        setStreaming(false);
        return;
      }
      cursor = Math.min(fullText.length, cursor + 9);
      const slice = fullText.slice(0, cursor);
      setSessions((prev) =>
        prev.map((s) =>
          s.id === activeSession.id
            ? {
                ...s,
                messages: s.messages.map((m) =>
                  m.id === assistantId ? { ...m, content: slice } : m
                ),
              }
            : s
        )
      );
    }, 24);
  };

  const setFeedback = (msgId: string, val: "up" | "down") => {
    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id
          ? {
              ...s,
              messages: s.messages.map((m) =>
                m.id === msgId ? { ...m, feedback: val } : m
              ),
            }
          : s
      )
    );
    if (val === "up") {
      toast.success("已记录点赞反馈", "该条问答将纳入正向知识评价");
    } else {
      toast.info("已收集 Badcase 反馈", "管理员可在后台一键修正并补充至高优先级 FAQ 知识库");
    }
  };

  return (
    <div className="flex h-[calc(100vh-3.5rem)] w-full overflow-hidden">
      {/* Left Conversation History */}
      <aside className="hidden md:flex w-64 shrink-0 flex-col border-r border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="p-3 border-b border-slate-200/80 dark:border-slate-800 space-y-2.5">
          <Button className="w-full" onClick={() => createNewSession()}>
            <Plus className="h-4 w-4" />
            新建对话
          </Button>
          <select
            value={selectedAgentId}
            onChange={(e) => {
              setSelectedAgentId(e.target.value);
              createNewSession(e.target.value);
            }}
            className="h-8 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 outline-none"
          >
            {INITIAL_AGENTS.map((a) => (
              <option key={a.id} value={a.id}>
                🤖 {a.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          <div className="px-2 py-1 text-[11px] font-medium text-slate-400">最近会话</div>
          {sessions.map((s) => (
            <button
              key={s.id}
              onClick={() => {
                setActiveSessionId(s.id);
                setSelectedAgentId(s.agentId);
              }}
              className={cn(
                "w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer",
                s.id === activeSession.id
                  ? "bg-blue-50 text-blue-700 font-medium dark:bg-blue-950/60 dark:text-blue-300"
                  : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              )}
            >
              <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-70" />
              <span className="truncate flex-1">{s.title}</span>
            </button>
          ))}
        </div>

        <div className="p-3 border-t border-slate-200/80 dark:border-slate-800 text-[11px] text-slate-500 space-y-1">
          <div className="flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            当前检索权限：{roleLabel}
          </div>
          <div className="text-[10px] text-slate-400">
            顶部可随时切换样板间角色，实时体验文档隔离效果
          </div>
        </div>
      </aside>

      {/* Main Chat Pane */}
      <div className="flex flex-1 flex-col min-w-0 bg-slate-50/70 dark:bg-slate-950">
        {/* Top Agent Bar */}
        <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br ${currentAgent.avatarBg} text-white`}
            >
              <Bot className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {currentAgent.name}
                </span>
                <Badge variant="outline" className="font-mono text-[10px]">
                  {currentAgent.modelId}
                </Badge>
              </div>
              <div className="text-[11px] text-slate-500 truncate">{currentAgent.subtitle}</div>
            </div>
          </div>
          <Badge variant="blue" className="hidden sm:inline-flex">
            SSE 流式输出 · 原文溯源已启用
          </Badge>
        </div>

        {/* Messages Scroll Area */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
          <div className="max-w-3xl mx-auto space-y-5">
            {activeSession.messages.length === 0 ? (
              <div className="py-10 text-center space-y-6">
                <div
                  className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br ${currentAgent.avatarBg} text-white shadow-md`}
                >
                  <Sparkles className="h-7 w-7" />
                </div>
                <div className="space-y-2 max-w-lg mx-auto">
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    {currentAgent.name}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                    {currentAgent.openingMessage}
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-w-2xl mx-auto text-left">
                  {currentAgent.suggestedQuestions.map((q) => (
                    <button
                      key={q}
                      onClick={() => sendMessage(q)}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 text-xs text-slate-700 dark:text-slate-200 hover:border-blue-400 hover:shadow-xs transition-all cursor-pointer"
                    >
                      <span className="text-blue-600 mr-1.5">✦</span>
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              activeSession.messages.map((msg) => (
                <div
                  key={msg.id}
                  className={cn(
                    "flex gap-3",
                    msg.role === "user" ? "justify-end" : "justify-start"
                  )}
                >
                  {msg.role === "assistant" && (
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br ${currentAgent.avatarBg} text-white mt-0.5`}
                    >
                      <Bot className="h-4 w-4" />
                    </div>
                  )}

                  <div
                    className={cn(
                      "max-w-[85%] space-y-2",
                      msg.role === "user" && "flex flex-col items-end"
                    )}
                  >
                    {msg.role === "user" ? (
                      <div className="rounded-2xl rounded-tr-sm bg-blue-600 px-4 py-2.5 text-sm text-white shadow-xs">
                        {msg.content}
                      </div>
                    ) : (
                      <div className="rounded-2xl rounded-tl-sm border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3.5 shadow-2xs space-y-3">
                        {/* Collapsible Reasoning / Thinking */}
                        {msg.thinking && (
                          <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 text-xs">
                            <button
                              onClick={() =>
                                setExpandedThinking((prev) => ({
                                  ...prev,
                                  [msg.id]: !prev[msg.id],
                                }))
                              }
                              className="flex w-full items-center gap-1.5 px-3 py-2 font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 cursor-pointer"
                            >
                              {expandedThinking[msg.id] ? (
                                <ChevronDown className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5" />
                              )}
                              <span>深度思考与权限检索过程</span>
                            </button>
                            {expandedThinking[msg.id] && (
                              <div className="px-3 pb-2.5 text-slate-500 dark:text-slate-400 leading-relaxed border-t border-slate-200/60 dark:border-slate-700/60 pt-2">
                                {msg.thinking}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Markdown Content */}
                        <div className="ai-markdown text-slate-800 dark:text-slate-100">
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>
                            {msg.content || "正在思考并检索知识库..."}
                          </ReactMarkdown>
                        </div>

                        {/* Citations Pills */}
                        {msg.citations && msg.citations.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                            <span className="text-[11px] text-slate-400 mr-1">引用来源：</span>
                            {msg.citations.map((c) => (
                              <button
                                key={c.chunkId}
                                onClick={() => setActiveCitation(c)}
                                className="inline-flex items-center gap-1 rounded-md border border-blue-200/80 dark:border-blue-800/70 bg-blue-50/60 dark:bg-blue-950/40 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-100 transition-colors cursor-pointer"
                              >
                                <FileText className="h-3 w-3" />
                                <span>
                                  [{c.index}] {c.docTitle.slice(0, 16)}...
                                </span>
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Footer Toolbar + X-Ray Trigger */}
                        {msg.trace && (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-400">
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => setActiveTrace(msg.trace!)}
                                className="inline-flex items-center gap-1 rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-1 font-medium text-slate-700 dark:text-slate-200 hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 transition-colors cursor-pointer"
                              >
                                <Activity className="h-3 w-3 text-blue-600" />
                                🔍 链路透视 X-Ray
                              </button>
                              <span className="tabular-nums hidden sm:inline">
                                TTFT {msg.trace.ttftMs}ms · {msg.trace.promptTokens + msg.trace.completionTokens} tk · ¥{msg.trace.estimatedCostYuan.toFixed(4)}
                              </span>
                            </div>

                            <div className="flex items-center gap-1">
                              <button
                                title="复制内容"
                                onClick={() => {
                                  navigator.clipboard.writeText(msg.content);
                                  toast.success("已复制回答");
                                }}
                                className="rounded p-1 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </button>
                              <button
                                title="回答有帮助"
                                onClick={() => setFeedback(msg.id, "up")}
                                className={cn(
                                  "rounded p-1 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer",
                                  msg.feedback === "up" && "text-emerald-600"
                                )}
                              >
                                <ThumbsUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                title="纠偏反馈"
                                onClick={() => setFeedback(msg.id, "down")}
                                className={cn(
                                  "rounded p-1 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer",
                                  msg.feedback === "down" && "text-rose-600"
                                )}
                              >
                                <ThumbsDown className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {msg.role === "user" && (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 mt-0.5">
                      <User className="h-4 w-4" />
                    </div>
                  )}
                </div>
              ))
            )}
            <div ref={bottomRef} />
          </div>
        </div>

        {/* Input Composer */}
        <div className="border-t border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 sm:px-8 py-3.5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="max-w-3xl mx-auto flex items-end gap-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 p-2 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/15 transition-all"
          >
            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
              placeholder={`向「${currentAgent.name}」提问...（Enter 发送，Shift+Enter 换行）`}
              className="flex-1 resize-none bg-transparent px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none max-h-32"
            />
            {streaming ? (
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={() => {
                  stopRef.current = true;
                  setStreaming(false);
                }}
              >
                <Square className="h-3 w-3 fill-current" />
                停止生成
              </Button>
            ) : (
              <Button type="submit" size="sm" disabled={!input.trim()}>
                <Send className="h-3.5 w-3.5" />
                发送
              </Button>
            )}
          </form>
        </div>
      </div>

      {/* Signature Drawers */}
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
