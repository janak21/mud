export { cn } from "cn"

// "2026-10-09T…" -> "Oct 9, 2026", in UTC so the server and the browser print the same day.
export const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })
