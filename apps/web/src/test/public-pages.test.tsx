import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import LandingPage from "@/features/public/LandingPage";
import { PricingPage, ShippingPage } from "@/features/public/PolicyPages";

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
        name: "Your second life, planned day by day.",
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
