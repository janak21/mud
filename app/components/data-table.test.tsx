// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cancelEditOnEscape, panelStepKey } from "@/components/data-table";

vi.mock("next/navigation", () => ({ useRouter: () => ({}), useSearchParams: () => new URLSearchParams(), usePathname: () => "/" }));
vi.mock("@/app/(app)/view-actions", () => ({ saveViewAction: vi.fn(), updateViewAction: vi.fn(), deleteViewAction: vi.fn() }));

// The open panel's dialog listens on document capture, so the table has to take Esc before that.
const dialog = vi.fn();
let stop = () => {};
function listen(editing: boolean) {
  const api = { getEditingCells: () => (editing ? [{}] : []), stopEditing: vi.fn() } as unknown as Parameters<typeof cancelEditOnEscape>[0];
  const onKey = cancelEditOnEscape(api);
  window.addEventListener("keydown", onKey, { capture: true });
  document.addEventListener("keydown", dialog, { capture: true });
  stop = () => {
    window.removeEventListener("keydown", onKey, { capture: true });
    document.removeEventListener("keydown", dialog, { capture: true });
  };
  return api;
}
const press = (key: string) => document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
afterEach(() => { stop(); dialog.mockClear(); });

it("Esc while editing cancels the edit and never reaches the panel", () => {
  const api = listen(true);
  press("Escape");
  expect(api.stopEditing).toHaveBeenCalledWith(true); // true = cancel, so nothing is saved
  expect(dialog).not.toHaveBeenCalled();
});

it("Esc with no editor open still reaches the panel", () => {
  const api = listen(false);
  press("Escape");
  expect(api.stopEditing).not.toHaveBeenCalled();
  expect(dialog).toHaveBeenCalledOnce();
});

it("other keys pass through an open editor", () => {
  const api = listen(true);
  press("a");
  expect(api.stopEditing).not.toHaveBeenCalled();
  expect(dialog).toHaveBeenCalledOnce();
});

it("J and K never start an edit while the panel is open; everything else reaches the grid", () => {
  const taken = (key: string, editing = false, mods: KeyboardEventInit = {}) => panelStepKey({ editing, event: new KeyboardEvent("keydown", { key, ...mods }) });
  expect(taken("j")).toBe(false); // no panel: J starts an edit as usual
  document.documentElement.dataset.panel = "open";
  expect(taken("j")).toBe(true);
  expect(taken("k")).toBe(true);
  expect(taken("Enter")).toBe(false);
  expect(taken("a")).toBe(false);
  expect(taken("j", true)).toBe(false); // already typing in the editor
  expect(taken("k", false, { metaKey: true })).toBe(false);
  delete document.documentElement.dataset.panel;
});
