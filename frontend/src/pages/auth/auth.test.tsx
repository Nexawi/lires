import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../api/client";
import { queryClient } from "../../api/query";
import { AuthProvider } from "../../lib/auth";
import { ToastProvider } from "../../ui";
import LoginPage from "../LoginPage";
import RegisterCandidatePage from "./RegisterCandidatePage";

const wrap = (ui: React.ReactNode) => render(
  <QueryClientProvider client={queryClient}><MemoryRouter><ToastProvider><AuthProvider>{ui}</AuthProvider></ToastProvider></MemoryRouter></QueryClientProvider>);

describe("sign-in and registration", () => {
  beforeEach(() => queryClient.clear());
  afterEach(() => vi.restoreAllMocks());

  it("keeps the demo accounts panel; Use fills the form", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: {
      accounts: [{ label: "Recruiter", email: "h.aali@lires.bh" }, { label: "Candidate", email: "candidate2@lires.bh" }],
      password: "Lires@2026" } });
    wrap(<LoginPage />);
    const use = await screen.findAllByRole("button", { name: /^Use/ });
    expect(use).toHaveLength(2);
    fireEvent.click(use[1]);
    expect(screen.getByLabelText("Email")).toHaveValue("candidate2@lires.bh");
    expect(screen.getByLabelText("Password")).toHaveValue("Lires@2026");
  });

  it("announces a sign-in error", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: { accounts: [], password: null } });
    vi.spyOn(api, "post").mockRejectedValue({ response: { status: 401, data: { error: "Email or password is incorrect" } } });
    wrap(<LoginPage />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "a@b.bh" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "wrong-pass" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Email or password is incorrect");
  });

  it("candidate registration needs a CV before sending anything", async () => {
    const post = vi.spyOn(api, "post");
    wrap(<RegisterCandidatePage />);
    fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Sara Ahmed" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "sara@example.bh" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "longenough1" } });
    fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: "longenough1" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.submit(screen.getByRole("button", { name: "Create account" }).closest("form")!);
    await waitFor(() => expect(screen.getByText("Please attach your CV")).toBeInTheDocument());
    expect(post).not.toHaveBeenCalled();
  });
});
