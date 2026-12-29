# Domain terms

The words the code, configs and agents use. Pipeline rules live in `CLAUDE.md`, and each client's own rules in `clients/<name>/CLAUDE.md`; this file only fixes meanings.

- **Client**: A business Mud runs campaigns for. One private repo cloned into `clients/<name>/`, one database (stamped with its product), one deployed app. Campaign slugs are unique across clients.
- **Company**: one target business, keyed by its normalised domain (`companies`).
- **Stage**: one step of the pipeline (intake, scrape, pass_a, validate, pass_b, draft, handoff, contacts, outcomes).
- **Status**: where a Company is in a campaign (`campaign_companies.status`). Each Stage ends in a success or failure Status. **EXCLUDED** is the owner's decision and belongs to no Stage.
- **Stage transition**: a Status change made by a Stage. Allowed only from the Status before that Stage, or from the Stage's own result on a re-run (`advance` in `scripts/engine.py`).
- **Snapshot**: one fetched source for a Company (a page, a provider response), with provider, cost and ok.
- **Evidence**: a verbatim quote from a Snapshot that shows one Signal of one Pain. Counts only when **validated** (found again by code).
- **Pain / Signal**: a problem from `pain_library.yaml` and the observable signs of it, each strong (2 points) or weak (1).
- **Diagnosis**: the one Pain chosen for a Company, its score and **Tier** (A, B, or C for a fork email with no Pain asserted). Score and Tier come from validated Evidence; the Pass B agent chooses only the Pain.
- **Top pains**: the Pains a Diagnosis may choose: top score, then top severity. Specificity, the last tie-break, is the agent's judgement.
- **Proof**: a line from `proof_bank.yaml`, used word for word.
- **Draft**: one step of the sequence. A Company Draft has no Contact; each Contact gets a copy.
- **Contact**: a person at a Company with a verified email at that Company's domain and a leader's title.
- **Contact roster**: the Contacts a Company gets in a campaign (`contacts_per_company`). Built by `build_roster`.
- **Kept Contact**: a Contact stored earlier that still counts; a re-run keeps it and its Drafts.
- **Held Contact**: a person whose email came back catch-all or unknown; stored for the owner, no Drafts.
- **People source**: a provider that lists people at a Company (Exa, DropLeads, LeadsForge, QuickEnrich, Apollo). It only reports; the roster decides who counts.
- **Removed Contact**: a Contact the team removed, with a reason. It stays stored, leaves the table and the export, and the roster never adds that person back.
- **Suggestion**: the engine's new text for a Draft that a person edited or approved. The Owner accepts or rejects it; it never replaces the Draft by itself.
- **Flag**: a note from the GTM team on a company, Contact or Draft, for Claude Code to act on (`engine.py flags`).
- **Blocking QA error**: a banned customer, a changed proof line, or a proof not approved for the campaign. It stops approval and export; every other QA error only warns.
- **Export batch**: one export (who, when, which Contacts, the exact values written, who was left out and why).
- **Locked contact**: a Contact that was exported; no edit or approval until an Owner unlocks it, which also clears the approval.
