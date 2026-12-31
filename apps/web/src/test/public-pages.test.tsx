import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import LandingPage from "@/features/public/LandingPage";
import { PricingPage, PrivacyPage, ShippingPage, TermsPage } from "@/features/public/PolicyPages";

describe("public Dayvune pages", () => {
  afterEach(() => cleanup());
  it("renders the landing page with login CTAs and policy links", async () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("heading", {
        name: "The digital daily planner app that plans with you, like a friend.",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: /Start free/i }).length,
    ).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(
      await screen.findByRole("heading", {
        name: "Everything for the day, without five different apps",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Shipping / Digital delivery" }),
    ).toHaveAttribute("href", "/shipping");
  });

  it("shows Dayvune pricing plans", () => {
    render(
      <MemoryRouter>
        <PricingPage />
      </MemoryRouter>,
    );
    expect(screen.getByText("₹99/year")).toBeInTheDocument();
    expect(screen.getByText("₹299/year")).toBeInTheDocument();
    expect(screen.getByText("₹499/year")).toBeInTheDocument();
    // Plan display names must match Terms/Upgrade everywhere (Shiva, 30 Dec 2026).
    expect(screen.getByRole("heading", { name: "Founding" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Base" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "AI Premium" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Standard" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Plus" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Pro" })).not.toBeInTheDocument();
  });

  it("states copyright, IP and grievance terms clearly", () => {
    const { unmount } = render(
      <MemoryRouter>
        <TermsPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole("heading", { name: /intellectual property and copyright/i })).toBeInTheDocument();
    expect(screen.getAllByText(/© 2026 Dayvune\. All rights reserved/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Copyright complaints/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Data protection and security/i })).toBeInTheDocument();
    expect(screen.getByText(/reasonable administrative, technical and organisational safeguards/i)).toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter>
        <PrivacyPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole("heading", { name: /Cookies and browser storage/i })).toBeInTheDocument();
    expect(screen.getByText(/acknowledge privacy and consumer grievances within/i)).toBeInTheDocument();
    expect(screen.getByText(/does not currently use advertising cookies/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Security and incidents/i })).toBeInTheDocument();
    expect(screen.getByText(/personal-data breach/i)).toBeInTheDocument();
  });

  it("states digital delivery clearly", () => {
    render(
      <MemoryRouter>
        <ShippingPage />
      </MemoryRouter>,
    );
    expect(
      screen.getByRole("heading", { name: "No physical shipping" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/access is activated online/i)).toBeInTheDocument();
  });
});
