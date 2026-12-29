// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { OutreachChart } from "@/components/outreach-chart";
import { outreachResults } from "@/lib/analytics";

afterEach(cleanup);

const data = outreachResults([
  { month: "2026-07", campaign_name: "YC", channel: "Email", people: 1000, replied: 20, interested: 2 },
  { month: "2026-08", campaign_name: "YC", channel: "Email", people: 3459, replied: 94, interested: 2 },
  { month: "2026-08", campaign_name: "YC", channel: "LinkedIn", people: 100, replied: 5, interested: 0 },
]);

describe("OutreachChart", () => {
  it("opens on Contacted, with exact totals on the tiles and in each bar's hover", () => {
    render(<OutreachChart data={data} />);
    expect(screen.getByRole("button", { name: /Contacted/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: /Contacted/ }).textContent).toContain("4,559");
    expect(screen.getByRole("img", { name: "Aug, Email: 3,459" }).textContent).toContain("3.5K");
  });
  it("redraws the same bars for the tile that is picked", () => {
    render(<OutreachChart data={data} />);
    fireEvent.click(screen.getByRole("button", { name: /Reply rate/ }));
    expect(screen.getByRole("list", { name: "Reply rate by month" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Aug, LinkedIn: 5.0%" })).toBeTruthy();
  });
  it("shows email alone for Positive, because LinkedIn never records it", () => {
    render(<OutreachChart data={data} />);
    fireEvent.click(screen.getByRole("button", { name: /Positive/ }));
    expect(screen.getByRole("img", { name: "Aug, Email: 2" })).toBeTruthy();
    expect(screen.queryByRole("img", { name: /LinkedIn/ })).toBeNull();
  });
  it("shows a dash, never 0.0%, for a channel nobody was contacted on that month", () => {
    render(<OutreachChart data={data} />);
    fireEvent.click(screen.getByRole("button", { name: /Reply rate/ }));
    expect(screen.getByRole("img", { name: "Jul, LinkedIn: –" })).toBeTruthy();
  });
  it("says so when there is nothing to draw", () => {
    render(<OutreachChart data={outreachResults([])} />);
    expect(screen.getByText("No outreach recorded yet.")).toBeTruthy();
  });
});
