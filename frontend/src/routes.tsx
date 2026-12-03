/** Every page is its own lazily loaded chunk; routePrefetch warms a page's code and first data when the pointer
 * reaches its sidebar link, so the click lands on a page that is already loaded. */
import { lazy } from "react";
import { keys } from "./api/keys";
import { prefetch } from "./api/query";

const load = {
  AnalyticsPage: () => import("./pages/AnalyticsPage"),
  ApplyPage: () => import("./pages/ApplyPage"),
  BenchmarkPage: () => import("./pages/BenchmarkPage"),
  InsightsPage: () => import("./pages/InsightsPage"),
  CandidatePage: () => import("./pages/CandidatePage"),
  CompanyProfilePage: () => import("./pages/CompanyProfilePage"),
  InterviewsPage: () => import("./pages/InterviewsPage"),
  JobsPage: () => import("./pages/JobsPage"),
  LeaderboardPage: () => import("./pages/LeaderboardPage"),
  LoginPage: () => import("./pages/LoginPage"),
  NotificationsPage: () => import("./pages/NotificationsPage"),
  ReportDetailPage: () => import("./pages/ReportDetailPage"),
  ReportsPage: () => import("./pages/ReportsPage"),
  RubricsPage: () => import("./pages/RubricsPage"),
  SettingsPage: () => import("./pages/SettingsPage"),
  UploadPage: () => import("./pages/UploadPage"),
  UsersPage: () => import("./pages/UsersPage"),
  CompaniesPage: () => import("./pages/admin/CompaniesPage"),
  OutboxPage: () => import("./pages/admin/OutboxPage"),
  PasswordPages: () => import("./pages/auth/PasswordPages"),
  RegisterCandidatePage: () => import("./pages/auth/RegisterCandidatePage"),
  RegisterCompanyPage: () => import("./pages/auth/RegisterCompanyPage"),
  VerifyEmailPage: () => import("./pages/auth/VerifyEmailPage"),
  ApplicationDetailPage: () => import("./pages/me/ApplicationDetailPage"),
  ApplicationsPage: () => import("./pages/me/ApplicationsPage"),
  DashboardPage: () => import("./pages/me/DashboardPage"),
  JobBoardPage: () => import("./pages/me/JobBoardPage"),
  JobDetailPage: () => import("./pages/me/JobDetailPage"),
  ProfilePage: () => import("./pages/me/ProfilePage"),
};

export const pages = {
  AnalyticsPage: lazy(load.AnalyticsPage),
  ApplyPage: lazy(load.ApplyPage),
  BenchmarkPage: lazy(load.BenchmarkPage),
  InsightsPage: lazy(load.InsightsPage),
  CandidatePage: lazy(load.CandidatePage),
  CompanyProfilePage: lazy(load.CompanyProfilePage),
  InterviewsPage: lazy(load.InterviewsPage),
  JobsPage: lazy(load.JobsPage),
  LeaderboardPage: lazy(load.LeaderboardPage),
  LoginPage: lazy(load.LoginPage),
  NotificationsPage: lazy(load.NotificationsPage),
  ReportDetailPage: lazy(load.ReportDetailPage),
  ReportsPage: lazy(load.ReportsPage),
  RubricsPage: lazy(load.RubricsPage),
  SettingsPage: lazy(load.SettingsPage),
  UploadPage: lazy(load.UploadPage),
  UsersPage: lazy(load.UsersPage),
  CompaniesPage: lazy(load.CompaniesPage),
  OutboxPage: lazy(load.OutboxPage),
  ForgotPasswordPage: lazy(() => load.PasswordPages().then((m) => ({ default: m.ForgotPasswordPage }))),
  ResetPasswordPage: lazy(() => load.PasswordPages().then((m) => ({ default: m.ResetPasswordPage }))),
  RegisterCandidatePage: lazy(load.RegisterCandidatePage),
  RegisterCompanyPage: lazy(load.RegisterCompanyPage),
  VerifyEmailPage: lazy(load.VerifyEmailPage),
  ApplicationDetailPage: lazy(load.ApplicationDetailPage),
  ApplicationsPage: lazy(load.ApplicationsPage),
  DashboardPage: lazy(load.DashboardPage),
  JobBoardPage: lazy(load.JobBoardPage),
  JobDetailPage: lazy(load.JobDetailPage),
  ProfilePage: lazy(load.ProfilePage),
};

const warm = (chunk: () => Promise<unknown>, ...data: [readonly unknown[], string][]) => () => {
  chunk().catch(() => undefined);
  data.forEach(([k, p]) => { prefetch(k, p).catch(() => undefined); });
};

/** Sidebar path → warm its page chunk and first data request. */
export const routePrefetch: Record<string, () => void> = {
  "/me": warm(load.DashboardPage, [keys.me.analytics(), "/me/analytics"], [keys.me.applications(), "/me/applications"]),
  "/me/jobs": warm(load.JobBoardPage, [keys.me.jobs(), "/me/jobs"]),
  "/me/applications": warm(load.ApplicationsPage, [keys.me.applications(), "/me/applications"]),
  "/me/profile": warm(load.ProfilePage, [keys.me.profile(), "/me/profile"]),
  "/notifications": warm(load.NotificationsPage),
  "/analytics": warm(load.AnalyticsPage, [keys.analytics(""), "/analytics"]),
  "/jobs": warm(load.JobsPage, [keys.jobs(), "/jobs"]),
  "/leaderboard": warm(load.LeaderboardPage, [keys.jobs(), "/jobs"]),
  "/interviews": warm(load.InterviewsPage, [keys.interviews("upcoming"), "/interviews?when=upcoming"]),
  "/benchmark": warm(load.BenchmarkPage, [keys.jobs(), "/jobs"]),
  "/insights": warm(load.InsightsPage),  // its data depends on the job in focus and the scope, read by the page
  "/reports": warm(load.ReportsPage),  // its list depends on the job in focus, read by the page
  "/upload": warm(load.UploadPage, [keys.jobs(), "/jobs"]),
  "/company": warm(load.CompanyProfilePage, [keys.company(), "/company"]),
  "/rubrics": warm(load.RubricsPage, [keys.jobs(), "/jobs"]),
  "/users": warm(load.UsersPage, [keys.users(), "/users"]),
  "/settings": warm(load.SettingsPage),
  "/admin/companies": warm(load.CompaniesPage, [keys.admin.companies("pending"), "/admin/companies?status=pending"]),
  "/admin/outbox": warm(load.OutboxPage, [keys.admin.outbox(), "/admin/outbox?limit=300"]),
};
