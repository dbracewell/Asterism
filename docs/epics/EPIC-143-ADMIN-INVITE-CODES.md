# EPIC-143: Admin invite codes

Status: in progress (2026-12-25): US-143.1 implemented, awaiting confirmation. Source: user request (2026-12-25): let an admin
invite users to the platform as a student or educator, with an invite code that
stops working once used, and a timeout for someone who fails to create an
account too many times.

## Objective

An administrator can bring a new student or educator onto the platform
directly, without creating a class first or changing the person's group
afterwards.

## Where things stand (verified 2026-12-25)

- There is no open sign-up. After first-run setup, the only way in through the
  app is a class invite link ([ADR-0053](../adr/0053-classes-and-educators.md)),
  which an educator makes for one class.
- Every new account joins the Student group. Making someone an educator takes a
  second step in Admin Settings after they have signed up.
- The user guide tells administrators to create a class to invite people who
  aren't students.
- Class invites already do much of what this needs: a hashed single-use token,
  an atomic claim, and removal of the new sign-in account when the claim fails
  ([invites.py](../../apps/backend/asterism/domains/classes/invites.py),
  [actions.ts](../../apps/frontend/src/features/auth/server/actions.ts)).
- Invite sign-up limits count every attempt, successful or not
  ([signup-limit.ts](../../apps/frontend/src/features/auth/server/signup-limit.ts)).
  Nothing counts failures only.

## Decisions (proposed 2026-12-25)

- **A code the person types.** 16 characters from the class-code alphabet (no
  0, O, 1 or I), shown in groups of four. Case, spaces and hyphens don't matter
  when typing it. It is longer than a class code because it works without an
  account and can grant educator access.
- **Shown once.** Only a hash is stored. An admin who loses a code withdraws it
  and creates another. Asterism sends no email, so the admin delivers the code.
- **Student or Educator only.** The server refuses Admin and custom groups. The
  group comes from the stored invite, never from the sign-up form.
- **One code, one account.** A failed sign-up leaves the code unused. A code
  stays used even if the account is later deleted.
- **Codes expire after 14 days**, like class invites, and can be withdrawn
  until used. They also stop working if the admin who made them is suspended,
  deleted or no longer an admin.
- **Timeout after 10 failed sign-ups.** Ten failures from one network address
  within 15 minutes block sign-up with a code from that address for 15 minutes,
  starting at the tenth failure. Successful sign-ups don't count, so a school
  sharing one address isn't blocked by people joining normally.
- **The timeout is held in memory**, like the other sign-up limits: it resets on
  restart and assumes one frontend process.
- **Class invites don't change.** They keep their links, limits and Student
  group.

## Stories

### US-143.1: Invite a student or educator with a single-use code

As an admin, I want to give someone an invite code that sets whether they join
as a student or an educator, so they can create their own account with the right
access from the start.

#### Acceptance criteria

Creating and managing codes:

- [x] In Admin Settings → Users, an admin creates a code by entering who it is
      for and choosing Student (the default) or Educator.
- [x] The code is shown once with a copy button, its expiry date and a note that
      it can't be shown again.
- [x] The admin sees each invite's label, group, status (unused, used, expired or
      withdrawn), expiry and, once used, who used it, and can withdraw an unused
      one.
- [x] Students and educators can't create, list or withdraw these invites; the
      API refuses them with 403.

Using a code:

- [x] The sign-in page links to a public page where a new user enters the code,
      their name, email and password.
- [x] A valid code creates an ordinary account in the invite's group and signs
      the person in. An invited educator can create a class immediately.
- [x] The code stops working once used. When two people submit the same code at
      once, exactly one keeps an account.
- [x] If sign-up fails at any step, no account is left behind in Better Auth or
      the backend, and the code stays usable.
- [x] Unknown, used, expired and withdrawn codes, and codes from someone who is
      no longer an active admin, all give the same message.
- [x] A signed-in visitor can't use a code, and codes are refused until
      first-run setup is complete.

Timeout:

- [x] After 10 failed sign-ups from one address in 15 minutes, further attempts
      are refused for 15 minutes, even with a valid code, and the page says to
      try again later.
- [x] A bad code, an email already in use and any other refusal by the server
      count as failures. Mistakes the form catches before sending don't, and
      neither do successful sign-ups or server outages.
- [x] Attempts sent in parallel can't get past the limit.
- [x] Sign-in, first-run setup and class invites from that address still work.

#### Tasks

- [x] ADR-0087 for the decisions above; update ADR-0053 where it says how
      accounts are created.
- [x] Backend: `account_invites` table with a database check on the group, a
      versioned migration, and a test that upgrades a database seeded at the
      previous revision.
- [x] Backend: admin create, list and withdraw routes, and system-key check and
      redeem routes. Redeem claims the code, creates the user and sets the group
      in one transaction. Logs name invite ids, never codes.
- [x] Regenerate the API client.
- [x] Frontend: failure-only timeout in the auth feature. It reserves an attempt
      before the work and returns it on success or outage.
- [x] Frontend: sign-up page and server action, sharing the account creation and
      cleanup steps with class invites; allow the page in `proxy.ts`.
- [x] Frontend: invite dialog and list in Admin Settings → Users.
- [x] Backend and frontend tests for each criterion, including the race, the
      cleanup and the timeout; an E2E spec covering both groups, a reused code
      and the timeout.
- [x] Docs: user guide (users and accounts, signing in, screenshots),
      auth-and-security, the group rule in `CLAUDE.md`, and `pnpm docs:generate`.
      Say that the timeout needs `TRUSTED_PROXIES` set correctly, or everyone
      behind the proxy shares one count.
- [x] Release notes under Data (migration) and Behavior.
- [x] Quality gates and the full isolated E2E suite pass (369 tests, 2026-12-25).

## Out of scope

- Sending invites by email, or tying a code to one email address.
- Creating several codes at once.
- Inviting administrators or members of custom groups.
- Open sign-up without a code.
