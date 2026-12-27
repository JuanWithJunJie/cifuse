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
| go-compilation | `cart/cart.go:6:10: undefined: Discount` below `# package`, `FAIL package [build failed]` |
| go-panic | `panic: …` or `fatal error: …` followed by a goroutine trace |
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

## Go coverage

- Compiler and `go vet` errors are read below their `# package` line. An error that the test build of the package repeats is counted once more, not listed twice. `FAIL package [build failed]` is listed only when the log has no error for that package.
- Each `--- FAIL:` is a `test-failure` with the test name, its first message and the package. The message is read with and without `-v`, also from testify. A test that has failing subtests is reported through them. Go prints only the file name in a test message, so the path has no folder.
- A panic needs its goroutine trace. The reported place is the first frame outside the Go runtime and `testing`. `panic: test timed out` stays a `timeout`.
- The closing `FAIL package 0.004s` line is skipped when a failure of that package was reported. In a baseline from an older version, that line stands for the first failure of the package.

## Lint coverage

- ESLint's default `stylish` output and Biome's default output are read. Errors are grouped by rule, such as `no-unused-vars` or `lint/style/noNonNullAssertion`.
- An ESLint row counts only below the line with its file. A `Parsing error:` has no rule and uses `lint-error` without a code, unless a more specific rule such as `missing-module` matches. In a message of many lines, as from React Compiler rules, the rule is read from the last line.
- Warnings are skipped, also when the run fails because of `--max-warnings` or `--error-on-warnings`.
- A baseline compares the file, rule and message, so a lint error that only moved to another line is not new. A baseline from an older version may have stored one generic signature for the same error in several files; those errors are reported as new once.
