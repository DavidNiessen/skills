---
name: security-audit
description: Run a deep security audit of a codebase and report verified findings classified by severity (Critical, High, Medium, Low, Info), each with the file and line, a concrete exploit scenario, its preconditions and a fix. Builds a threat model from the code and its security docs, maps the attack surface, reviews it domain by domain (in parallel where subagents are available), proves or drops every finding, then hunts for variants of each confirmed bug. Covers web, desktop (Tauri, Electron), mobile, native and Rust code, crypto and key handling, sync and replication, AI agent tools, shell and git integration, dependencies and CI/CD release pipelines. Use when someone asks for a security audit, security review, pentest-style code review, threat model or vulnerability assessment of a repository, or asks "is this secure?". Reports first; fixes only when asked. Not for reviewing a single diff (use a PR security review) or for attacking systems the user does not own.
metadata:
  display-name: Security audit
---

# Security audit

Find the vulnerabilities that matter in this codebase, prove them, and rank them. A finding is only reported when you can name the attacker, what they control, the path through the code and what they gain. A long list of guesses is worse than a short list of facts: every unverified finding costs the reader the time you saved.

Work in this order. Do not skip ahead to grepping for `eval`: the threat model decides what counts as a bug.

## 0. Rules of engagement

- **Read, don't run.** Building or running an untrusted repository runs its code (`build.rs`, `postinstall`, `setup.py`, git hooks, test fixtures). Only run the project's tests or builds when the user owns it and asked for it, or inside a sandbox. Never send code, secrets or findings to outside services.
- **Stay in scope.** Audit the repository you were given. Do not probe live hosts, production endpoints or third-party services. A proof of concept is a unit test, a local script or a crafted input file, never an attack on a real system.
- **Secrets you find** (keys, tokens in history or fixtures) are findings: report where they are, never copy the value into the report.
- **Report before fixing.** The deliverable is the report. Change code only when the user asks, then follow section 8.

## 1. Model the system

Read before you hunt:

1. **What it is and who uses it:** README, architecture docs, manifests, entry points (`main`, `bin/`, `cmd/`, app shells, server routes, CLI parsers, mobile activities).
2. **What the project already promises:** `SECURITY.md`, `docs/security/`, threat model pages, ADRs, comments that say "never", "must not", "trusted", "untrusted". These promises are your strongest leads: a broken promise is a bug by the project's own standard.
3. **Assets:** what an attacker wants. Credentials, private keys, vault contents, session tokens, user files, the ability to run commands, the signing key, the release pipeline, other users' data.
4. **Actors and what each controls:** remote server or peer, malicious website or link, other local user, compromised UI or renderer, malicious repository or file the user opens, a dependency, a pull request author, a paired device, an AI agent following injected instructions.
5. **Trust boundaries:** every place data crosses from one actor's control to another's. IPC between UI and core, network protocol parsers, file and archive parsers, URL and deep-link handlers, plugin and extension APIs, sync/replication, CI inputs (PR titles, branch names, artifacts), environment variables, shells the app types into.

Write the model down in a few lines (assets, actors, boundaries). Every finding in the report must point back to it.

Run `scripts/recon.sh` from the skill folder for a fast inventory (languages, manifests, lockfiles, CI workflows, security docs, hotspot greps, any locally installed scanners). It is read-only and runs no project code.

## 2. Map the attack surface

For each boundary, list the concrete entry points with file and line: every IPC command, route, message handler, parser, file format, URL scheme, spawned process, workflow trigger. This list is the audit's coverage map; an entry point not on it was not audited.

Rank entry points by **reachability × impact**: reachable by a remote unauthenticated actor and touching a crown-jewel asset first; local-only, already-privileged paths last.

## 3. Review domain by domain

Split the surface into domains and review each one against the checklists in `references/checklists.md`. Pick the sections that apply; skip the rest.

**Parallel review.** When you can start subagents, give each domain to its own reviewer with a narrow brief: the threat model from step 1, the entry points of its domain, the checklist section, and the required output (file:line, attacker, preconditions, exploit path, impact, confidence). Ask for findings, not summaries. Do not hand reviewers your suspicions as conclusions; ask them to look. Without subagents, do the domains one after another, highest-ranked first.

Review habits that find real bugs:

- **Follow the data, not the function names.** Trace attacker-controlled input from where it enters to every sink, across files and languages (UI → IPC → core → shell).
- **Read the error paths.** `catch`, `unwrap_or_default`, `?` on a lookup, `except: pass`. Code that treats "could not check" as "allowed" fails open.
- **Read what the user sees.** Approval and confirmation dialogs are security controls. Check what they show versus what will run: truncation, padding with spaces or blank lines, bidi and zero-width characters, focus and click-through timing, a grant scope wider than the text says.
- **Diff the twins.** Two code paths doing the same job (sync vs. local write, Windows vs. Unix, bash vs. PowerShell, create vs. update) often enforce different rules. The weaker twin is the bug.
- **Question every "same as".** Device-local vs. synced, masked vs. raw, approved vs. executed, the checked path vs. the opened path: a check on one and use of the other is a TOCTOU or oracle.

## 4. Verify every finding

Before a finding enters the report, try to kill it:

1. **Reachability:** can the named actor actually reach this code with the input they control? Check callers, feature flags, platform `cfg`s, authentication, and validation that happens earlier.
2. **Mitigations elsewhere:** sandboxing, CSP, capability scopes, OS permissions, a second check downstream. If one blocks it fully, it is not a finding (note it as Info if the defence is fragile).
3. **Proof:** write the smallest proof the environment allows: a failing unit test, a crafted file, a local script, a step-by-step trace with line numbers. A finding that cannot be shown is at most "plausible" and must say so.
4. **Impact in this project:** an injection into a tool that already runs as the user is weaker than the same bug crossing a boundary. Rate against the model, not against the bug class.

Label each survivor **Confirmed** (proven or traced end to end) or **Plausible** (path exists, one step unproven, and say which). Drop the rest.

## 5. Hunt variants

For each confirmed bug, search the whole repository for the same mistake: the same API, the same pattern, the twin code path, the other shells or platforms, the other entity types. One confirmed bug class usually has siblings; report them as separate findings or as one finding with every location.

## 6. Check the supply chain and pipeline

- **Dependencies:** run the ecosystem's advisory scanner if installed (`cargo audit`/`cargo deny`, `npm audit`/`pnpm audit`, `pip-audit`, `govulncheck`, `osv-scanner`). For each advisory, check whether the vulnerable code is reachable from this project and whether a fixed version is a compatible update; say both.
- **CI/CD:** read every workflow. See the CI section of `references/checklists.md`: untrusted input in `run:` lines, `pull_request_target` with checkout of PR code, unpinned third-party actions, over-broad `permissions`, secrets available to forks, release jobs that can run from any branch or tag, caches shared with untrusted runs.
- **Release integrity:** who can cut a release, what signs it, what verifies downloads and updates.

## 7. Report

Use the format in `references/report.md`:

- One line on scope and method, then the threat model in a few lines.
- Findings grouped by severity, most severe first, each with: ID, title, location (`path:line`), actor and preconditions, exploit scenario, impact, confidence (Confirmed/Plausible), fix (concrete, smallest change that closes it), and effort (cheap / moderate / large).
- Counts per severity at the top, and a short "what is done well" section: it tells the reader which defences to keep.
- What was not covered (platforms not built, code not read, tools not available).

Severity follows the rubric in `references/report.md`: impact on the assets in the model, adjusted by preconditions. Do not inflate: a Critical needs a realistic attacker and a crown-jewel asset without user interaction beyond normal use.

End by asking which findings to fix (for example "all High and Medium, and the cheap Lows").

## 8. Fixing (only when asked)

- Make a plan with one item per finding, highest severity first, and keep it updated.
- One finding per commit, with the project's commit convention. Each fix gets a regression test that fails before and passes after (the proof from step 4 is usually that test).
- Fix the class, not the instance: apply the fix to every variant from step 5.
- Prefer failing closed, narrowing scopes and moving checks to the trusted side of the boundary over adding UI warnings.
- Update the project's security docs where a promise changed or a new one is made.
- Run the project's full lint, type and test suites before handing back; report anything you could not run.
- Note residual risks honestly in the pull request.
