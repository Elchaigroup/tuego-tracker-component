import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { clampRange } from "./date-range";
import { DateRangeInputs } from "./DateRangeInputs";

describe("date range limits", () => {
  it("keeps both dates at today at the latest and the end on or after the start", () => {
    expect(clampRange("2026-12-20", "2026-12-25", "2026-12-14")).toEqual({ from: "2026-12-14", to: "2026-12-14" });
    expect(clampRange("2026-12-01", "2026-12-21", "2026-12-14")).toEqual({ from: "2026-12-01", to: "2026-12-14" });
    expect(clampRange("2026-12-10", "2026-12-05", "2026-12-14")).toEqual({ from: "2026-12-10", to: "2026-12-10" });
    expect(clampRange("2026-12-01", "2026-12-12", "2026-12-14")).toEqual({ from: "2026-12-01", to: "2026-12-12" });
  });

  it("limits the pickers and moves the end up when the start passes it", () => {
    const { container } = render(<DateRangeInputs from="2026-12-01" to="2026-12-05" today="2026-12-14" fromLabel="From" toLabel="To" />);
    const [from, to] = container.querySelectorAll("input");
    expect(from!.max).toBe("2026-12-14");
    expect(to!.min).toBe("2026-12-01");
    expect(to!.max).toBe("2026-12-14");
    fireEvent.change(from!, { target: { value: "2026-12-10" } });
    expect(to!.value).toBe("2026-12-10");
    expect(to!.min).toBe("2026-12-10");
  });
});
