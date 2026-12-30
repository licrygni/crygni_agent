import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Search,
  Users,
  Code2,
  Scale,
  Wallet,
  MessageSquare,
  Sliders,
  Lock,
  Sparkles,
  Clock,
} from "lucide-react";
import { INITIAL_AGENTS, ROLE_LABELS, type AgentItem } from "@/data/mockSeed";
import { Badge, Button, Card, Input } from "@/components/ui/primitives";
import { useAuthStore } from "@/store/authStore";

const CATEGORIES = ["全部", "人事行政", "研发提效", "法务财务", "客户服务"] as const;

const ICON_MAP = {
  users: Users,
  code: Code2,
  scale: Scale,
  wallet: Wallet,
};

export function MarketplacePage() {
  const navigate = useNavigate();
  const { user, mode } = useAuthStore();
  const [category, setCategory] = useState<string>("全部");
  const [keyword, setKeyword] = useState("");

  const userRoles = user?.roles ?? [];
  const isAdmin = mode === "real" || userRoles.includes("super_admin");
  const canStudio =
    isAdmin || userRoles.includes("hr_admin") || userRoles.includes("rd_lead");

  const hasAgentAccess = (agent: AgentItem) => {
    if (isAdmin) return true;
    if (agent.allowedRoles.includes("*")) return true;
    return agent.allowedRoles.some((r) => userRoles.includes(r));
  };

  const filteredAgents = useMemo(() => {
    return INITIAL_AGENTS.filter((agent) => {
      if (category !== "全部" && agent.category !== category) return false;
      if (keyword.trim()) {
        const kw = keyword.toLowerCase();
        return (
          agent.name.toLowerCase().includes(kw) ||
          agent.description.toLowerCase().includes(kw) ||
          agent.subtitle.toLowerCase().includes(kw)
        );
      }
      return true;
    });
  }, [category, keyword]);

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Banner */}
      <div className="rounded-2xl border border-blue-200/70 dark:border-blue-900/60 bg-gradient-to-r from-blue-600 to-indigo-600 p-6 text-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-medium">
              <Sparkles className="h-3.5 w-3.5" />
              晨光科技企业智能体广场
            </div>
            <h1 className="text-2xl font-bold tracking-tight">开箱即用的部门专属 AI 助手</h1>
            <p className="text-xs sm:text-sm text-blue-100">
              普通员工无需懂提示词与向量检索，点开即对话；系统自动按你的企业角色校验智能体与机密文档可见性。
            </p>
          </div>
          {canStudio && (
            <Button
              variant="secondary"
              onClick={() => navigate("/studio")}
              className="bg-white text-blue-700 hover:bg-blue-50 border-0"
            >
              <Sliders className="h-4 w-4" />
              创建 / 编排智能体
            </Button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={() => setCategory(cat)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                category === cat
                  ? "bg-blue-600 text-white shadow-xs"
                  : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          <Input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜索智能体名称或场景..."
            className="pl-9"
          />
        </div>
      </div>

      {/* Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredAgents.map((agent) => {
          const Icon = ICON_MAP[agent.iconKey];
          const accessible = hasAgentAccess(agent);

          return (
            <Card
              key={agent.id}
              className={`p-5 flex flex-col justify-between transition-all ${
                accessible
                  ? "hover:border-blue-400/80 hover:shadow-md"
                  : "opacity-75 bg-slate-50/70 dark:bg-slate-900/60"
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${agent.avatarBg} text-white shadow-xs`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                          {agent.name}
                        </h3>
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {agent.version}
                        </Badge>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">{agent.category}</div>
                    </div>
                  </div>
                  <Badge variant={agent.status === "published" ? "emerald" : "amber"}>
                    {agent.status === "published" ? "已发布" : "灰度草稿"}
                  </Badge>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mt-3.5">
                  {agent.description}
                </p>

                <div className="flex flex-wrap items-center gap-1.5 mt-3.5">
                  <Badge variant="outline" className="font-mono text-[10px]">
                    {agent.modelId}
                  </Badge>
                  <Badge variant="default" className="text-[10px]">
                    挂载 {agent.kbIds.length} 个知识库
                  </Badge>
                  {agent.allowedRoles.map((r) => (
                    <Badge
                      key={r}
                      variant={r === "*" ? "blue" : "amber"}
                      className="text-[10px]"
                    >
                      {ROLE_LABELS[r] || r}
                    </Badge>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 mt-5 pt-3.5 border-t border-slate-200/70 dark:border-slate-800">
                <div className="flex items-center gap-3 text-[11px] text-slate-400 tabular-nums">
                  <span>今日 {agent.callsToday} 次对话</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" /> {agent.avgLatencyMs}ms
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {canStudio && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => navigate(`/studio?agent=${agent.id}`)}
                    >
                      <Sliders className="h-3.5 w-3.5" />
                      编排
                    </Button>
                  )}
                  {accessible ? (
                    <Button size="sm" onClick={() => navigate(`/chat?agent=${agent.id}`)}>
                      <MessageSquare className="h-3.5 w-3.5" />
                      开始对话
                    </Button>
                  ) : (
                    <Button size="sm" variant="secondary" disabled>
                      <Lock className="h-3.5 w-3.5" />
                      当前角色无权访问
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
