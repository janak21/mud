// A table's saved cell edits, for Ctrl/Cmd+Z and redo. An entry moves between the lists only once its save succeeds,
// so a failed undo leaves it where it was. Pure.
export type CellEdit = { rowId: string; field: string; before: string | null; after: string };

const LIMIT = 50;

export class EditHistory {
  private done: CellEdit[] = [];
  private undone: CellEdit[] = [];
  // a new edit ends the redo trail, as in any editor
  record(e: CellEdit) { this.done.push(e); if (this.done.length > LIMIT) this.done.shift(); this.undone = []; }
  nextUndo(): CellEdit | null { return this.done.at(-1) ?? null; }
  nextRedo(): CellEdit | null { return this.undone.at(-1) ?? null; }
  undid() { const e = this.done.pop(); if (e) this.undone.push(e); }
  redid() { const e = this.undone.pop(); if (e) this.done.push(e); }
}
