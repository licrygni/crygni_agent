import React, { useState } from "react";
import { Copy, Check, Globe, Terminal, MessageCircle, Send, Sparkles } from "lucide-react";
import { Drawer } from "@/components/ui/Drawer";
import { Badge, Button } from "@/components/ui/primitives";
import type { AgentItem } from "@/data/mockSeed";
import { toast } from "@/components/ui/Toast";

export function WidgetPublishDrawer({
  agent,
  open,
  onClose,
}: {
  agent: AgentItem;
  open: boolean;
  onClose: () => void;
}) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [bubbleOpen, setBubbleOpen] = useState(true);
  const [miniInput, setMiniInput] = useState("");
  const [miniMsgs, setMiniMsgs] = useState<Array<{ role: "bot" | "user"; text: string }>>([
    { role: "bot", text: `你好！我是嵌入网页的「${agent.name}」，有什么可以帮你？` },
  ]);

  const embedCode = `<!-- 晨光智能体 · 一键悬浮气泡挂件 -->
<script
  src="https://your-domain.com/widget/crygni-bubble.js"
  data-agent-id="${agent.id}"
  data-theme-color="#2563EB"
  data-title="${agent.name}"
  defer
></script>`;

  const curlCode = `curl -X POST http://localhost:8000/api/v1/chat/completions \\
  -H "Authorization: Bearer cg-live-${agent.id.replace("agent-", "")}-8f92a1" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "${agent.id}",
    "stream": true,
    "messages": [{"role": "user", "content": "你好，请问报销标准是多少？"}]
  }'`;

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast.success("已复制到剪贴板");
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      toast.error("复制失败，请手动选中复制");
    }
  };

  const handleMiniSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!miniInput.trim()) return;
    const text = miniInput.trim();
    setMiniInput("");
    setMiniMsgs((prev) => [
      ...prev,
      { role: "user", text },
      {
        role: "bot",
        text: `已收到「${text}」！（此区域为外部网页气泡挂件的真实交互预览，正式接入后自动走 SSE 流式问答）`,
      },
    ]);
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={`发布与对外嵌入 · ${agent.name}`}
      subtitle="将配置好的私有知识库 Agent 一键挂到公司官网、文档站或通过 OpenAI 兼容协议集成"
      widthClass="max-w-2xl"
    >
      <div className="space-y-6">
        {/* Option 1: Embeddable Web Bubble Widget */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <Globe className="h-4 w-4 text-blue-600" />
              方式一：网页悬浮气泡挂件（复制粘贴即用）
            </div>
            <Badge variant="emerald">零前端改造</Badge>
          </div>
          <div className="relative">
            <pre className="rounded-xl bg-slate-950 text-slate-200 p-4 text-xs font-mono overflow-x-auto leading-relaxed">
              {embedCode}
            </pre>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => copyText("embed", embedCode)}
              className="absolute top-2.5 right-2.5 h-7 text-[11px]"
            >
              {copiedKey === "embed" ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
              {copiedKey === "embed" ? "已复制" : "复制代码"}
            </Button>
          </div>
        </div>

        {/* Live Floating Bubble Preview Box */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              挂件真实效果交互预览（模拟客户网站右下角）
            </span>
            <button
              onClick={() => setBubbleOpen((v) => !v)}
              className="text-blue-600 hover:underline cursor-pointer"
            >
              {bubbleOpen ? "收起弹窗看气泡" : "展开挂件窗口"}
            </button>
          </div>
          <div className="relative h-72 rounded-xl border border-slate-200 dark:border-slate-700 bg-gradient-to-br from-slate-100 to-slate-50 dark:from-slate-800/80 dark:to-slate-900 p-4 overflow-hidden">
            {/* Fake host website wireframe */}
            <div className="space-y-2 opacity-40 max-w-xs pointer-events-none">
              <div className="h-3 w-28 rounded bg-slate-400" />
              <div className="h-2.5 w-48 rounded bg-slate-300" />
              <div className="h-2.5 w-40 rounded bg-slate-300" />
              <div className="mt-4 grid grid-cols-2 gap-2">
                <div className="h-16 rounded-lg bg-slate-300" />
                <div className="h-16 rounded-lg bg-slate-300" />
              </div>
            </div>

            {/* Embedded Bubble Widget */}
            <div className="absolute right-4 bottom-4 flex flex-col items-end gap-2">
              {bubbleOpen && (
                <div className="w-72 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
                  <div className="flex items-center justify-between bg-gradient-to-r from-blue-600 to-indigo-600 px-3.5 py-2.5 text-white">
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      <Sparkles className="h-3.5 w-3.5" />
                      {agent.name}
                    </div>
                    <span className="text-[10px] opacity-80">Powered by Crygni</span>
                  </div>
                  <div className="h-36 overflow-y-auto p-3 space-y-2 text-xs">
                    {miniMsgs.map((m, i) => (
                      <div
                        key={i}
                        className={
                          m.role === "user"
                            ? "ml-auto max-w-[85%] rounded-xl bg-blue-600 text-white px-2.5 py-1.5"
                            : "mr-auto max-w-[90%] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 px-2.5 py-1.5"
                        }
                      >
                        {m.text}
                      </div>
                    ))}
                  </div>
                  <form
                    onSubmit={handleMiniSend}
                    className="flex items-center gap-1.5 border-t border-slate-200 dark:border-slate-800 p-2"
                  >
                    <input
                      value={miniInput}
                      onChange={(e) => setMiniInput(e.target.value)}
                      placeholder="试着发一句话..."
                      className="flex-1 bg-transparent text-xs outline-none px-1.5 text-slate-800 dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      className="rounded-lg bg-blue-600 p-1.5 text-white hover:bg-blue-700 cursor-pointer"
                    >
                      <Send className="h-3 w-3" />
                    </button>
                  </form>
                </div>
              )}
              <button
                onClick={() => setBubbleOpen((v) => !v)}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-lg hover:scale-105 transition-transform cursor-pointer"
              >
                <MessageCircle className="h-5 w-5" />
              </button>
            </div>
          </div>
        </div>

        {/* Option 2: OpenAI-Compatible API */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <Terminal className="h-4 w-4 text-emerald-600" />
              方式二：OpenAI 兼容 API（供内部 ERP / OA 调用）
            </div>
            <Badge variant="blue">SSE 流式兼容</Badge>
          </div>
          <div className="relative">
            <pre className="rounded-xl bg-slate-950 text-slate-200 p-4 text-xs font-mono overflow-x-auto leading-relaxed">
              {curlCode}
            </pre>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => copyText("curl", curlCode)}
              className="absolute top-2.5 right-2.5 h-7 text-[11px]"
            >
              {copiedKey === "curl" ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
              {copiedKey === "curl" ? "已复制" : "复制 cURL"}
            </Button>
          </div>
        </div>
      </div>
    </Drawer>
  );
}
