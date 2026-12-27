# Rule catalog

| Rule | Representative signal |
| --- | --- |
| dependency-conflict | ERESOLVE, ResolutionImpossible |
| lockfile-drift | ERR_PNPM_OUTDATED_LOCKFILE |
| missing-module | ModuleNotFoundError, Cannot find module |
| type-error | TS2322, Rust error[E0308], Clippy lints |
| maven-compilation | `[ERROR] COMPILATION ERROR`, Maven compiler goal with `Compilation failure`. A `BUILD FAILURE` footer alone provides no compiler evidence. |
| test-failure | AssertionError, FAIL test/path |
| test-error | pytest `E   KeyError: 'total'` below the heading of a failing test |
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

## pytest coverage

- A failing test is one finding, read from its traceback (`--tb=auto`, `long` or `short`) in the `FAILURES` or `ERRORS` section. The finding names the test, the last file and line in the project, and the error. The verbose line and the summary line of the same test are not counted again.
- Findings are grouped by exception type, such as `KeyError`. A failed `assert` is an `AssertionError`, and `pytest.fail()` and `pytest.raises()` give `Failed`. In a chain of exceptions the last one counts.
- `test-failure` stands for a failed assertion, `test-error` for any other exception, also in a fixture. A more specific rule wins, such as `missing-module` for `ModuleNotFoundError`.
- Without a traceback, the `short test summary info` section gives the test file and the exception type.
- Output captured from a test is read line by line, like the rest of the log. So are tracebacks with `--tb=line` and `--tb=native`, which can repeat a failure of the summary.

## Lint coverage

- ESLint's default `stylish` output and Biome's default output are read. Errors are grouped by rule, such as `no-unused-vars` or `lint/style/noNonNullAssertion`.
- An ESLint row counts only below the line with its file. A `Parsing error:` has no rule and uses `lint-error` without a code, unless a more specific rule such as `missing-module` matches. In a message of many lines, as from React Compiler rules, the rule is read from the last line.
- Warnings are skipped, also when the run fails because of `--max-warnings` or `--error-on-warnings`.
- A baseline compares the file, rule and message, so a lint error that only moved to another line is not new. A baseline from an older version may have stored one generic signature for the same error in several files; those errors are reported as new once.
