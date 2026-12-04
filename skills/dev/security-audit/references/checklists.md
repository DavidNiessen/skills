# Checklists by domain

Use the sections that match the attack surface. Each item is a question to answer with code, not a box to tick. When the answer is "it depends", trace it.

## Contents

1. Trust boundaries and IPC (desktop, Tauri, Electron, browser extensions)
2. Web applications and APIs
3. Authentication, sessions and secrets at rest
4. Cryptography and key handling
5. Input parsing, files and paths
6. Processes, shells and terminals
7. Git, repositories and developer tooling
8. Network protocols, SSH and remote peers
9. Sync, replication and multi-device
10. AI agents and tool use
11. Native code, Rust and memory safety
12. Mobile (Android, iOS)
13. Concurrency, state and resource limits
14. Dependencies
15. CI/CD and releases
16. Privacy and logging

## 1. Trust boundaries and IPC

- Which side is trusted? If the UI/renderer is treated as possibly compromised, list every command it can call and what each one hands back. Secrets, keys and tokens must never cross to the untrusted side, not even "only for display".
- Does every command validate its arguments on the trusted side (ids, paths, names, sizes), or does it trust the UI's validation?
- Can the UI write data the core later trusts as its own (reserved settings names, routing tables, allowlists, consent records)? Reserve those names in the core.
- Can the UI change *where* a secret is sent (host address, proxy, identity binding) without the secret's owner confirming in a dialog the UI cannot draw or answer?
- Confirmation dialogs: native (OS) or drawn by the untrusted UI? Do they show the exact action (full command, full path, destination), escape control/bidi/zero-width characters, and limit length so nothing hides below the fold?
- Tauri: capabilities per window, `scope` on fs/shell/http/opener plugins, isolation pattern, CSP, `dangerousRemoteDomainIpcAccess`. Electron: `contextIsolation`, `nodeIntegration`, `sandbox`, preload exposure, `webSecurity`, `shell.openExternal` arguments.
- Deep links and custom URL schemes: who can trigger them, what they do without confirmation.
- Navigation and new windows: can the webview navigate to remote content that inherits IPC?

## 2. Web applications and APIs

- Injection: SQL/NoSQL/LDAP/template/command, with user input concatenated anywhere, including ORDER BY, column names, raw fragments.
- XSS: `innerHTML`, `dangerouslySetInnerHTML`, `v-html`, markdown renderers, SVG uploads, error pages echoing input; CSP present and strict?
- Authorization on every object access (IDOR), not only on routes; mass assignment of role/owner fields; tenant isolation in queries.
- CSRF on state-changing requests; CORS with credentials and reflected origins; `SameSite` cookies.
- SSRF: user-supplied URLs fetched server-side, redirects followed, internal IPs and metadata endpoints (169.254.169.254) blocked after DNS resolution.
- File uploads: content-type trust, path in the stored name, served from the app origin, size limits.
- Open redirects, host header trust, cache poisoning, request smuggling behind proxies.
- Rate limits on login, reset, OTP and expensive endpoints.

## 3. Authentication, sessions and secrets at rest

- Password storage: memory-hard KDF (Argon2id, scrypt) with sane parameters; parameters stored with the hash; upgrade path.
- Session tokens: random, long, compared in constant time, rotated on privilege change, revoked on logout and lock.
- Unlock flows: every method that "proves" the user (PIN, biometrics, device key store, recovery codes) actually asks the user. A method that unlocks silently (auto-unlock, key store without a prompt) must not count as proof for sensitive changes.
- Attempt limits: kept across restarts and alternative unlock paths (an auto-unlock must not reset the PIN counter).
- Lock really locks: keys dropped, caches cleared (picked files, decrypted documents, completion state), grants revoked, background jobs that hold the unlocked state cannot undo a lock.
- Secrets in memory zeroized where the language allows; never logged; never in crash reports or analytics.
- Recovery and reset paths are as strong as login.

## 4. Cryptography and key handling

- No home-made primitives or modes. AEAD with unique nonces (random 192-bit or counters that never repeat across devices).
- Associated data binds ciphertext to its context (record id, vault id, slot type) so blobs cannot be swapped.
- Key wrapping: each unlock method wraps the same key; removing a method rotates when it revokes access an attacker could keep with an old copy.
- Randomness from the OS CSPRNG. Constant-time comparison for MACs, tokens, PIN hashes.
- Pairing and key exchange: authenticated (PAKE, verified fingerprints), not trust-on-first-use without user verification when the threat model includes a network attacker.
- Signature checks on updates and downloads: verified before use, pinned keys, no downgrade.

## 5. Input parsing, files and paths

- Path traversal: `..`, absolute paths, drive letters, UNC (`\\server\share`), device paths (`\\?\`, `\\.\`, `\??\`), URL-encoded separators, Unicode normalisation.
- Symlinks and TOCTOU: check-then-open on the same path; open with `O_NOFOLLOW`/`O_EXCL`; compare metadata of the opened handle (`same_file`), never re-stat the path.
- Atomic writes: temporary or part files created with restrictive permissions *before* content is written; the original mode applied before rename; failure to apply it stops a write of a private file.
- Archives: zip slip, symlinks inside archives, decompression bombs, file count limits.
- File type decisions by extension: "run" vs. "open" for downloaded files; dotfiles and names that are only an extension (`.desktop`, `.AppImage`, `.lnk`, `.command`).
- Parsers of untrusted formats have size limits, depth limits, and fuzz targets.
- Terminal output that the app turns into links or actions (file links, OSC 8, OSC 7, OSC 52 clipboard) is attacker-controlled when the remote side is.

## 6. Processes, shells and terminals

- Every spawn: argument vector or a shell string? If a shell, every interpolated value quoted for *that* shell (sh, bash, zsh, fish, PowerShell, cmd). PowerShell also treats typographic quotes (`‘ ’ ‚ ‛ “ ” „`) as quotes.
- Leading `-` in arguments (option injection); `--` separators.
- Environment passed to children: secrets, `LD_PRELOAD`, `PATH` from untrusted config.
- Text typed into a terminal (password fill, snippets, bootstrap scripts): what checks that the terminal is at the expected prompt, and can a remote program print a fake prompt to receive it? Confirm in a native dialog naming the host and the running command.
- Shell integration scripts typed into remote shells: nonce-gated, minimal, size-bounded, no `eval` of remote data.
- Snippet/template variables pasted into scripts raw: an approval of the template is not an approval of every value.

## 7. Git, repositories and developer tooling

Opening a repository is running its code unless git is told otherwise. Prompt helpers, file explorers and editors that call git in an untrusted repository need:

- `core.fsmonitor=false`, `core.hooksPath=/dev/null`, `protocol.allow=never`, `diff.external=` (empty), `--no-optional-locks`, `GIT_TERMINAL_PROMPT=0`, `GIT_NO_LAZY_FETCH=1` (partial clones fetch on read otherwise).
- Repo-defined filters (`filter.<name>.clean/smudge/process`) run on `git status`; turn each one off by name or skip commands that apply filters.
- `core.sshCommand`, `core.pager`, `core.editor`, `credential.helper`, `includeIf` from the repo's `.git/config`.
- Language tooling run automatically (LSP servers, formatters, `npm install`, `cargo metadata` with build scripts, `direnv`, `.envrc`, Python virtualenv activation): only after the user trusts the folder.

## 8. Network protocols, SSH and remote peers

- Host key verification: unknown key prompts; changed key refuses; a *lookup error* refuses too (fail closed).
- Agent forwarding, X11 forwarding: opt-in per host, warned.
- Buffers filled by the peer before a handshake or request completes are bounded.
- Integers from the wire (ports, lengths, counts) range-checked before narrowing casts.
- Port forwards bind to loopback unless the user chose otherwise.
- TLS: certificate validation on, no custom verifiers that accept all, hostname checked.
- Proxy credentials and jump-host credentials go only to the host they were saved for.

## 9. Sync, replication and multi-device

- Which records are device-local (sync targets, sync cursors, consent lists, local secrets)? Does the receiving side refuse remote operations for them, even from a peer holding the shared key (or running an older version)?
- Is "local" recorded on the data, or inferred only at write time? Deletes and updates must keep the flag.
- A synced record with the same name as a device-local one must not be read as the device-local one.
- Locks, lock-pending flags and "borrowed" handles during a sync: can a lock requested mid-sync be lost?
- Clock skew limits on remote operations; idempotent replay; integrity of each operation (AEAD with its id as associated data).
- Exports and backups: what they contain, how they are protected, whether importing one can overwrite device-local state.

## 10. AI agents and tool use

Treat tool output (files, command output, web pages) as attacker-controlled: prompt injection is the default, not an edge case.

- Every action that changes something needs approval; read-only scopes exist and are enforced in the core, not by the prompt.
- Approval dialogs show the exact action in full (command, stdin, file content, path, host), with hidden characters escaped and padding collapsed. Size limits on what can be approved are limits on what can be reviewed.
- "Allow for this session" grants: keyed by the narrowest meaningful scope (tool + host is often too wide for templated actions; include the template id and the values). The hint text says exactly what the grant covers.
- Secret masking in what the agent reads: can the agent learn a masked value through another tool (search/replace that only succeeds if the hidden text matches, diff sizes, error messages)? Match against the masked view and return one generic error.
- Agent identity and client names shown to the user are agent-controlled text: escape them.
- Queues of pending approvals are bounded per connection; denials are not retried in a loop.

## 11. Native code, Rust and memory safety

- `unsafe` blocks: invariants documented and upheld; FFI lengths and lifetimes; `from_raw_parts` with attacker-influenced lengths.
- Integer overflow in size calculations (`as` casts, `usize` from `u64`), especially in release builds where overflow wraps.
- `unwrap`/`expect`/indexing on attacker input: denial of service in a long-running process.
- Deserialisation of untrusted data with `serde` into types with unbounded `Vec`/`String`; recursion depth.
- C/C++: buffer sizes, format strings, use-after-free in callbacks, `strcpy`-family functions.

## 12. Mobile

- Android: `allowBackup="false"` and `dataExtractionRules` excluding every domain (Android 12+ ignores `allowBackup` for device-to-device transfer); exported components with permissions; `FileProvider` paths; WebView `setJavaScriptEnabled` plus `addJavascriptInterface`; cleartext traffic.
- iOS: data protection class on files and keychain items (`ThisDeviceOnly` for device-bound secrets), ATS exceptions, URL scheme handlers, pasteboard use.
- Generated platform projects that are not committed (`tauri android init`, `flutter create`): the hardening must be applied by a script in CI, or it silently disappears.

## 13. Concurrency, state and resource limits

- Races between check and use across threads/tasks (lock state, auth state, a vault "borrowed" by a background job).
- Unbounded queues, buffers, caches, maps keyed by attacker data; per-peer limits.
- Timeouts on network waits and on user prompts that hold resources.
- Panics or exceptions in a background task that leave state unlocked or half-written.

## 14. Dependencies

- Run the advisory scanner; for each advisory: reachable or not (does this project call the affected API?), fixed version available, compatible update or a major bump.
- Pinned versions in lockfiles committed; no `*` or git dependencies on moving branches.
- Install scripts (`postinstall`, `build.rs`) of new dependencies reviewed.
- Typosquats and recently transferred packages for new additions.
- The scanner job in CI actually fails the build and is a required check.

## 15. CI/CD and releases

- `pull_request_target`, `workflow_run` and `issue_comment` triggers that check out or run PR code with secrets.
- Untrusted values (`github.event.*.title`, `body`, `head_ref`, branch names, commit messages) expanded inside `run:` scripts: pass them through `env:` instead.
- Third-party actions pinned to a full commit SHA; `permissions:` minimal per job (default `contents: read`).
- `persist-credentials: false` on checkout where the token is not needed later.
- Release workflows: run only from the default branch; tags must point at commits on it; a protected environment with a required reviewer holds the signing secrets; tag rulesets restrict who can create release tags.
- Caches and artifacts written by untrusted runs and read by release runs (cache poisoning).
- Self-hosted runners used by public PRs.

## 16. Privacy and logging

- Secrets, tokens, passwords, command lines with credentials, file contents: never in logs, telemetry, crash dumps or error messages sent to the UI.
- Logs written with restrictive permissions; rotation; location documented.
- Analytics and update checks: opt-in or documented, no identifiers beyond what is needed.
