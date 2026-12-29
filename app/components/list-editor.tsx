"use client";
import { useEffect, useRef, useState } from "react";
import type { CustomCellEditorProps } from "ag-grid-react";
import { CheckIcon } from "@/components/icons";
import { cn } from "@/lib/utils";

// A dropdown cell's editor: the list is open as soon as the cell is clicked. Click a value, or move with the arrow keys
// and press Enter, to save it; Esc closes without a change. Values show as the column's tag when it has one
// (dropdown's `render`), else through its valueFormatter.
export function ListEditor(props: CustomCellEditorProps & { values: string[]; render?: (v: string | null) => React.ReactNode }) {
  const { values, value, onValueChange, stopEditing, formatValue, render } = props;
  const [at, setAt] = useState(Math.max(0, values.indexOf(value ?? "")));
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => { list.current?.focus(); }, []);
  useEffect(() => { list.current?.children[at]?.scrollIntoView({ block: "nearest" }); }, [at]);
  const move = (to: number) => { const i = (to + values.length) % values.length; setAt(i); onValueChange(values[i]); };
  const pick = (v: string) => { onValueChange(v); requestAnimationFrame(() => stopEditing()); };
  return (
    <ul ref={list} role="listbox" tabIndex={-1} aria-activedescendant={`opt-${at}`}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); e.stopPropagation(); move(at + 1); }
          if (e.key === "ArrowUp") { e.preventDefault(); e.stopPropagation(); move(at - 1); }
        }}
        className="max-h-72 min-w-48 overflow-y-auto rounded-xl bg-popover p-1 text-sm shadow-5 outline-none">
      {values.map((v, i) => {
        const label = String(formatValue(v) ?? v) || "None";
        return (
          <li key={v} id={`opt-${i}`} role="option" aria-selected={v === value} onMouseEnter={() => setAt(i)} onMouseDown={(e) => { e.preventDefault(); pick(v); }}
              className={cn("flex h-8 cursor-default items-center gap-2 rounded-lg px-2", i === at && "bg-active", !v && "text-muted-foreground")}>
            <span className="flex min-w-0 flex-1 truncate">{render ? render(v) : label}</span>
            {v === value ? <CheckIcon className="size-3.5 text-muted-foreground" /> : null}
          </li>
        );
      })}
    </ul>
  );
}
