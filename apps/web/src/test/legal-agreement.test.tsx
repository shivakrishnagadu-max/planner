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

  it("shows the agreement checkbox only for Sign up, not Sign in", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <SignInPage />
      </MemoryRouter>,
    );

    const create = screen.getByRole("button", { name: /Sign up/i });
    const google = screen.getByRole("button", { name: /Continue with Google/i });

    // Sign-in view: no checkbox, Sign in and Google work without it.
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(create).toBeEnabled();
    expect(google).toBeEnabled();
    expect(screen.getByRole("button", { name: /^Sign in$/i })).toBeEnabled();

    // Choosing Sign up reveals the box; sign-up then waits for the tick.
    // The sign-up view must not present itself as sign-in again.
    await user.click(create);
    expect(signUp).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /^Sign in$/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Forgot your password/i })).toBeNull();
    expect(screen.getByRole("heading", { name: /Create your Dayvune account/i })).toBeInTheDocument();
    const checkbox = screen.getByRole("checkbox", {
      name: /agree to the Dayvune Terms of Service/i,
    });
    expect(checkbox).not.toBeChecked();
    expect(create).toBeDisabled();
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

  it("returns to the sign-in view from sign-up without the checkbox", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <SignInPage />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole("button", { name: /Sign up/i }));
    expect(screen.getByRole("checkbox")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Already have an account\? Sign in/i }));
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByRole("button", { name: /^Sign in$/i })).toBeEnabled();
    expect(screen.getByRole("button", { name: /Forgot your password/i })).toBeInTheDocument();
  });

  it("lets existing users continue with Google without the checkbox", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <SignInPage />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole("button", { name: /Continue with Google/i }));
    expect(signInWithProvider).toHaveBeenCalledWith("google", "/today");
    expect(sessionStorage.getItem("lp-legal-accepted-version")).toBeNull();
  });
});
