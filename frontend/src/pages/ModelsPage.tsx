import React, { useState } from "react";
import {
  Cpu,
  Wifi,
  ShieldCheck,
  Settings2,
  GitBranch,
  Gauge,
  CheckCircle2,
  Server,
} from "lucide-react";
import {
  INITIAL_PROVIDERS,
  ROLE_TOKEN_QUOTAS,
  type ModelProviderItem,
} from "@/data/mockSeed";
import { Badge, Button, Card, Input, Switch } from "@/components/ui/primitives";
import { Drawer } from "@/components/ui/Drawer";
import { maskSecret } from "@/lib/utils";
import { toast } from "@/components/ui/Toast";

export function ModelsPage() {
  const [providers, setProviders] = useState<ModelProviderItem[]>(INITIAL_PROVIDERS);
  const [editingProvider, setEditingProvider] = useState<ModelProviderItem | null>(null);
  const [formBaseUrl, setFormBaseUrl] = useState("");
  const [formApiKey, setFormApiKey] = useState("");
  const [pinging, setPinging] = useState(false);

  const openConfig = (p: ModelProviderItem) => {
    setEditingProvider(p);
    setFormBaseUrl(p.baseUrl);
    setFormApiKey(p.apiKey);
  };

  const handleTestPing = () => {
    setPinging(true);
    setTimeout(() => {
      setPinging(false);
      const ms = Math.floor(140 + Math.random() * 190);
      toast.success("模型供应商连通性测试通过", `接口响应正常 · 平均延迟 ${ms}ms`);
    }, 800);
  };

  const handleSaveConfig = () => {
    if (!editingProvider) return;
    setProviders((prev) =>
      prev.map((p) =>
        p.id === editingProvider.id
          ? {
              ...p,
              baseUrl: formBaseUrl.trim(),
              apiKey: formApiKey.trim(),
              configured: Boolean(formApiKey.trim() || p.isLocal),
            }
          : p
      )
    );
    toast.success("供应商配置已保存", "密钥已加密托管，前端仅脱敏展示");
    setEditingProvider(null);
  };

  const toggleModelEnabled = (providerId: string, modelId: string, enabled: boolean) => {
    setProviders((prev) =>
      prev.map((p) =>
        p.id === providerId
          ? {
              ...p,
              models: p.models.map((m) => (m.id === modelId ? { ...m, enabled } : m)),
            }
          : p
      )
    );
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            大模型网关与配额熔断中心
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            统一纳管云端商用模型与内网私有化 Ollama，配置主备故障自动降级与基于 Redis 的角色 Token 配额
          </p>
        </div>
        <Badge variant="emerald">
          <CheckCircle2 className="h-3.5 w-3.5" /> 网关主备降级守护中
        </Badge>
      </div>

      {/* Failover + Quota Banner */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-5 p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <GitBranch className="h-4 w-4 text-blue-600" />
            高可用主备降级链路（Failover）
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            当主模型超时（&gt;10s）或触发 429 限流时，网关自动无缝切换至备选模型，避免业务中断：
          </p>
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 border border-slate-200/70 dark:border-slate-800 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">主路由（优先）</span>
              <Badge variant="blue" className="font-mono">
                deepseek-chat
              </Badge>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">一级降级（云端容灾）</span>
              <Badge variant="violet" className="font-mono">
                qwen-plus
              </Badge>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">涉密兜底（纯内网）</span>
              <Badge variant="emerald" className="font-mono">
                ollama / qwen2.5:14b
              </Badge>
            </div>
          </div>
        </Card>

        <Card className="lg:col-span-7 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <Gauge className="h-4 w-4 text-amber-500" />
              角色级每日 Token 额度监控（Redis 滑动窗口计数）
            </div>
            <Badge variant="outline">超额自动熔断</Badge>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {ROLE_TOKEN_QUOTAS.map((q) => {
              const pct = Math.min(100, Math.round((q.usedK / q.limitK) * 100));
              const warn = pct >= 80;
              return (
                <div
                  key={q.roleCode}
                  className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {q.roleName}
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-500">
                      {q.usedK}K / {q.limitK}K ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        warn ? "bg-amber-500" : "bg-blue-600"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      {/* Providers Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {providers.map((provider) => (
          <Card key={provider.id} className="p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-blue-600 dark:text-blue-400">
                  {provider.isLocal ? <Server className="h-5 w-5" /> : <Cpu className="h-5 w-5" />}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {provider.name}
                    </h3>
                    {provider.isLocal && <Badge variant="emerald">内网零出网</Badge>}
                  </div>
                  <div className="text-[11px] font-mono text-slate-400 mt-0.5 truncate max-w-[240px]">
                    {provider.baseUrl}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={provider.configured ? "emerald" : "default"}>
                  {provider.configured ? `在线 ${provider.latencyMs}ms` : "未配置"}
                </Badge>
                <Button size="sm" variant="secondary" onClick={() => openConfig(provider)}>
                  <Settings2 className="h-3.5 w-3.5" />
                  配置
                </Button>
              </div>
            </div>

            {provider.configured && !provider.isLocal && (
              <div className="flex items-center justify-between rounded-lg bg-slate-50 dark:bg-slate-800/60 px-3 py-1.5 text-[11px]">
                <span className="text-slate-400 flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  API Key（已脱敏）：
                </span>
                <code className="font-mono text-slate-600 dark:text-slate-300">
                  {maskSecret(provider.apiKey)}
                </code>
              </div>
            )}

            <div className="space-y-2">
              {provider.models.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/70 dark:border-slate-800 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {m.name}
                      </span>
                      <Badge
                        variant={
                          m.type === "LLM" ? "blue" : m.type === "Embedding" ? "violet" : "amber"
                        }
                        className="text-[10px]"
                      >
                        {m.type}
                      </Badge>
                      {m.isDefault && (
                        <Badge variant="emerald" className="text-[10px]">
                          默认
                        </Badge>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                      上下文 {m.contextWindow} · {m.pricePer1k} / 1K tokens
                    </div>
                  </div>
                  <Switch
                    checked={m.enabled}
                    onChange={(v) => toggleModelEnabled(provider.id, m.id, v)}
                  />
                </div>
              ))}
            </div>
          </Card>
        ))}
      </div>

      {/* Provider Config Drawer */}
      <Drawer
        open={!!editingProvider}
        onClose={() => setEditingProvider(null)}
        title={`配置供应商 · ${editingProvider?.name ?? ""}`}
        subtitle="支持标准 OpenAI 协议兼容地址，建议先测试连通性再保存"
        footer={
          <>
            <Button variant="secondary" loading={pinging} onClick={handleTestPing}>
              <Wifi className="h-3.5 w-3.5" />
              测试连通性
            </Button>
            <Button onClick={handleSaveConfig}>保存配置</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              API Base URL
            </label>
            <Input
              value={formBaseUrl}
              onChange={(e) => setFormBaseUrl(e.target.value)}
              className="font-mono text-xs"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              API Key（后端落盘加密存储）
            </label>
            <Input
              type="password"
              value={formApiKey}
              onChange={(e) => setFormApiKey(e.target.value)}
              placeholder="sk-..."
              className="font-mono text-xs"
            />
          </div>
        </div>
      </Drawer>
    </div>
  );
}
