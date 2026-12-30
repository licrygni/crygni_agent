import React from "react";
import { FileText, HardDrive, ShieldCheck, Download } from "lucide-react";
import { Drawer } from "@/components/ui/Drawer";
import { Badge, Button } from "@/components/ui/primitives";
import { ROLE_LABELS, type ChatMessage } from "@/data/mockSeed";
import { toast } from "@/components/ui/Toast";

type CitationItem = NonNullable<ChatMessage["citations"]>[number];

export function CitationDrawer({
  citation,
  open,
  onClose,
}: {
  citation: CitationItem | null;
  open: boolean;
  onClose: () => void;
}) {
  if (!citation) return null;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={`知识库原文溯源 [${citation.index}]`}
      subtitle={citation.docTitle}
      widthClass="max-w-lg"
      footer={
        <Button
          variant="secondary"
          onClick={() => toast.info("MinIO 原文下载", `对象路径：${citation.minioKey}`)}
        >
          <Download className="h-3.5 w-3.5" />
          从 MinIO 下载完整原件
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="emerald">重排相似度 {(citation.score * 100).toFixed(0)}%</Badge>
          <Badge variant="outline" className="font-mono">
            Chunk: {citation.chunkId}
          </Badge>
          {citation.allowedRoles.map((r) => (
            <Badge key={r} variant={r === "*" ? "blue" : "amber"}>
              <ShieldCheck className="h-3 w-3" />
              {ROLE_LABELS[r] || r}
            </Badge>
          ))}
        </div>

        <div className="rounded-xl border border-blue-200/80 dark:border-blue-800/60 bg-blue-50/40 dark:bg-blue-950/25 p-4 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300">
            <FileText className="h-3.5 w-3.5" />
            命中切片原文
          </div>
          <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
            {citation.excerpt}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-1.5 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
            <HardDrive className="h-3.5 w-3.5" />
            MinIO 对象存储定位
          </div>
          <div className="font-mono text-[11px] bg-slate-100 dark:bg-slate-800 rounded-md px-2.5 py-1.5 break-all">
            s3://{citation.minioKey}
          </div>
        </div>
      </div>
    </Drawer>
  );
}
