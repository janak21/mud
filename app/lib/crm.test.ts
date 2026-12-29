import { describe, expect, it } from "vitest";
import { crmCompanies, crmPeople, type RawPerson } from "@/lib/crm";

const names = new Map([["q3", "Q3 spring-launchs"], ["q4", "Q4 migrations"]]);
const person = (p: Partial<RawPerson> & { contact_id: string; campaign_id: string; created_at: string }): RawPerson => ({
  company_id: "acme", full_name: "Ana Diaz", title: null, persona: null, email: null, email_status: null, linkedin_url: null,
  companies: { domain: "acme.io", name: "Acme" }, ...p,
});

describe("crmPeople", () => {
  it("merges one person across campaigns by LinkedIn, newest copy first, older copies fill gaps", () => {
    const rows = crmPeople([
      person({ contact_id: "k1", campaign_id: "q3", created_at: "2026-09-01", email: "ana@acme.io", email_status: "valid",
        linkedin_url: "https://www.linkedin.com/in/Ana-Diaz/", title: "CTO" }),
      person({ contact_id: "k2", campaign_id: "q4", created_at: "2026-10-01", linkedin_url: "linkedin.com/in/ana-diaz" }),
      person({ contact_id: "k3", campaign_id: "q4", created_at: "2026-10-02", full_name: "Bo Li", email: "bo@acme.io" }),
    ], names);
    expect(rows.map((r) => r.name)).toEqual(["Bo Li", "Ana Diaz"]);
    const ana = rows[1];
    expect(ana).toMatchObject({ contactId: "k2", campaign: "q4", title: "CTO", email: "ana@acme.io", emailStatus: "valid",
      campaignNames: "Q4 migrations, Q3 spring-launchs" });
  });
});

describe("crmCompanies", () => {
  it("one row per company: newest campaign's status and tier, distinct people across campaigns", () => {
    const co = { domain: "acme.io", name: "Acme", hq_country: "US" };
    const rows = crmCompanies(
      [{ company_id: "acme", campaign_id: "q3", status: "SENT", created_at: "2026-09-01", companies: co },
       { company_id: "acme", campaign_id: "q4", status: "DRAFTED", created_at: "2026-10-01", companies: co }],
      [{ company_id: "acme", campaign_id: "q3", tier: "A" }, { company_id: "acme", campaign_id: "q4", tier: "B" }],
      [person({ contact_id: "k1", campaign_id: "q3", created_at: "x", email: "ana@acme.io" }),
       person({ contact_id: "k2", campaign_id: "q4", created_at: "x", email: "ANA@acme.io " }),
       person({ contact_id: "k3", campaign_id: "q4", created_at: "x", email: "bo@acme.io" })],
      names,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ campaign: "q4", status: "DRAFTED", tier: "B", people: 2, campaignNames: "Q4 migrations, Q3 spring-launchs" });
  });
});
