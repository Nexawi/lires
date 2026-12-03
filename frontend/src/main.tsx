import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import "material-symbols/outlined.css";
import "@fontsource-variable/public-sans";
import "./index.css";
import { ToastProvider } from "./ui";
import { QueryClientProvider } from "@tanstack/react-query";
import { Suspense } from "react";
import { queryClient } from "./api/query";
import { ThemeProvider } from "./theme/theme";
import { PageSkeleton } from "./ui";
import { AuthProvider } from "./lib/auth";
import { AppLayout, Fallback, M, Only, STAFF } from "./shell/guards";
import { pages as P } from "./routes";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <QueryClientProvider client={queryClient}>
      <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <Suspense fallback={<div className="mx-auto max-w-[1320px] p-8"><PageSkeleton variant="table" /></div>}>
          <Routes>
            {/* public */}
            <Route path="/login" element={<P.LoginPage />} />
            <Route path="/register" element={<P.RegisterCandidatePage />} />
            <Route path="/register/company" element={<P.RegisterCompanyPage />} />
            <Route path="/verify-email" element={<P.VerifyEmailPage />} />
            <Route path="/forgot-password" element={<P.ForgotPasswordPage />} />
            <Route path="/reset-password" element={<P.ResetPasswordPage />} />
            <Route path="/careers" element={<P.ApplyPage />} />

            {/* candidate */}
            <Route element={<AppLayout roles={["candidate"]} />}>
              <Route path="/me" element={<P.DashboardPage />} />
              <Route path="/me/profile" element={<P.ProfilePage />} />
              <Route path="/me/jobs" element={<P.JobBoardPage />} />
              <Route path="/me/jobs/:jobId" element={<P.JobDetailPage />} />
              <Route path="/me/applications" element={<P.ApplicationsPage />} />
              <Route path="/me/applications/:id" element={<P.ApplicationDetailPage />} />
            </Route>

            {/* everyone signed in */}
            <Route element={<AppLayout roles={["candidate", "manager", "recruiter", "admin"]} />}>
              <Route path="/notifications" element={<P.NotificationsPage />} />
            </Route>

            {/* company staff + platform admin */}
            <Route element={<AppLayout roles={["manager", "recruiter", "admin"]} />}>
              <Route path="/analytics" element={<Only roles={STAFF}><P.AnalyticsPage /></Only>} />
              <Route path="/jobs" element={<Only roles={STAFF}><P.JobsPage /></Only>} />
              <Route path="/rubrics" element={<Only roles={M}><P.RubricsPage /></Only>} />
              <Route path="/rubrics/:jobId" element={<Only roles={M}><P.RubricsPage /></Only>} />
              <Route path="/upload" element={<Only roles={STAFF}><P.UploadPage /></Only>} />
              <Route path="/leaderboard" element={<Only roles={STAFF}><P.LeaderboardPage /></Only>} />
              <Route path="/candidates/:id" element={<Only roles={STAFF}><P.CandidatePage /></Only>} />
              <Route path="/benchmark" element={<Only roles={STAFF}><P.BenchmarkPage /></Only>} />
              <Route path="/insights" element={<Only roles={STAFF}><P.InsightsPage /></Only>} />
              <Route path="/reports" element={<Only roles={STAFF}><P.ReportsPage /></Only>} />
              <Route path="/reports/:id" element={<Only roles={STAFF}><P.ReportDetailPage /></Only>} />
              <Route path="/interviews" element={<Only roles={STAFF}><P.InterviewsPage /></Only>} />
              <Route path="/company" element={<Only roles={STAFF}><P.CompanyProfilePage /></Only>} />
              <Route path="/settings" element={<P.SettingsPage />} />
              <Route path="/users" element={<Only roles={["admin", "manager"]}><P.UsersPage /></Only>} />
              <Route path="/admin/companies" element={<Only roles={["admin"]}><P.CompaniesPage /></Only>} />
              <Route path="/admin/outbox" element={<Only roles={["admin"]}><P.OutboxPage /></Only>} />
            </Route>
            <Route path="*" element={<Fallback />} />
          </Routes>
          </Suspense>
        </AuthProvider>
      </ToastProvider>
      </ThemeProvider>
      </QueryClientProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
