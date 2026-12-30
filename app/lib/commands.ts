// What the command palette can open. Pure, so the matching is tested without a browser.
export type Command = { group: string; label: string; detail?: string; href: string };

export function commandList(campaigns: { campaign_id: string; name: string | null }[], role: string): Command[] {
  const go = (label: string, href: string): Command => ({ group: "Go to", label, href });
  return [
    ...campaigns.map((c) => ({ group: "Campaigns", label: c.name || c.campaign_id, href: `/c/${c.campaign_id}/companies` })),
    go("Home", "/"), go("Companies", "/crm/companies"), go("People", "/crm/people"), go("Analytics", "/analytics"),
    go("Campaigns", "/campaigns"), go("Pain library", "/pains"), go("Knowledge", "/knowledge"), go("Cost", "/cost"), go("Runs", "/runs"), go("Errors", "/errors"),
    ...(role === "owner" ? [go("Team", "/users"), go("Integrations", "/integrations")] : []),
  ];
}

// A company opens inside the campaign being read when it belongs to it, so a search does not drop the reader out of the review.
export function companyHref(id: string, campaigns: string[], path: string) {
  const current = path.match(/^\/c\/([^/]+)/)?.[1];
  return current && campaigns.includes(current) ? `/c/${current}/companies?panel=${id}` : `/crm/companies?panel=${id}`;
}

export const matchCommands = (list: Command[], query: string) => {
  const q = query.trim().toLowerCase();
  return q ? list.filter((c) => c.label.toLowerCase().includes(q)) : list;
};

// Only letters, numbers, spaces, dots and hyphens reach the database filter, whose syntax gives commas and brackets a meaning.
export const searchTerm = (query: string) => query.replace(/[^\p{L}\p{N} .-]/gu, "").trim().slice(0, 80);
