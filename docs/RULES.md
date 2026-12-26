# Rule catalog

| Rule | Representative signal |
| --- | --- |
| dependency-conflict | ERESOLVE, ResolutionImpossible |
| lockfile-drift | ERR_PNPM_OUTDATED_LOCKFILE |
| missing-module | ModuleNotFoundError, Cannot find module |
| type-error | TS2322, Rust error[E0308], Clippy lints |
| maven-compilation | `[ERROR] COMPILATION ERROR`, Maven compiler goal with `Compilation failure`. A `BUILD FAILURE` footer alone provides no compiler evidence. |
| test-failure | AssertionError, FAIL test/path |
| permission-denied | EACCES, Permission denied |
| network-failure | ECONNREFUSED, ENOTFOUND |
| disk-full | ENOSPC |
| memory-limit | JavaScript heap out of memory |
| command-missing | command not found |
| timeout | TimeoutError |
| rust-panic | `thread 'name' panicked at src/lib.rs:4:5:` |
| lint-error | ESLint `1:7  error  …  no-unused-vars` below its file, Biome `src/a.ts:1:7 lint/style/useConst` |
| generic-error | error:, fatal:, nonzero GitHub exit wrapper |

Rules are evaluated in this order. Add a sanitized positive fixture, a negative example and both language messages when contributing a rule. Keep general wrapper failures visible: a final nonzero exit message may be useful even when a more specific diagnostic also appears.

## missing-module coverage

The Python forms must start the log line after timestamp and whitespace cleanup. They include `ModuleNotFoundError: …`, a bare `No module named …`, and `ImportError: No module named …` or another `…Error: No module named …` exception. Qualified names such as `builtins.ModuleNotFoundError` are supported. The rule skips exception text embedded in prose and `ImportError: cannot import name 'X' from 'Y'`.

## Rust coverage

- Compiler errors are grouped by code, such as `E0308`. A Clippy error is grouped by its lint, such as `clippy::ptr_arg`, read from the help link in the same block. Other errors with a `-->` source line use `type-error` without a code.
- Each panic records the test or thread name, the source file and the panic message. Both the current two-line format and the older one-line format are read. A `should_panic` test that did not panic is a `test-failure`.
- `warning:` lines are not failures and are skipped. Under `-D warnings` Rust prints them as errors, so they are included.

## Lint coverage

- ESLint's default `stylish` output and Biome's default output are read. Errors are grouped by rule, such as `no-unused-vars` or `lint/style/noNonNullAssertion`.
- An ESLint row counts only below the line with its file. A `Parsing error:` has no rule and uses `lint-error` without a code, unless a more specific rule such as `missing-module` matches. In a message of many lines, as from React Compiler rules, the rule is read from the last line.
- Warnings are skipped, also when the run fails because of `--max-warnings` or `--error-on-warnings`.
- A baseline compares the file, rule and message, so a lint error that only moved to another line is not new. A baseline from an older version may have stored one generic signature for the same error in several files; those errors are reported as new once.
