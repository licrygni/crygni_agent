import React from "react";
import { useNavigate } from "react-router-dom";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import {
  Bot,
  MessageSquare,
  Coins,
  Database,
  ArrowUpRight,
  ShieldAlert,
  Sparkles,
  Upload,
  Sliders,
  CheckCircle2,
  Activity,
} from "lucide-react";
import { Card, Badge, Button } from "@/components/ui/primitives";
import { DASHBOARD_TREND_DATA, INITIAL_AGENTS } from "@/data/mockSeed";
import { useAuthStore } from "@/store/authStore";

export function DashboardPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);

  const kpis = [
    {
      label: "已发布智能体",
      value: "4",
      sub: "3 个在线 · 1 个灰度",
      delta: "+1 本周",
      icon: Bot,
      color: "text-blue-600 bg-blue-50 dark:bg-blue-950/50 dark:text-blue-400",
    },
    {
      label: "今日对话调用量",
      value: "1,246",
      sub: "平均首字延迟 412ms",
      delta: "↑ 14.2%",
      icon: MessageSquare,
      color: "text-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 dark:text-emerald-400",
    },
    {
      label: "今日 Token 消耗",
      value: "2.54M",
      sub: "估算成本约 ¥19.60",
      delta: "可控范围内",
      icon: Coins,
      color: "text-violet-600 bg-violet-50 dark:bg-violet-950/50 dark:text-violet-400",
    },
    {
      label: "知识库切片资产",
      value: "192 段",
      sub: "7 份文档 (MinIO 存储)",
      delta: "RBAC 拦截 23 次",
      icon: Database,
      color: "text-amber-600 bg-amber-50 dark:bg-amber-950/50 dark:text-amber-400",
    },
  ];

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Greeting Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            欢迎回来，{user?.displayName || user?.username}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            晨光智能体平台运行健康 · 权限隔离引擎与多模型降级网关已就绪
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => navigate("/knowledge")}>
            <Upload className="h-3.5 w-3.5" />
            上传知识库文档
          </Button>
          <Button variant="ai" onClick={() => navigate("/studio")}>
            <Sliders className="h-3.5 w-3.5" />
            进入 Agent 编排调试台
          </Button>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label} className="p-4.5 hover:border-blue-300/80 dark:hover:border-blue-800 transition-colors">
              <div className="flex items-start justify-between">
                <div className={`flex h-9 w-9 items-center justify-center rounded-lg ${item.color}`}>
                  <Icon className="h-4.5 w-4.5" />
                </div>
                <Badge variant="outline" className="text-[11px]">
                  {item.delta}
                </Badge>
              </div>
              <div className="mt-3.5">
                <div className="text-xs text-slate-500 dark:text-slate-400">{item.label}</div>
                <div className="text-2xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white mt-0.5">
                  {item.value}
                </div>
                <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                  {item.sub}
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Charts + Leaderboard */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-8 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                近 7 天对话调用量与 Token 消耗趋势
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                蓝色曲线代表日问答请求量，浅靛蓝代表千级 Token 消耗（K）
              </p>
            </div>
            <Badge variant="blue">实时聚合视角</Badge>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={DASHBOARD_TREND_DATA} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="callsGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563EB" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#2563EB" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="tokensGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366F1" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#6366F1" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    borderRadius: "10px",
                    border: "1px solid #e2e8f0",
                    fontSize: "12px",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="tokensK"
                  name="Token (K)"
                  stroke="#6366F1"
                  strokeWidth={2}
                  fill="url(#tokensGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="calls"
                  name="对话次数"
                  stroke="#2563EB"
                  strokeWidth={2.2}
                  fill="url(#callsGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Popular Agents */}
        <Card className="lg:col-span-4 p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              热门智能体调用排行
            </h2>
            <button
              onClick={() => navigate("/marketplace")}
              className="text-xs text-blue-600 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
            >
              全部 <ArrowUpRight className="h-3 w-3" />
            </button>
          </div>
          <div className="space-y-3 flex-1">
            {INITIAL_AGENTS.map((agent, idx) => (
              <div
                key={agent.id}
                onClick={() => navigate(`/chat?agent=${agent.id}`)}
                className="flex items-center gap-3 rounded-xl border border-slate-200/70 dark:border-slate-800 p-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
              >
                <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-100 dark:bg-slate-800 text-xs font-bold font-mono text-slate-600 dark:text-slate-300">
                  {idx + 1}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {agent.name}
                  </div>
                  <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                    <span>满意度 {agent.satisfactionRate}%</span>
                    <span>·</span>
                    <span className="tabular-nums">{agent.avgLatencyMs}ms</span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-bold tabular-nums text-slate-900 dark:text-white">
                    {agent.callsToday}
                  </div>
                  <div className="text-[10px] text-slate-400">次/日</div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Enterprise Security & Ops Events */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <ShieldAlert className="h-4 w-4 text-amber-500" />
              RBAC 安全拦截与系统动态
            </div>
            <Badge variant="amber">安全审计已开启</Badge>
          </div>
          <div className="space-y-2.5 text-xs">
            {[
              {
                tag: "权限拦截",
                variant: "amber" as const,
                text: "员工 staff_zhang 询问「P7 薪酬带宽」，RBAC 检索过滤器成功屏蔽《机密薪酬表.xlsx》",
                time: "12 分钟前",
              },
              {
                tag: "文档入库",
                variant: "blue" as const,
                text: "hr_chen 上传《差旅报销标准（2026修订）.docx》至 MinIO，正在向量化切片（34 段）",
                time: "28 分钟前",
              },
              {
                tag: "网关健康",
                variant: "emerald" as const,
                text: "DeepSeek-V3 主链路延迟 318ms，备选降级链路 Qwen-Plus 与内网 Ollama 均在线",
                time: "1 小时前",
              },
            ].map((ev, idx) => (
              <div
                key={idx}
                className="flex items-start justify-between gap-3 rounded-lg bg-slate-50/80 dark:bg-slate-800/50 p-3 border border-slate-200/60 dark:border-slate-800"
              >
                <div className="flex items-start gap-2 min-w-0">
                  <Badge variant={ev.variant} className="shrink-0 mt-0.5">
                    {ev.tag}
                  </Badge>
                  <span className="text-slate-700 dark:text-slate-300 leading-relaxed">
                    {ev.text}
                  </span>
                </div>
                <span className="text-[11px] text-slate-400 shrink-0">{ev.time}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5 flex flex-col justify-between bg-gradient-to-br from-blue-50/70 via-white to-indigo-50/50 dark:from-blue-950/30 dark:via-slate-900 dark:to-indigo-950/20">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 dark:bg-blue-900/60 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
              <Sparkles className="h-3 w-3" />
              30 秒体验本项目三大差异化杀手锏
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              面试展示 / 开源 Demo 推荐演练路线
            </h3>
            <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 pt-1">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                <span>
                  <strong>第 1 步（权限隔离 RAG）</strong>：进入「编排调试台」切换「普通员工」vs「HR 管理员」，问同一句薪酬问题。
                </span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                <span>
                  <strong>第 2 步（X-Ray 链路透视）</strong>：点击任意回复下方的「🔍 链路透视」，查看 Waterfall 耗时与被拦截切片。
                </span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                <span>
                  <strong>第 3 步（对外挂件 & 真实 RBAC）</strong>：点右上角「发布与嵌入」体验气泡挂件，或去「角色管理」体验分组权限树。
                </span>
              </li>
            </ul>
          </div>
          <div className="flex flex-wrap gap-2 mt-4 pt-3 border-t border-blue-200/50 dark:border-slate-800">
            <Button size="sm" onClick={() => navigate("/studio")}>
              <Activity className="h-3.5 w-3.5" />
              立即演示编排台
            </Button>
            <Button size="sm" variant="secondary" onClick={() => navigate("/knowledge")}>
              体验知识库召回测试
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
