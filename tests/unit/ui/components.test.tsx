// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";

describe("Button", () => {
  it("renders a button with its content", () => {
    render(<Button>Start learning</Button>);
    const button = screen.getByRole("button", { name: "Start learning" });
    expect(button).toBeInTheDocument();
    expect(button).toHaveClass("bg-primary");
  });

  it("renders the outline variant with a border", () => {
    render(<Button variant="outline">Explore the academy</Button>);
    expect(screen.getByRole("button", { name: "Explore the academy" })).toHaveClass(
      "border-border",
    );
  });

  it("supports the disabled loading state", () => {
    render(<Button disabled>Signing in…</Button>);
    expect(screen.getByRole("button", { name: "Signing in…" })).toBeDisabled();
  });
});

describe("Badge", () => {
  it("renders its content", () => {
    render(<Badge>In development</Badge>);
    expect(screen.getByText("In development")).toBeInTheDocument();
  });
});

describe("EmptyState", () => {
  it("renders title, description and an action", () => {
    render(
      <EmptyState
        title="No entries yet"
        description="Log your first practice decision."
        action={<Button size="sm">Open journal</Button>}
      />,
    );
    expect(screen.getByText("No entries yet")).toBeInTheDocument();
    expect(screen.getByText("Log your first practice decision.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open journal" })).toBeInTheDocument();
  });
});
