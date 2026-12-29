// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { CompanyLogo, CompanyStack, isRealLogo } from "@/components/company-logo";

afterEach(cleanup);

const loaded = (img: HTMLImageElement, width: number) => {
  Object.defineProperty(img, "naturalWidth", { value: width, configurable: true });
  fireEvent.load(img);
};

it("the service's 16px globe is not a logo", () => {
  expect(isRealLogo(16)).toBe(false);
  expect(isRealLogo(32)).toBe(true);
});

it("any company with a domain asks for its logo, with nothing stored first", () => {
  const { container } = render(<CompanyLogo name="Added Later" domain="added-later.example" />);
  expect(container.querySelector("img")!.src).toContain("domain=added-later.example");
});

it("shows a real logo over the letter, and keeps the letter for the globe", () => {
  const { container, rerender } = render(<CompanyLogo name="Acme" domain="acme.example" />);
  expect(container.textContent).toBe("A");
  const img = container.querySelector("img")!;
  expect(img.className).toContain("opacity-0");
  loaded(img, 64);
  expect(img.className).toContain("opacity-100");
  rerender(<CompanyLogo name="Beta" domain="beta.example" />); // J/K: the next company must not inherit the logo's visible state
  const next = container.querySelector("img")!;
  expect(next.className).toContain("opacity-0");
  loaded(next, 16);
  expect(next.className).toContain("opacity-0");
});

it("a stack names everyone on hover and counts what it does not draw", () => {
  const { container, getByRole } = render(<CompanyStack max={2} companies={[{ name: "A" }, { name: "B" }, { name: "C" }]} />);
  expect(getByRole("img").getAttribute("aria-label")).toBe("A, B, C");
  expect(container.textContent).toContain("+1");
});
