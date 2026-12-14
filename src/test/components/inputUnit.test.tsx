import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Input } from "@/components/ui/Input";

describe("Input unit", () => {
  it("shows a known unit in the field, keeps it in the accessible name", () => {
    const { container } = render(<Input label="Beethöhe (cm)" type="number" />);
    const input = screen.getByLabelText("Beethöhe (cm)");
    expect(input.tagName).toBe("INPUT");
    const unit = container.querySelector('[data-unit]');
    expect(unit).toHaveTextContent("cm");
    expect(unit).toHaveAttribute("aria-hidden", "true");
    // visible label text is only "Beethöhe"; the unit is sr-only there
    expect(container.querySelector("label")).toHaveTextContent("Beethöhe (cm)");
    expect(container.querySelector("label .sr-only")).toHaveTextContent("(cm)");
  });

  it("leaves unknown brackets alone", () => {
    const { container } = render(<Input label="Behandlung (bio)" />);
    expect(container.querySelector("[data-unit]")).toBeNull();
    expect(screen.getByLabelText("Behandlung (bio)")).toBeInTheDocument();
  });

  it("writes optional normally once the unit moved into the field", () => {
    const { container } = render(<Input label="Kosten (€)" optional />);
    const label = container.querySelector("label")!;
    expect(label).toHaveTextContent("Kosten (€) common.optionalMark");
    expect(label).not.toHaveTextContent("common.optionalWord");
  });

  it("without a unit its frame is not positioned: an icon placed over the field before it stays visible", () => {
    const { container } = render(<Input label="Pflanzen suchen" type="search" />);
    expect(container.querySelector("input")!.parentElement).not.toHaveClass("relative");
  });

  it("unit prop overrides, null turns detection off", () => {
    const { container, rerender } = render(<Input label="Tiefe" unit="cm" />);
    expect(container.querySelector("[data-unit]")).toHaveTextContent("cm");
    expect(screen.getByLabelText("Tiefe (cm)")).toBeInTheDocument();
    rerender(<Input label="Beethöhe (cm)" unit={null} />);
    expect(container.querySelector("[data-unit]")).toBeNull();
    expect(screen.getByLabelText("Beethöhe (cm)")).toBeInTheDocument();
  });
});
