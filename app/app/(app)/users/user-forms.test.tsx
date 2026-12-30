// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

type Run = (p: unknown, f: FormData) => Promise<{ ok?: string; error?: string }>;
const turnOff = vi.fn<Run>(async () => ({ ok: "Turned off." }));
const renamePerson = vi.fn<Run>(async () => ({ ok: "Name saved." }));
vi.mock("./actions", () => ({ addPerson: vi.fn(), changeRole: vi.fn(), resetPerson: vi.fn(), turnOn: vi.fn(),
  renamePerson: (p: unknown, f: FormData) => renamePerson(p, f), turnOff: (p: unknown, f: FormData) => turnOff(p, f) }));

import { PersonMenu, type Person } from "./user-forms";

beforeAll(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => {};
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })) as unknown as typeof window.matchMedia;
});
afterEach(() => { cleanup(); turnOff.mockClear(); renamePerson.mockClear(); });

const ada: Person = { email: "ada@example.com", name: "Ada", owner: false, off: false };

async function open(person: Person, self = false) {
  render(<PersonMenu person={person} self={self} />);
  const trigger = screen.getByRole("button", { name: `Actions for ${person.name ?? person.email}` });
  await act(async () => { fireEvent.keyDown(trigger, { key: "Enter" }); });
  return (await screen.findAllByRole("menuitem")).map((i) => i.textContent);
}

describe("PersonMenu", () => {
  it("offers everything for a teammate", async () => {
    expect(await open(ada)).toEqual(["Change name", "Reset password", "Make Owner", "Turn off access"]);
  });
  it("never lets someone change their own role or turn themselves off", async () => {
    expect(await open(ada, true)).toEqual(["Change name", "Reset password"]);
  });
  it("offers a way back for someone turned off, and no password", async () => {
    expect(await open({ ...ada, off: true, owner: true })).toEqual(["Change name", "Make Editor", "Turn on access"]);
  });
  it("asks for a name when there is none", async () => {
    expect((await open({ ...ada, name: null }))[0]).toBe("Add name");
  });
  it("runs an action for that person", async () => {
    await open(ada);
    await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: "Turn off access" })); });
    await waitFor(() => expect(turnOff).toHaveBeenCalled());
    expect((turnOff.mock.calls[0][1] as FormData).get("email")).toBe("ada@example.com");
  });
  it("keeps the form open with the error when a save is refused", async () => {
    renamePerson.mockResolvedValueOnce({ error: "Names need a letter." });
    await open(ada);
    await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: "Change name" })); });
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: "Save name" })); });
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save name" })).toBeTruthy();
  });
  it("closes the form when the save works", async () => {
    await open(ada);
    await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: "Change name" })); });
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: "Save name" })); });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Save name" })).toBeNull());
    expect((renamePerson.mock.calls[0][1] as FormData).get("email")).toBe("ada@example.com");
  });
});
