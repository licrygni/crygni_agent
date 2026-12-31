import React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useAuthStore } from "@/store/authStore";
import { AppLayout } from "@/components/layout/AppLayout";
import { LoginPage } from "@/pages/LoginPage";

const LiveEvaluation = React.lazy(() =>
  import("@/pages/live/Evaluation").then((m) => ({ default: m.LiveEvaluation })),
);
const LiveModels = React.lazy(() => import("@/pages/live/Models").then((m) => ({ default: m.LiveModels })));
const LiveKnowledge = React.lazy(() =>
  import("@/pages/live/Knowledge").then((m) => ({ default: m.LiveKnowledge })),
);
const LiveStudio = React.lazy(() => import("@/pages/live/Studio").then((m) => ({ default: m.LiveStudio })));
const LiveChat = React.lazy(() => import("@/pages/live/Chat").then((m) => ({ default: m.LiveChat })));
const LiveMarket = React.lazy(() => import("@/pages/live/Market").then((m) => ({ default: m.LiveMarket })));
const LiveHome = React.lazy(() => import("@/pages/live/Home").then((m) => ({ default: m.LiveHome })));
const UsersPage = React.lazy(() =>
  import("@/pages/system/UsersPage").then((m) => ({ default: m.UsersPage })),
);
const RolesPage = React.lazy(() =>
  import("@/pages/system/RolesPage").then((m) => ({ default: m.RolesPage })),
);
const PermissionsPage = React.lazy(() =>
  import("@/pages/system/PermissionsPage").then((m) => ({ default: m.PermissionsPage })),
);
const DashboardPage = React.lazy(() =>
  import("@/pages/DashboardPage").then((m) => ({ default: m.DashboardPage })),
);
const ChatWorkspacePage = React.lazy(() =>
  import("@/pages/ChatWorkspacePage").then((m) => ({ default: m.ChatWorkspacePage })),
);
const AgentStudioPage = React.lazy(() =>
  import("@/pages/AgentStudioPage").then((m) => ({ default: m.AgentStudioPage })),
);
const MarketplacePage = React.lazy(() =>
  import("@/pages/MarketplacePage").then((m) => ({ default: m.MarketplacePage })),
);
const PromptsPage = React.lazy(() => import("@/pages/PromptsPage").then((m) => ({ default: m.PromptsPage })));
const ModelsPage = React.lazy(() => import("@/pages/ModelsPage").then((m) => ({ default: m.ModelsPage })));
const KnowledgeBasePage = React.lazy(() =>
  import("@/pages/KnowledgeBasePage").then((m) => ({ default: m.KnowledgeBasePage })),
);

function RequireAuth({ children }: { children: React.ReactNode }) {
  const token = useAuthStore((s) => s.token);
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

export function App() {
  const real = useAuthStore((s) => s.mode === "real");
  return (
    <React.Suspense fallback={<p className="p-6 text-slate-500">页面加载中…</p>}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/"
          element={
            <RequireAuth>
              <AppLayout />
            </RequireAuth>
          }
        >
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="dashboard" element={real ? <LiveHome /> : <DashboardPage />} />
          <Route path="marketplace" element={real ? <LiveMarket /> : <MarketplacePage />} />
          <Route path="chat" element={real ? <LiveChat /> : <ChatWorkspacePage />} />
          <Route path="studio" element={real ? <LiveStudio /> : <AgentStudioPage />} />
          <Route path="knowledge" element={real ? <LiveKnowledge /> : <KnowledgeBasePage />} />
          <Route path="prompts" element={<PromptsPage />} />
          {real && <Route path="evaluation" element={<LiveEvaluation />} />}
          <Route path="models" element={real ? <LiveModels /> : <ModelsPage />} />
          <Route path="system/users" element={<UsersPage />} />
          <Route path="system/roles" element={<RolesPage />} />
          <Route path="system/permissions" element={<PermissionsPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </React.Suspense>
  );
}

export default App;
