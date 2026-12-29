// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { CompanyRow } from "@/lib/rows";
import type { RunView } from "@/lib/run-view";

// The real grid in JSDOM; only the server actions and Next's router are stand-ins.
const saveDraft = vi.fn(async (input: unknown) => ({ ok: input ? "Saved." : "" }));
const openPanel = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(), usePathname: () => "/c/spring-launch/companies",
}));
vi.mock("@/components/panel/panel-sheet", () => ({ usePanelLink: () => openPanel, panelRows: { order: [] } }));
vi.mock("@/app/(app)/c/[campaign]/actions", () => ({ saveDraftAction: (i: unknown) => saveDraft(i) }));
vi.mock("@/app/(app)/cell-actions", () => ({ editCompanyCellAction: vi.fn(async () => ({ ok: "Saved." })) }));
vi.mock("@/app/(app)/c/[campaign]/mark-actions", () => ({ excludeCompaniesAction: vi.fn() }));
vi.mock("@/app/(app)/c/[campaign]/run-actions", () => ({
  previewRunAction: vi.fn(), startRunAction: vi.fn(), stopRunAction: vi.fn(), saveColumnAction: vi.fn(), stepHistoryAction: vi.fn(),
}));
vi.mock("@/app/(app)/c/[campaign]/push-actions", () => ({ previewPushAction: vi.fn(), pushAction: vi.fn() }));
vi.mock("@/app/(app)/hubspot-actions", () => ({ previewHubspotAction: vi.fn(), pushHubspotAction: vi.fn() }));
const saveView = vi.fn(async (input: { name: string; state: object }) => ({ view: { id: "v1", name: input.name, state: input.state } }));
vi.mock("@/app/(app)/view-actions", () => ({ saveViewAction: (i: { name: string; state: object }) => saveView(i), updateViewAction: vi.fn(), deleteViewAction: vi.fn() }));

beforeAll(() => {
  // JSDOM has no layout: AG Grid measures with these, and the toast library needs matchMedia
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })) as unknown as typeof window.matchMedia;
  // JSDOM has no offsetParent (AG Grid places the email editor's popup against it) and no scrollIntoView (Tab opens the next dropdown)
  Element.prototype.scrollIntoView ??= () => {};
  Object.defineProperty(HTMLElement.prototype, "offsetParent", { configurable: true, get() { return this.parentElement; } });
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
});
afterEach(() => { cleanup(); saveDraft.mockClear(); saveView.mockClear(); openPanel.mockClear(); localStorage.clear(); });

const row: CompanyRow = {
  companyId: "c1", domain: "acme.com", name: "Acme", status: "READY_TO_SEND", statusDetail: null, tier: "A", pain: "Rates in code", quote: null,
  score: 4, timing: 1, leadPersona: null, contacts: 2, warnings: 0, suggestions: 0,
};
const cell = { stale: false, suggestion: false, qaOk: true, run: null };
const view: RunView = {
  active: [], recent: [], steps: [], waiting: null, at: "2026-10-12T00:00:00Z",
  cells: {
    "c1:1": { ...cell, draftId: "d1", subject: "Rates", body: "I saw your pricing.\nOld line." },
    "c1:2": { ...cell, draftId: "d2", subject: null, body: "Follow up." },
  },
};

// a browser's double-click says it is the second click; AG Grid edits only on that
const dblclick = (el: HTMLElement) => fireEvent.doubleClick(el, { detail: 2 });

async function grid(rows = [row]) {
  const { CompaniesTable } = await import("./columns");
  const r = render(<CompaniesTable rows={rows} loadedAt="2026-10-12T00:00:00Z" campaign="spring-launch" pains={["Rates in code"]}
                                   isOwner runView={view} models={[]} llmReady />);
  const cellOf = (col: string) => r.container.querySelector<HTMLElement>(`.ag-row [col-id="${col}"]`);
  await waitFor(() => expect(cellOf("subject1")).not.toBeNull());
  return { ...r, cellOf };
}

// Email 1 starts hidden: a person turns it on from the Columns menu, so the test does too.
async function showColumn(name: string) {
  const button = await screen.findByRole("button", { name: /Columns/ });
  await act(async () => { fireEvent.keyDown(button, { key: "Enter" }); });
  const item = await screen.findByRole("menuitemcheckbox", { name });
  await act(async () => { fireEvent.click(item); });
  await act(async () => { fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" }); });
}

it("a search that finds nothing says so, and one click brings the rows back", async () => {
  const { cellOf } = await grid();
  fireEvent.change(screen.getByLabelText(/Search every column/), { target: { value: "zzqx" } });
  await screen.findByText("No rows match");
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Clear search and filters" })); });
  await waitFor(() => expect(cellOf("name")).not.toBeNull());
  expect(screen.queryByText("No rows match")).toBeNull();
});

describe("Companies: views", () => {
  const tab = (name: RegExp) => screen.findByRole("button", { name });

  it("a tab narrows the rows and counts them, with no chip to repeat it; All brings them back", async () => {
    const { cellOf } = await grid();
    expect((await tab(/^Ready to send/)).textContent).toContain("1");
    expect((await tab(/^Needs attention/)).textContent).toContain("0");
    await act(async () => { fireEvent.click(await tab(/^Needs attention/)); });
    await screen.findByText("No rows match");
    expect((await tab(/^Needs attention/)).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("button", { name: "Remove the Status filter" })).toBeNull();
    await act(async () => { fireEvent.click(await tab(/^All/)); });
    await waitFor(() => expect(cellOf("name")).not.toBeNull());
  });

  it("saves what is shown as a team view and opens it", async () => {
    await grid();
    await act(async () => { fireEvent.click(await tab(/^Ready to send/)); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save what's shown as a view" })); });
    const box = screen.getByRole("textbox", { name: "Name this view" });
    await act(async () => {
      fireEvent.change(box, { target: { value: "  Hot list " } });
      fireEvent.submit(box.closest("form")!);
    });
    await waitFor(() => expect(saveView).toHaveBeenCalledTimes(1));
    expect(saveView.mock.calls[0][0]).toMatchObject({ table: "companies", name: "  Hot list ", state: { filters: { status: { values: ["Ready to send"] } } } });
    expect((await tab(/^Hot list$/)).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("textbox", { name: "Name this view" })).toBeNull();
  });

  it("gives a count its tab only when it is not zero, and counts companies", async () => {
    await grid([row, { ...row, companyId: "c2", name: "Beta", domain: "beta.com", suggestions: 3 }, { ...row, companyId: "c3", name: "Cedar", domain: "cedar.com", suggestions: 1 }]);
    expect((await tab(/^Suggestions/)).textContent).toContain("2");
    await act(async () => { fireEvent.click(await tab(/^Suggestions/)); });
    await waitFor(() => expect(screen.queryByText("Acme")).toBeNull());
    expect(screen.getByText("Beta")).toBeTruthy();
    expect(screen.getByText("Cedar")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^QA warnings/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Flagged for Claude/ })).toBeNull();
  });

  it("offers Contacts' own tabs only while a contact has that work, and narrows to those people", async () => {
    const { ContactsTable } = await import("../contacts/columns");
    const person = { contactId: "k1", companyId: "c1", name: "Ada", title: null, persona: null, email: "ada@acme.com", emailStatus: "valid", linkedin: null, domain: "acme.com", company: "Acme",
      subject1: null, body1: null, subject2: null, body2: null, subject3: null, body3: null, draftId1: null, draftId2: null, draftId3: null, qaOk: true, edited: false, suggestion: false };
    render(<ContactsTable rows={[person, { ...person, contactId: "k2", name: "Bea", suggestion: true }]} loadedAt="2026-10-12T00:00:00Z" campaign="spring-launch" search="" runView={view} models={[]} llmReady />);
    await screen.findByText("Ada"); // the grid is ready for a tab to act on
    expect((await tab(/^Suggestions/)).textContent).toContain("1");
    expect(screen.queryByRole("button", { name: /^QA warnings/ })).toBeNull();
    await act(async () => { fireEvent.click(await tab(/^Suggestions/)); });
    await waitFor(() => expect(screen.queryByText("Ada")).toBeNull());
    expect(screen.getByText("Bea")).toBeTruthy();
  });

  it("opens the tab a link from Home names, then leaves the address clean so a reload follows the table", async () => {
    window.history.replaceState(null, "", "/c/spring-launch/companies?view=attention&panel=c2");
    await grid([row, { ...row, companyId: "c2", name: "Beta", domain: "beta.com", status: "SCRAPE_FAILED" }]);
    await waitFor(async () => expect((await tab(/^Needs attention/)).getAttribute("aria-pressed")).toBe("true"));
    await waitFor(() => expect(screen.queryByText("Acme")).toBeNull());
    expect(window.location.search).toBe("?panel=c2"); // a panel the link opened stays open
    window.history.replaceState(null, "", "/");
  });

  it("ignores a link to a tab that is not there", async () => {
    window.history.replaceState(null, "", "/c/spring-launch/companies?view=flagged");
    await grid();
    expect((await tab(/^All/)).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("Acme")).toBeTruthy();
    window.history.replaceState(null, "", "/");
  });

  it("comes back as it was left after a reload", async () => {
    window.history.replaceState(null, "", "/c/spring-launch/companies");
    const first = await grid();
    await act(async () => { fireEvent.click(await tab(/^Needs attention/)); });
    await screen.findByText("No rows match");
    first.unmount();
    expect(localStorage.getItem("mud:table2:/c/spring-launch/companies")).toContain('"view":"attention"');
    await grid().catch(() => {}); // the only row is filtered out, so the helper's wait for it times out
    await waitFor(async () => expect((await tab(/^Needs attention/)).getAttribute("aria-pressed")).toBe("true"));
    await screen.findByText("No rows match");
  });

  it("opens on All, not an empty table, when the remembered tab has no rows left", async () => {
    window.history.replaceState(null, "", "/c/spring-launch/companies");
    localStorage.setItem("mud:table2:/c/spring-launch/companies", JSON.stringify({ view: "warnings", filters: { warnings: { values: ["2"], off: [] } } }));
    await grid();
    await waitFor(async () => expect((await tab(/^All/)).getAttribute("aria-pressed")).toBe("true"));
    expect(screen.getByText("Acme")).toBeTruthy();
    expect(screen.queryByText("No rows match")).toBeNull();
    await waitFor(() => expect(localStorage.getItem("mud:table2:/c/spring-launch/companies")).toContain('"view":"all"')); // a reload stays on All
  });

  it("goes back to All when the open tab's last row is dealt with", async () => {
    const { CompaniesTable } = await import("./columns");
    const page = (rows: CompanyRow[]) => <CompaniesTable rows={rows} loadedAt="2026-10-12T00:00:00Z" campaign="spring-launch" pains={["Rates in code"]} isOwner runView={view} models={[]} llmReady />;
    const r = render(page([row, { ...row, companyId: "c2", name: "Beta", domain: "beta.com", warnings: 2 }]));
    await screen.findByText("Acme");
    await act(async () => { fireEvent.click(await tab(/^QA warnings/)); });
    await waitFor(() => expect(screen.queryByText("Acme")).toBeNull());
    r.rerender(page([row, { ...row, companyId: "c2", name: "Beta", domain: "beta.com", warnings: 0 }]));
    await screen.findByText("Acme");
    expect(screen.getByText("Beta")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^QA warnings/ })).toBeNull();
    expect((await tab(/^All/)).getAttribute("aria-pressed")).toBe("true");
  });
});

describe("Companies: the email columns are edited in the grid", () => {
  it("double-clicking Email 1 opens an editor, not the panel, and saves the company's draft", async () => {
    const { cellOf, container } = await grid();
    await showColumn("Email 1");
    await waitFor(() => expect(cellOf("email1")).not.toBeNull());
    await act(async () => { dblclick(cellOf("email1")!); });
    const box = await waitFor(() => { const t = container.ownerDocument.querySelector("textarea"); expect(t).not.toBeNull(); return t!; });
    expect(box.value).toBe("I saw your pricing.\nOld line.");
    expect(openPanel).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.input(box, { target: { value: "I saw your pricing.\n\nNew line." } });
      fireEvent.keyDown(box, { key: "Tab" }); // Tab commits; Enter is a new line in the email editor
    });
    await waitFor(() => expect(saveDraft).toHaveBeenCalledTimes(1));
    expect(saveDraft.mock.calls[0][0]).toEqual({
      campaign: "spring-launch", draftId: "d1", subject: "Rates", body: "I saw your pricing.\n\nNew line.",
      base: { subject: "Rates", body: "I saw your pricing.\nOld line." },
    });
  });

  it("the subject saves with the body it was written beside", async () => {
    const { cellOf, container } = await grid();
    await act(async () => { dblclick(cellOf("subject1")!); });
    const box = await waitFor(() => { const t = container.ownerDocument.querySelector<HTMLInputElement>(".ag-cell-editor input, input.ag-input-field-input:not([type=checkbox])"); expect(t).not.toBeNull(); return t!; });
    expect(box.value).toBe("Rates");
    await act(async () => {
      fireEvent.input(box, { target: { value: "Your rates" } });
      fireEvent.keyDown(box, { key: "Enter" });
    });
    await waitFor(() => expect(saveDraft).toHaveBeenCalledTimes(1));
    expect(saveDraft.mock.calls[0][0]).toMatchObject({ draftId: "d1", subject: "Your rates", body: "I saw your pricing.\nOld line.", base: { subject: "Rates" } });
  });
});
