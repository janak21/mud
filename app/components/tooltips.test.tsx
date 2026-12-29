// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { place, Tooltips } from "@/components/tooltips";

const view = { width: 1000, height: 800 }, size = { width: 100, height: 30 };
const box = (left: number, top: number) => ({ left, right: left + 40, top, bottom: top + 20 });

describe("place", () => {
  it("sits above the thing, centred on it", () => {
    expect(place(box(400, 200), size, view)).toEqual({ left: 370, top: 164 });
  });
  it("goes below when there is no room above", () => {
    expect(place(box(400, 10), size, view).top).toBe(36);
  });
  it("stays inside both sides of the window", () => {
    expect(place(box(0, 200), size, view).left).toBe(8);
    expect(place(box(960, 200), size, view).left).toBe(892);
  });
});

describe("Tooltips", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  const page = () => render(<><Tooltips /><button title="Next row (J)"><i>Next</i></button><span title="Outer"><b title="Inner">x</b></span></>);
  const hover = (el: Element) => fireEvent.pointerOver(el, { pointerType: "mouse" });
  const wait = (ms = 400) => act(async () => { vi.advanceTimersByTime(ms); });

  it("waits, then shows the title in place of the browser's own, and gives it back on leaving", async () => {
    page();
    const b = screen.getByRole("button");
    hover(b);
    expect(b.hasAttribute("title")).toBe(false); // or the browser would show its own as well
    expect(document.body.textContent).not.toContain("Next row (J)");
    await wait();
    expect(screen.getByText("Next row (J)")).toBeTruthy();
    hover(document.body);
    expect(b.getAttribute("title")).toBe("Next row (J)");
    expect(screen.queryByText("Next row (J)")).toBeNull();
  });

  it("stays while the mouse moves inside the same thing", async () => {
    page();
    const b = screen.getByRole("button");
    hover(b);
    await wait();
    hover(b.querySelector("i")!);
    expect(screen.getByText("Next row (J)")).toBeTruthy();
  });

  it("picks the nearest title when one sits inside another", async () => {
    page();
    hover(screen.getByText("x"));
    await wait();
    expect(screen.getByText("Inner")).toBeTruthy();
  });

  it("shows the next one at once while moving along a row of them", async () => {
    page();
    hover(screen.getByRole("button"));
    await wait();
    hover(screen.getByText("x"));
    await wait(0);
    expect(screen.getByText("Inner")).toBeTruthy();
  });

  it("closes on a click and on Esc", async () => {
    page();
    const b = screen.getByRole("button");
    hover(b);
    await wait();
    fireEvent.pointerDown(b);
    expect(screen.queryByText("Next row (J)")).toBeNull();
    hover(document.body); hover(b);
    await wait();
    expect(screen.getByText("Next row (J)")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText("Next row (J)")).toBeNull();
  });

  it("does nothing for a finger, which keeps the title", async () => {
    page();
    const b = screen.getByRole("button");
    fireEvent.pointerOver(b, { pointerType: "touch" });
    await wait();
    expect(b.getAttribute("title")).toBe("Next row (J)");
    expect(screen.queryByText("Next row (J)")).toBeNull();
  });

  it("closes when the thing it points at leaves the page", async () => {
    const { rerender } = render(<><Tooltips /><button title="Next row (J)" /></>);
    hover(screen.getByRole("button"));
    await wait();
    rerender(<><Tooltips /></>);
    await wait(250);
    expect(screen.queryByText("Next row (J)")).toBeNull();
  });
});
