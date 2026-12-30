import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Layers,
  RefreshCw,
  ShieldCheck,
  Activity,
  Code2,
  ArrowRight,
  AlertTriangle,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { fetchCaptcha, fetchCurrentUser, loginWithPassword } from "@/api/auth";
import { useAuthStore, type DemoPersona } from "@/store/authStore";
import { Button, Input } from "@/components/ui/primitives";
import { toast } from "@/components/ui/Toast";

export function LoginPage() {
  const navigate = useNavigate();
  const { loginReal, loginDemo } = useAuthStore();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [captchaCode, setCaptchaCode] = useState("");
  const [captchaKey, setCaptchaKey] = useState("");
  const [captchaImage, setCaptchaImage] = useState<string | null>(null);
  const [captchaLoading, setCaptchaLoading] = useState(false);
  const [backendOffline, setBackendOffline] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadCaptcha = useCallback(async () => {
    setCaptchaLoading(true);
    setBackendOffline(false);
    try {
      const data = await fetchCaptcha();
      setCaptchaKey(data.key);
      setCaptchaImage(data.image);
      setCaptchaCode("");
    } catch {
      setBackendOffline(true);
      setCaptchaImage(null);
    } finally {
      setCaptchaLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCaptcha();
  }, [loadCaptcha]);

  const handleRealLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!username.trim() || !password.trim() || !captchaCode.trim()) {
      setErrorMsg("请完整填写用户名、密码和图形验证码");
      return;
    }

    setSubmitting(true);
    try {
      const tokenResp = await loginWithPassword({
        username: username.trim(),
        password,
        captcha_key: captchaKey,
        captcha_code: captchaCode.trim(),
      });

      const me = await fetchCurrentUser(tokenResp.access_token);
      loginReal(tokenResp.access_token, {
        ...me,
        displayName: me.username,
        roles: me.role_codes,
        roleNames: me.role_codes.length ? me.role_codes : ["已登录成员"],
        permissions: me.permission_codes,
      });

      toast.success("登录成功", `欢迎回来，${me.username}（已直连 FastAPI 后端）`);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : "登录失败，请检查账号或验证码";
      setErrorMsg(message);
      await loadCaptcha();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoEnter = (persona: DemoPersona) => {
    loginDemo(persona);
    toast.success("已进入晨光科技样板间", "所有核心 AI 界面与 RBAC 交互均可完整体验");
    navigate(persona === "employee" ? "/marketplace" : "/dashboard", { replace: true });
  };

  return (
    <div className="min-h-screen w-full grid lg:grid-cols-12 bg-slate-50 dark:bg-slate-950">
      {/* Left Hero Panel */}
      <div className="hidden lg:flex lg:col-span-5 xl:col-span-5 relative flex-col justify-between overflow-hidden bg-slate-900 p-10 text-white">
        {/* Subtle grid + soft glow */}
        <div
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              "radial-gradient(circle at 1px 1px, rgba(148,163,184,0.45) 1px, transparent 0)",
            backgroundSize: "24px 24px",
          }}
        />
        <div className="pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full bg-blue-600/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -right-20 h-80 w-80 rounded-full bg-indigo-600/25 blur-3xl" />

        {/* Brand */}
        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 shadow-lg">
            <Layers className="h-5 w-5 text-white" />
          </div>
          <div>
            <div className="text-base font-semibold tracking-tight">晨光智能体平台</div>
            <div className="text-xs font-mono text-slate-400">Crygni Enterprise Agent Hub</div>
          </div>
        </div>

        {/* Value Props */}
        <div className="relative z-10 space-y-8 my-auto">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-blue-400/30 bg-blue-500/10 px-3 py-1 text-xs font-medium text-blue-300">
              <Sparkles className="h-3.5 w-3.5" />
              私有化企业级 AI 资产管理中枢
            </div>
            <h1 className="text-3xl font-bold leading-tight tracking-tight">
              一站式纳管大模型、提示词、
              <br />
              知识库与安全智能体
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed max-w-md">
              专为数据合规与工程可观测打造：将 RBAC 权限体系深入向量检索层，让每一条 AI 回答都可溯源、可审计、可嵌入业务。
            </p>
          </div>

          <div className="space-y-3.5">
            {[
              {
                icon: ShieldCheck,
                title: "权限感知 RAG（文档级安全隔离）",
                desc: "按企业角色自动过滤高密级知识片段，彻底杜绝薪酬/合同越权泄露",
              },
              {
                icon: Activity,
                title: "全链路白盒透视（Trace X-Ray）",
                desc: "可视化拆解检索得分、重排过滤、TTFT 首字延迟与精确 Token 成本",
              },
              {
                icon: Code2,
                title: "一键对外嵌入与私有化部署",
                desc: "支持生成网页悬浮气泡挂件与 OpenAI 兼容 API，Docker 一键启停",
              },
            ].map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-3.5 backdrop-blur-xs"
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-500/15 text-blue-300">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-sm font-medium text-white">{feat.title}</div>
                    <div className="text-xs text-slate-400 mt-0.5">{feat.desc}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="relative z-10 text-xs text-slate-500 font-mono">
          FastAPI · SQLAlchemy Async · Redis · MinIO · React 19
        </div>
      </div>

      {/* Right Form Panel */}
      <div className="lg:col-span-7 xl:col-span-7 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-[440px] space-y-6">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 lg:hidden mb-4">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
                <Layers className="h-4 w-4" />
              </div>
              <span className="font-semibold text-slate-900 dark:text-white">晨光智能体平台</span>
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              欢迎登录工作台
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              输入企业账号直连你的 FastAPI 后端，或点击下方一键体验样板间
            </p>
          </div>

          {/* Real Backend Login Card */}
          <form
            onSubmit={handleRealLogin}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs space-y-4"
          >
            {backendOffline && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-300">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-medium">未检测到本地后端（127.0.0.1:8000）</div>
                  <div className="mt-0.5 text-amber-700/90 dark:text-amber-400/90">
                    启动 FastAPI 后点击验证码区域刷新即可真实登录；现在也可以直接点击下方「晨光样板间」立即体验全套界面！
                  </div>
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                {errorMsg}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                用户名
              </label>
              <Input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="例如：admin 或你创建的后端账号"
                autoComplete="username"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                密码
              </label>
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="请输入登录密码"
                autoComplete="current-password"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                图形验证码
              </label>
              <div className="flex items-center gap-2.5">
                <Input
                  value={captchaCode}
                  onChange={(e) => setCaptchaCode(e.target.value)}
                  placeholder="4位验证码"
                  maxLength={6}
                  className="font-mono tracking-widest uppercase"
                />
                <button
                  type="button"
                  onClick={loadCaptcha}
                  title="点击刷新验证码"
                  className="relative flex h-9 w-[132px] shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-blue-400 transition-colors cursor-pointer"
                >
                  {captchaImage ? (
                    <img
                      src={captchaImage}
                      alt="图形验证码"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="flex items-center gap-1 text-[11px] text-slate-500">
                      <RefreshCw className={`h-3 w-3 ${captchaLoading ? "animate-spin" : ""}`} />
                      {captchaLoading ? "加载中" : "点击获取"}
                    </span>
                  )}
                </button>
              </div>
            </div>

            <Button type="submit" loading={submitting} size="lg" className="w-full mt-1">
              登录系统（直连 FastAPI）
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>

          {/* Instant Demo Mode Entry */}
          <div className="rounded-2xl border border-dashed border-blue-200 dark:border-blue-800/70 bg-blue-50/40 dark:bg-blue-950/20 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-800 dark:text-blue-300">
                <UserCheck className="h-4 w-4" />
                <span>一键体验「晨光科技」样板间（无需启动后端）</span>
              </div>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              内置真实企业场景数据，可立刻对比不同角色的菜单权限、体验文档级 RAG 权限隔离与 X-Ray 链路透视：
            </p>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleDemoEnter("admin")}
                className="rounded-xl border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900 p-2.5 text-left hover:border-blue-500 hover:shadow-xs transition-all cursor-pointer"
              >
                <div className="text-xs font-semibold text-slate-900 dark:text-white">超级管理员</div>
                <div className="text-[10px] text-slate-500 mt-0.5">全部权限视角</div>
              </button>
              <button
                type="button"
                onClick={() => handleDemoEnter("hr_manager")}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 text-left hover:border-blue-500 hover:shadow-xs transition-all cursor-pointer"
              >
                <div className="text-xs font-semibold text-slate-900 dark:text-white">HR 运营</div>
                <div className="text-[10px] text-slate-500 mt-0.5">薪酬库 + 编排</div>
              </button>
              <button
                type="button"
                onClick={() => handleDemoEnter("employee")}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 text-left hover:border-blue-500 hover:shadow-xs transition-all cursor-pointer"
              >
                <div className="text-xs font-semibold text-slate-900 dark:text-white">普通员工</div>
                <div className="text-[10px] text-slate-500 mt-0.5">隔离机密演示</div>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
