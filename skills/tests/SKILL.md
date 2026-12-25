---
name: tests
description: The rules for tests in the user's own repos. Read it before writing, changing, deleting or fixing a test, before acting on a failing test, git hook or CI check, and before adding a check to a hook or to CI. It sets which tests may be committed, how to classify a failing test before editing anything, and where each check runs.
---

# Tests

A test is a standing cost. It runs on every change, and someone has to keep it true for as long as it exists. Commit one only when it buys more than that.

These rules cover repos the user owns. In someone else's repo, such as a fork of an upstream project, follow that repo's testing rules. Where another skill or playbook step calls for a test these rules reject, these rules win.

## Verify first, test second

- Verify the requested outcome under the conditions that prompted the task. That needs no committed test.
- A throwaway test or script is a fine tool while you work. Keep it in the scratchpad and never commit it.

## Commit a test only when all of these hold

1. It states a rule someone decided: a business rule, an invariant, or a contract between two parts (a wire format, sync, a migration, permissions, money, dates and recurrence, parsing). The rule, as one plain sentence, is the test's name. If you can't write the sentence, there is no test.
2. Breaking the rule would be silent or expensive: wrong data that looks fine, or something a person using the app for a minute would not notice.
3. It checks outcomes through the module's public interface, so it survives any refactor that keeps the rule.
4. It runs in-process in milliseconds, with no browser, simulator, network, real clock or sleep.

## Never write

- Browser, end-to-end, UI-driving or snapshot tests. The one exception is a suite the repo's own instructions name as logic that has no runtime except a browser. That suite never drives UI.
- Tests of wiring, config, glue, or anything the type checker already guarantees.
- Assertions on copy, labels, selectors, layout, log lines, call or query counts, or an ordering nobody decided.
- Tests whose mocks restate the implementation.
- A test per function or per file, or a test added because a change "should have tests".

## Bug fixes

For a logic bug that meets the criteria above, reproduce it with a failing test before fixing the code. For UI or wiring bugs, reproduce the problem in the running app, fix it, and verify the result there.

## When a test fails

Classify the failure internally before editing. Skip the classification in chat. Report a finding only when it affects the outcome, scope or confidence in the change.

1. **It never ran.** Fix the cause of the startup, compilation or environment failure before drawing conclusions about the assertion.
2. **The rule in its name is still wanted.** The code is wrong, so fix the code. Never edit an expectation to match new output.
3. **The task deliberately changes the rule.** Update the expectation and test name to describe the new rule. Explain meaningful behavior changes in the commit and summary.
4. **It depends on an incidental detail.** Check the test's history, caller and intended behavior. Assert the underlying contract where one exists. Don't blindly copy the new output.
5. **It passes unchanged on a rerun.** Investigate nondeterminism. One diagnostic rerun is enough. Never hide flakiness with sleeps, retries or longer timeouts.
6. **It also fails on the base commit.** Check whether the same cause is responsible. Fix it in a separate commit when you can verify the fix. Only defer a genuinely huge or risky unrelated failure after a second opinion from a different model family, and flag any required check that remains blocked.

## Preserve useful coverage

If intent is unclear, inspect the original change and related requirements. Keep existing coverage while uncertain. Remove an assertion only when you can show it is redundant, obsolete or protects no contract. Delete a whole test only if no useful coverage remains. Summarize material coverage changes without listing every test.

## Where checks run

`setup.md` in this folder has the tools, the hook and CI layout, and the measurements behind them. Read it before you add a check or set up a repo.

- **pre-commit** runs format, lint and typecheck with the fastest tool the repo has, then the whole logic suite (and `bun run db:check` in SQLite Durable Object repos to verify `EXPLAIN QUERY PLAN` on fresh and upgraded databases without putting query-plan or query-count assertions inside unit tests). The budget is 10 seconds in total. Nothing in a hook starts a browser, a simulator or a server. Speed up slow steps without skipping checks or losing coverage. Only Swift tests run at pre-push.
- **CI** runs the same checks over the whole repo, each as its own parallel job, in under 2 minutes. Fix hook gaps you hit in a separate commit when you can verify them; only defer a genuinely huge or risky unrelated rework after a second opinion from a different model family.
- **iOS** logic worth testing lives in a `Core` Swift package with no UI or device framework imports (SwiftUI, UIKit, HealthKit, WidgetKit, ActivityKit), and runs under `swift test` on the Mac, in the pre-push hook and never in CI. The app target has no test target, and no test builds the app or boots a simulator. A logic type that needs a colour, an icon or a view gets it from an extension in the app target. Logic that cannot run without the app host is verified in the running app instead.

## Repos that don't match yet

Some repos still have browser suites, app-hosted Swift tests or slow hooks. Moving a repo to these rules is its own task, so don't start it as a side effect of another change. Until then, add nothing to those suites, and apply "When a test fails" to the tests that exist.
