import { expect, test } from "vitest";
import { eachRow, tally } from "@/lib/bulk";

test("tally says how many changed and why the rest were skipped", () => {
  expect(tally("Changed", 1, [])).toEqual({ ok: "Changed 1 row." });
  expect(tally("Changed", 3, ["Locked.", "Locked."])).toEqual({ ok: "Changed 3 rows. 2 skipped: Locked." });
  expect(tally("Changed", 0, ["Locked.", "Only an Owner can do this."])).toEqual({ error: "Locked. Only an Owner can do this." });
});

test("eachRow keeps going past a refusal or a thrown call", async () => {
  const r = await eachRow([1, 2, 3, 4], async (n) => {
    if (n === 2) return { error: "no" };
    if (n === 3) throw new Error("network");
    return {};
  });
  expect(r).toEqual({ done: 2, errors: ["no", "Could not reach the app."] });
});
