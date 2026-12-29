import { describe, expect, it } from "vitest";
import { EditHistory, type CellEdit } from "@/lib/undo";

const edit = (after: string, before: string | null = null): CellEdit => ({ rowId: "r1", field: "title", before, after });

describe("undo", () => {
  it("undoes the newest edit first, redoes in reverse, and a new edit clears redo", () => {
    const h = new EditHistory();
    h.record(edit("A")); h.record(edit("B", "A"));
    expect(h.nextUndo()?.after).toBe("B");
    h.undid();
    expect(h.nextUndo()?.after).toBe("A");
    expect(h.nextRedo()?.after).toBe("B");
    h.redid();
    expect(h.nextUndo()?.after).toBe("B");
    h.undid(); h.record(edit("C", "A"));
    expect(h.nextRedo()).toBeNull();
  });

  it("keeps an entry in place until its save succeeds", () => {
    const h = new EditHistory();
    h.record(edit("A"));
    expect(h.nextUndo()).toEqual(h.nextUndo()); // peeking moves nothing: a failed undo can be tried again
    expect(h.nextRedo()).toBeNull();
  });

  it("keeps the last 50 edits", () => {
    const h = new EditHistory();
    for (let i = 0; i < 60; i++) h.record(edit(String(i)));
    let n = 0;
    while (h.nextUndo()) { h.undid(); n++; }
    expect(n).toBe(50);
  });
});
