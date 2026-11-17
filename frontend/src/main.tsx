import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Navigate, Outlet, Route, Routes } from "react-router-dom";
import "material-symbols/outlined.css";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./index.css";
import type { Role } from "./api/types";
import { Shell } from "./components/Shell";
import { Loading, ToastProvider } from "./components/ui";
import { AuthProvider, useAuth } from "./lib/auth";
import { BatchProvider } from "./lib/batch";
import AnalyticsPage from "./pages/AnalyticsPage";
import ApplyPage from "./pages/ApplyPage";
import BenchmarkPage from "./pages/BenchmarkPage";
import CandidatePage from "./pages/CandidatePage";
import JobsPage from "./pages/JobsPage";
import LeaderboardPage from "./pages/LeaderboardPage";
import LoginPage from "./pages/LoginPage";
import ReportDetailPage from "./pages/ReportDetailPage";
import ReportsPage from "./pages/ReportsPage";
import RubricsPage from "./pages/RubricsPage";
import SettingsPage from "./pages/SettingsPage";
import StatusPage from "./pages/StatusPage";
import UploadPage from "./pages/UploadPage";
import UsersPage from "./pages/UsersPage";

/** Authenticated layout — mounted once, so the Shell and active-batch state survive navigation. */
function AppLayout() {
  const { user, loading } = useAuth();
  if (loading) return <Loading label="Restoring session…" />;
  if (!user) return <Navigate to="/login" replace />;
  return <BatchProvider><Shell><Outlet /></Shell></BatchProvider>;
}

function Protected({ children, roles }: { children: React.ReactNode; roles?: Role[] }) {
  const { user } = useAuth();
  if (roles && user && !roles.includes(user.role)) return <Navigate to="/leaderboard" replace />;
  return <>{children}</>;
}

const M: Role[] = ["admin", "manager"];

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/careers" element={<ApplyPage />} />
            <Route path="/careers/status" element={<StatusPage />} />
            <Route element={<AppLayout />}>
            <Route path="/analytics" element={<Protected><AnalyticsPage /></Protected>} />
            <Route path="/jobs" element={<Protected><JobsPage /></Protected>} />
            <Route path="/rubrics" element={<Protected roles={M}><RubricsPage /></Protected>} />
            <Route path="/rubrics/:jobId" element={<Protected roles={M}><RubricsPage /></Protected>} />
            <Route path="/upload" element={<Protected><UploadPage /></Protected>} />
            <Route path="/leaderboard" element={<Protected><LeaderboardPage /></Protected>} />
            <Route path="/candidates/:id" element={<Protected><CandidatePage /></Protected>} />
            <Route path="/benchmark" element={<Protected><BenchmarkPage /></Protected>} />
            <Route path="/reports" element={<Protected><ReportsPage /></Protected>} />
            <Route path="/reports/:id" element={<Protected><ReportDetailPage /></Protected>} />
            <Route path="/settings" element={<Protected><SettingsPage /></Protected>} />
            <Route path="/users" element={<Protected roles={M}><UsersPage /></Protected>} />
            </Route>
            <Route path="*" element={<Navigate to="/analytics" replace />} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
