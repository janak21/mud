import { expect, test } from "vitest";
import { commandList, companyHref, matchCommands, searchTerm } from "@/lib/commands";

const campaigns = [{ campaign_id: "spring-launch", name: "Spring launch campaign" }, { campaign_id: "nameless", name: null }];

test("campaigns come first and open their workbook; a campaign with no name shows its id", () => {
  const list = commandList(campaigns, "editor");
  expect(list[0]).toEqual({ group: "Campaigns", label: "Spring launch campaign", href: "/c/spring-launch/companies" });
  expect(list[1].label).toBe("nameless");
});

test("Team and Integrations are for Owners only", () => {
  const labels = (role: string) => commandList([], role).map((c) => c.label);
  expect(labels("editor")).not.toContain("Team");
  expect(labels("owner")).toEqual(expect.arrayContaining(["Team", "Integrations"]));
});

test("matching ignores case and spaces at the ends; no query shows everything", () => {
  const list = commandList(campaigns, "owner");
  expect(matchCommands(list, "  SPRIN ").map((c) => c.label)).toEqual(["Spring launch campaign"]);
  expect(matchCommands(list, "")).toEqual(list);
  expect(matchCommands(list, "zzz")).toEqual([]);
});

test("a search term keeps names and domains, and drops what the database filter would read as syntax", () => {
  expect(searchTerm("  Acme.io ")).toBe("Acme.io");
  expect(searchTerm("Zoë Labs")).toBe("Zoë Labs");
  expect(searchTerm("a,name.eq.b)")).toBe("aname.eq.b");
  expect(searchTerm("x".repeat(200))).toHaveLength(80);
});

test("a company stays in the campaign being read when it belongs to it, and opens in the CRM otherwise", () => {
  expect(companyHref("x", ["spring-launch"], "/c/spring-launch/contacts")).toBe("/c/spring-launch/companies?panel=x");
  expect(companyHref("x", ["other"], "/c/spring-launch/companies")).toBe("/crm/companies?panel=x");
  expect(companyHref("x", ["spring-launch"], "/pains")).toBe("/crm/companies?panel=x");
});
