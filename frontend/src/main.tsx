import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Navigate, Outlet, Route, Routes } from "react-router-dom";
import "material-symbols/outlined.css";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./index.css";
import type { Role } from "./api/types";
import { CandidateShell } from "./components/CandidateShell";
import { Shell } from "./components/Shell";
import { Loading, ToastProvider } from "./components/ui";
import { AuthProvider, useAuth } from "./lib/auth";
import { BatchProvider } from "./lib/batch";
import AnalyticsPage from "./pages/AnalyticsPage";
import ApplyPage from "./pages/ApplyPage";
import BenchmarkPage from "./pages/BenchmarkPage";
import CandidatePage from "./pages/CandidatePage";
import CompanyProfilePage from "./pages/CompanyProfilePage";
import InterviewsPage from "./pages/InterviewsPage";
import JobsPage from "./pages/JobsPage";
import LeaderboardPage from "./pages/LeaderboardPage";
import LoginPage from "./pages/LoginPage";
import NotificationsPage from "./pages/NotificationsPage";
import ReportDetailPage from "./pages/ReportDetailPage";
import ReportsPage from "./pages/ReportsPage";
import RubricsPage from "./pages/RubricsPage";
import SettingsPage from "./pages/SettingsPage";
import UploadPage from "./pages/UploadPage";
import UsersPage from "./pages/UsersPage";
import CompaniesPage from "./pages/admin/CompaniesPage";
import OutboxPage from "./pages/admin/OutboxPage";
import { ForgotPasswordPage, ResetPasswordPage } from "./pages/auth/PasswordPages";
import RegisterCandidatePage from "./pages/auth/RegisterCandidatePage";
import RegisterCompanyPage from "./pages/auth/RegisterCompanyPage";
import VerifyEmailPage from "./pages/auth/VerifyEmailPage";
import ApplicationDetailPage from "./pages/me/ApplicationDetailPage";
import ApplicationsPage from "./pages/me/ApplicationsPage";
import DashboardPage from "./pages/me/DashboardPage";
import JobBoardPage from "./pages/me/JobBoardPage";
import JobDetailPage from "./pages/me/JobDetailPage";
import ProfilePage from "./pages/me/ProfilePage";

const STAFF: Role[] = ["manager", "recruiter"];
const M: Role[] = ["manager"];

/** Signed-in layout. Each role gets its own shell; anything outside a role's area sends them to their home. */
function AppLayout({ roles }: { roles: Role[] }) {
  const { user, loading, home } = useAuth();
  if (loading) return <Loading label="Restoring session…" />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  if (!roles.includes(user.role)) return <Navigate to={home} replace />;
  if (user.role === "candidate") return <CandidateShell><Outlet /></CandidateShell>;
  return <BatchProvider><Shell><Outlet /></Shell></BatchProvider>;
}

function Only({ children, roles }: { children: React.ReactNode; roles: Role[] }) {
  const { user, home } = useAuth();
  if (user && !roles.includes(user.role)) return <Navigate to={home} replace />;
  return <>{children}</>;
}

function Fallback() {
  const { user, loading, home } = useAuth();
  if (loading) return <Loading label="Loading…" />;
  return <Navigate to={user ? home : "/login"} replace />;
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            {/* public */}
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterCandidatePage />} />
            <Route path="/register/company" element={<RegisterCompanyPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/careers" element={<ApplyPage />} />

            {/* candidate */}
            <Route element={<AppLayout roles={["candidate"]} />}>
              <Route path="/me" element={<DashboardPage />} />
              <Route path="/me/profile" element={<ProfilePage />} />
              <Route path="/me/jobs" element={<JobBoardPage />} />
              <Route path="/me/jobs/:jobId" element={<JobDetailPage />} />
              <Route path="/me/applications" element={<ApplicationsPage />} />
              <Route path="/me/applications/:id" element={<ApplicationDetailPage />} />
            </Route>

            {/* everyone signed in */}
            <Route element={<AppLayout roles={["candidate", "manager", "recruiter", "admin"]} />}>
              <Route path="/notifications" element={<NotificationsPage />} />
            </Route>

            {/* company staff + platform admin */}
            <Route element={<AppLayout roles={["manager", "recruiter", "admin"]} />}>
              <Route path="/analytics" element={<Only roles={STAFF}><AnalyticsPage /></Only>} />
              <Route path="/jobs" element={<Only roles={STAFF}><JobsPage /></Only>} />
              <Route path="/rubrics" element={<Only roles={M}><RubricsPage /></Only>} />
              <Route path="/rubrics/:jobId" element={<Only roles={M}><RubricsPage /></Only>} />
              <Route path="/upload" element={<Only roles={STAFF}><UploadPage /></Only>} />
              <Route path="/leaderboard" element={<Only roles={STAFF}><LeaderboardPage /></Only>} />
              <Route path="/candidates/:id" element={<Only roles={STAFF}><CandidatePage /></Only>} />
              <Route path="/benchmark" element={<Only roles={STAFF}><BenchmarkPage /></Only>} />
              <Route path="/reports" element={<Only roles={STAFF}><ReportsPage /></Only>} />
              <Route path="/reports/:id" element={<Only roles={STAFF}><ReportDetailPage /></Only>} />
              <Route path="/interviews" element={<Only roles={STAFF}><InterviewsPage /></Only>} />
              <Route path="/company" element={<Only roles={STAFF}><CompanyProfilePage /></Only>} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/users" element={<Only roles={["admin", "manager"]}><UsersPage /></Only>} />
              <Route path="/admin/companies" element={<Only roles={["admin"]}><CompaniesPage /></Only>} />
              <Route path="/admin/outbox" element={<Only roles={["admin"]}><OutboxPage /></Only>} />
            </Route>
            <Route path="*" element={<Fallback />} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
