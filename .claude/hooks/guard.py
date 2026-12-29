"""PreToolUse guard. Reads the hook payload on stdin and prints a permission decision.

- Asks before any Clay tool, and before any Instantly or OutFlo tool that is not read-only.
- Asks before a curl that writes to the Instantly, OutFlo or Clay APIs.
- Denies reading or printing .env and API keys.
Prints nothing (no decision) for everything else.

Self-test: python3 .claude/hooks/guard.py --test
"""
import json
import re
import sys

READ_WORDS = {"list", "get", "count", "search", "analytics", "status", "stats", "overview", "preview", "info", "options", "sources", "recipes", "types"}
WRITE_WORDS = {"activate", "create", "add", "update", "delete", "send", "reply", "launch", "resume", "pause", "move", "merge", "enable",
               "disable", "forward", "schedule", "publish", "commit", "bulk", "assign", "mark", "apply", "remove", "exclude", "star",
               "archive", "duplicate", "rename", "toggle", "run", "enrich", "enrichment", "verify", "test", "solve", "resend", "connect",
               "save", "decide", "request", "restore", "reposition", "associate", "scrape", "cancel", "manage", "rebase", "reset"}
SENDERS = re.compile(r"^mcp__.*(Instantly|OutFlo)", re.I)
CLAY = re.compile(r"^mcp__.*Clay", re.I)
WRITE_API = re.compile(r"(api\.instantly\.ai|api\.outflo\.io|api\.clay\.com)")
WRITE_METHOD = re.compile(r"(-X\s*(POST|PUT|PATCH|DELETE)|--request\s+(POST|PUT|PATCH|DELETE)|\s(-d|--data\S*)\s)")
# .env and .env.<anything> as a whole word, except .env.example
DOTENV = re.compile(r"(^|[\s'\"=/;|&(])\.env(\.(?!example\b)[\w-]+)?(?![\w.])")
READERS = re.compile(r"\b(cat|head|tail|less|more|bat|grep|rg|awk|sed|strings|xxd|od|base64|cp|scp|curl)\b")
PRINT_KEY = re.compile(r"\bprintenv\b|(^|[;&|]\s*)env\s*($|[;&|])|echo[^\n]*\$\{?\w*(KEY|TOKEN|SECRET|PASSWORD)", re.I)
KEYS_CMD = re.compile(r"supabase\s+projects\s+api-keys")


def decide(payload):
    tool = payload.get("tool_name", "")
    inp = payload.get("tool_input") or {}
    if CLAY.search(tool):
        return "ask", "Clay call: the Clay connector may be a different client's workspace and can spend credits. Approve only if the user asked for it."
    words = set(re.split(r"[_\-]+", tool.split("__")[-1].lower()))
    if SENDERS.search(tool) and (words & WRITE_WORDS or not words & READ_WORDS):
        return "ask", "Instantly or OutFlo write (send, launch, add leads, change). Nothing goes out without explicit approval in chat."
    if tool == "Read" and re.search(r"(^|/)\.env(\.(?!example$)[\w-]+)?$", inp.get("file_path", "")):
        return "deny", "Never read .env into the conversation. Scripts load it themselves."
    if tool == "Bash":
        cmd = inp.get("command", "")
        if DOTENV.search(cmd) and READERS.search(cmd):
            return "deny", "This command would print .env. Scripts load .env themselves; never show keys."
        if PRINT_KEY.search(cmd):
            return "deny", "This command would print environment variables or keys."
        if KEYS_CMD.search(cmd) and not re.search(r"[>|]", cmd):
            return "deny", "supabase projects api-keys prints keys. Pipe it into .env instead of the terminal."
        if WRITE_API.search(cmd) and WRITE_METHOD.search(cmd):
            return "ask", "This curl writes to Instantly, OutFlo or Clay. Nothing goes out without explicit approval in chat."
    return None, None


def test():
    cases = [
        ({"tool_name": "mcp__claude_ai_Clay__search-companies"}, "ask"),
        ({"tool_name": "mcp__claude_ai_Instantly_MCP__activate_campaign"}, "ask"),
        ({"tool_name": "mcp__claude_ai_Instantly_MCP__add_leads_to_campaign_or_list_bulk"}, "ask"),
        ({"tool_name": "mcp__claude_ai_Instantly_MCP__list_campaigns"}, None),
        ({"tool_name": "mcp__claude_ai_Instantly_MCP__get_campaign_analytics"}, None),
        ({"tool_name": "mcp__claude_ai_OutFlo__outflo_launch_campaign"}, "ask"),
        ({"tool_name": "mcp__claude_ai_OutFlo__outflo_list_campaigns"}, None),
        ({"tool_name": "mcp__claude_ai_Instantly_MCP__company_list_create"}, "ask"),
        ({"tool_name": "mcp__claude_ai_Instantly_MCP__leads_update_interest_status"}, "ask"),
        ({"tool_name": "mcp__claude_ai_Instantly_MCP__verify_email"}, "ask"),
        ({"tool_name": "mcp__claude_ai_Instantly_MCP__campaigns_sending_status"}, None),
        ({"tool_name": "mcp__claude_ai_Instantly_MCP__enrichment_count"}, "ask"),
        ({"tool_name": "Read", "tool_input": {"file_path": "/x/.env"}}, "deny"),
        ({"tool_name": "Read", "tool_input": {"file_path": "/x/.env.example"}}, None),
        ({"tool_name": "Bash", "tool_input": {"command": "cat .env"}}, "deny"),
        ({"tool_name": "Bash", "tool_input": {"command": "grep KEY ./.env"}}, "deny"),
        ({"tool_name": "Bash", "tool_input": {"command": "cat .env.example"}}, None),
        ({"tool_name": "Bash", "tool_input": {"command": "printenv"}}, "deny"),
        ({"tool_name": "Bash", "tool_input": {"command": "echo $TREG_API_KEY"}}, "deny"),
        ({"tool_name": "Bash", "tool_input": {"command": "supabase projects api-keys --project-ref x"}}, "deny"),
        ({"tool_name": "Bash", "tool_input": {"command": "curl -X POST https://api.instantly.ai/api/v2/campaigns/1/activate"}}, "ask"),
        ({"tool_name": "Bash", "tool_input": {"command": "curl -s https://api.instantly.ai/api/v2/campaigns"}}, None),
        ({"tool_name": "Bash", "tool_input": {"command": "python3 scripts/engine.py qa --campaign x"}}, None),
        ({"tool_name": "Read", "tool_input": {"file_path": "/x/clients/acme/.env"}}, "deny"),
        ({"tool_name": "Read", "tool_input": {"file_path": "/x/clients/acme/.env.app"}}, "deny"),
        ({"tool_name": "Read", "tool_input": {"file_path": "/x/app/.env.local"}}, "deny"),
        ({"tool_name": "Bash", "tool_input": {"command": "cat clients/acme/.env"}}, "deny"),
        ({"tool_name": "Bash", "tool_input": {"command": "head clients/acme/.env.app"}}, "deny"),
        ({"tool_name": "Bash", "tool_input": {"command": "cp clients/acme/.env.app app/.env.local"}}, "deny"),
        ({"tool_name": "Bash", "tool_input": {"command": "cat clients/acme/.env.example"}}, None),
        ({"tool_name": "Bash", "tool_input": {"command": "python3 scripts/client.py list"}}, None),
    ]
    for payload, want in cases:
        got = decide(payload)[0]
        assert got == want, (payload, got, want)
    print(f"guard self-test: {len(cases)} cases pass")


if __name__ == "__main__":
    if "--test" in sys.argv:
        test()
        sys.exit(0)
    decision, reason = decide(json.load(sys.stdin))
    if decision:
        print(json.dumps({"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": decision,
                                                 "permissionDecisionReason": reason}}))
