# Report format and severity rubric

## Severity

Rate the impact on the assets in the threat model, then adjust for the preconditions an attacker needs. When in doubt between two levels, pick the lower one and say why it might be higher.

| Severity | Meaning | Typical examples |
| --- | --- | --- |
| **Critical** | A realistic attacker gets a crown-jewel asset or code execution with no unusual preconditions and no user action beyond normal use. Fix before the next release. | Unauthenticated remote code execution; signing key or all users' secrets readable; authentication bypass on a public service; malicious update accepted by the updater. |
| **High** | Serious impact with one realistic precondition (the user opens a crafted file, connects to a malicious server, a renderer is compromised), or full impact on a narrower asset. | Command execution from a malicious repository or file; secrets leaked across a trust boundary the project promises; approval UI that can be clicked through; release pipeline runnable from an unreviewed branch. |
| **Medium** | Real weakness with limited impact or several preconditions; or a defence-in-depth layer the project relies on that does not hold. | Injection needing a compromised component plus user action; fail-open on an error path; race that undoes a lock; oracle that leaks a bit per attempt; quoting bug in one shell. |
| **Low** | Hardening gaps, unlikely conditions, small leaks, resource exhaustion by an already-trusted peer. | Missing file mode on a temporary file; unbounded buffer from an authenticated server; integer truncation in a display path; backups not excluded on mobile. |
| **Info** | No vulnerability today, but worth knowing: fragile defences, missing tests for a security property, documentation that promises more than the code. | A check that only holds because of a caller's validation; an unreachable advisory in a dependency. |

Preconditions that lower severity: the attacker must already be authenticated or local; the user must take an unusual action; a non-default setting is needed; a separate compromise is needed first.

Preconditions that do not lower it: "the user connects to a server" (that is the product's purpose), "the user opens a file" for an app that opens files, "the dependency is popular".

## Finding template

```markdown
### H2. Approval dialog can be clicked through

- **Location:** `src/features/agents/AgentApprovals.tsx:88`
- **Attacker:** an AI agent following injected instructions (prompt injection from command output)
- **Preconditions:** the user is typing or double-clicking when a request arrives
- **Scenario:** the agent issues a destructive request timed with user activity; focus lands on **Allow**, so the next Enter or click approves it.
- **Impact:** a destructive command runs on a production host without the user reading it.
- **Confidence:** Confirmed (e2e test reproduces focus on Allow)
- **Fix:** focus **Deny** by default and enable the Allow buttons only after a short delay per request.
- **Effort:** cheap
```

## Report template

```markdown
# Security audit: <project> (<commit>)

**Scope:** <what was read, what was run>. **Method:** threat model → attack surface → domain review → verification → variant hunt.

**Findings:** Critical 0 · High 3 · Medium 12 · Low 22 · Info 11

## Threat model
- Assets: …
- Actors: …
- Boundaries: …

## Critical
## High
## Medium
## Low
## Info

## Done well
- …

## Not covered
- …

## Suggested order
1. … (cheap, High)
```
