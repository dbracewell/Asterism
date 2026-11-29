# EPIC-136: Flaky E2E specs

Status: complete pending confirmation (2026-11-29). Source: the full isolated
E2E runs during EPIC-131 to EPIC-135, where two specs failed in about one run
in three.

## Objective

Make the two specs that failed by timing rather than by a fault pass every
time, without weakening what they check.

## Stories

### US-136.1: Hold the arrow key; scroll until the composer stays in view

- [x] `study-quizzes` "takes a quiz with the keyboard": Radix moves focus to
      the next radio in a timeout and checks it only while the arrow key is
      still held. The test released the key after a fixed 50 ms, which a busy
      machine could beat. It now holds the key until the next radio has focus,
      then releases it.
- [x] `mobile-shell` "new chat controls remain reachable … short height": the
      test scrolled once, and content that grew above the composer afterwards
      could push it back out of view. It now scrolls and checks until the
      composer stays in view (`toPass`).
- [x] Before: the mobile test failed 3 of 30 times in a 15-repeat parallel run.
      After: 30 repeats of each (90 runs) and two full isolated suites pass
      with no failures.
