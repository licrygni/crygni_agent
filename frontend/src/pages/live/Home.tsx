import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, MessageSquareText, Sliders, Users } from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import { canView } from "@/lib/access";
import { Card } from "@/components/ui/primitives";
import { Page } from "./Common";

export function LiveHome() {
  const user = useAuthStore((s) => s.user);
  const steps = [
    { path: "/knowledge", label: "整理知识库", text: "上传文本，检查分块和检索结果", icon: BookOpen },
    { path: "/studio", label: "编排助手", text: "关联知识库，设置检索条件并发布", icon: Sliders },
    {
      path: "/marketplace",
      label: "开始问答",
      text: "向已发布的助手提问，核对原文",
      icon: MessageSquareText,
    },
    {
      path: "/system/users",
      label: "分配访问权限",
      text: "创建账号、分配角色，验证不同身份的可见范围",
      icon: Users,
    },
  ].filter((s) => canView(s.path, user));
  return (
    <Page
      title={"你好，" + user?.username}
      subtitle="默认用关键词检索。启用向量检索后，问题会发送至知识库绑定的向量模型。"
    >
      <div className="grid sm:grid-cols-2 gap-4">
        {steps.map(({ path, label, text, icon: Icon }) => (
          <Link key={path} to={path}>
            <Card className="h-full p-5 transition hover:border-blue-400">
              <div className="flex items-center justify-between mb-5">
                <Icon className="text-blue-600" />
                <ArrowRight className="size-4 text-slate-400" />
              </div>
              <h2 className="font-semibold mb-1">{label}</h2>
              <p className="text-sm text-slate-500">{text}</p>
            </Card>
          </Link>
        ))}
      </div>
      {!steps.length && <Card className="p-6 text-sm">此账号尚未分配业务权限，请联系本机管理员。</Card>}
    </Page>
  );
}
