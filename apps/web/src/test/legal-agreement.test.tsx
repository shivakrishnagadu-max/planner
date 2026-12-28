import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { LEGAL_VERSION } from "@lp/shared";
import { SignInPage } from "@/features/auth/SignInPage";

const signUp = vi.fn(async () => undefined);
const signInWithProvider = vi.fn(async () => undefined);

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    signIn: vi.fn(async () => undefined),
    signUp,
    signInWithProvider,
    mode: "entra",
    resetPassword: vi.fn(async () => undefined),
  }),
}));

describe("legal agreement before sign-up", () => {
  afterEach(() => {
    cleanup();
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  it("requires agreeing to Terms before Sign up or Google", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <SignInPage />
      </MemoryRouter>,
    );

    const checkbox = screen.getByRole("checkbox", {
      name: /agree to the Dayvune Terms of Service/i,
    });
    const create = screen.getByRole("button", { name: /Sign up/i });
    const google = screen.getByRole("button", { name: /Continue with Google/i });

    expect(checkbox).not.toBeChecked();
    expect(create).toBeDisabled();
    expect(google).toBeDisabled();
    expect(screen.getByRole("button", { name: /^Sign in$/i })).toBeEnabled();
    expect(screen.getByRole("link", { name: "Terms of Service" })).toHaveAttribute("href", "/terms");
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/privacy");

    // One bundled checkbox only: it also turns on all Privacy choices by default.
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    expect(screen.getByText(/turn on all Privacy choices/i)).toBeInTheDocument();

    await user.click(checkbox);
    expect(create).toBeEnabled();
    expect(google).toBeEnabled();

    await user.click(create);
    expect(signUp).toHaveBeenCalledWith("/today");
    expect(sessionStorage.getItem("lp-legal-accepted-version")).toBe(LEGAL_VERSION);
    expect(sessionStorage.getItem("lp-pending-consents")).toBeNull();
  });
});
