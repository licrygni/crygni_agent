import { Link } from "react-router-dom";
import { Bot, ArrowUpRight } from "lucide-react";
import { Badge, Card } from "@/components/ui/primitives";
import { useRows, type AgentCard } from "@/api/live";
import { useAuthStore } from "@/store/authStore";
import { Page, Notice } from "./Common";

export function LiveMarket() {
  const cards = useRows<AgentCard>("/marketplace/agents");
  const studio = useAuthStore((s) => s.user?.permissions?.includes("agent:studio"));
  return (
    <Page title="智能体广场" subtitle="这里展示当前账号可用的已发布助手。">
      <Notice error={cards.error} />
      {cards.data?.length === 0 && (
        <Card className="p-8 text-center text-sm">
          还没有可用的助手。
          {studio && (
            <Link to="/studio" className="text-blue-600">
              前往编排台发布 →
            </Link>
          )}
        </Card>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {cards.data?.map((c) => (
          <Link to={"/chat?agent=" + c.id} key={c.id}>
            <Card className="p-5 h-full space-y-4 hover:border-blue-400 transition">
              <div className="flex items-center gap-2">
                <Bot className="size-10 bg-blue-50 rounded-xl text-blue-600 p-2" />
                <div className="flex-1 truncate font-semibold">{c.name}</div>
                <Badge>v{c.version}</Badge>
              </div>
              <p className="text-sm text-slate-500 min-h-10 break-words">
                {c.description || c.opening_message || "向知识库提问"}
              </p>
              <div className="flex items-center gap-2 text-blue-600 text-sm">
                <Badge variant="blue">{c.model_id === 1 ? "原文检索" : "模型问答"}</Badge>
                {c.mode !== "keyword" && (
                  <Badge variant="emerald">
                    {c.mode === "hybrid" ? "混合" : c.mode === "bm25" ? "BM25" : "向量"}
                  </Badge>
                )}
                <span className="flex-1" />
                开始对话
                <ArrowUpRight className="size-4" />
              </div>
            </Card>
          </Link>
        ))}
      </div>
    </Page>
  );
}
