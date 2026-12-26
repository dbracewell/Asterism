# ADR-0087 — Account invite codes

Status: accepted (2026-12-25). Implemented in US-143.1
([EPIC-143](../epics/EPIC-143-ADMIN-INVITE-CODES.md)).

## Context

There is no open sign-up. After setup, the only way to get an account in the app
was a class invite ([ADR-0053](0053-classes-and-educators.md)): a link an educator
makes for one class, which always creates a student. An administrator who wanted
to bring in an educator had to create a class to invite them to, then change
their group.

## Decision

**A code creates one account in a chosen group.** An administrator creates an
account invite for Student or Educator. The group is stored on the invite and
applied when it is redeemed; sign-up never sends one. Admin follows the sign-in
role ([ADR-0058](0058-user-groups.md)) and custom groups are set afterwards, so
neither can be invited; a database check enforces it.

**It is a code to type, stored as a hash.** Codes are 16 characters from the
class-code alphabet, which has no 0, O, 1 or I (80 bits), shown as four groups of
four. Case, spaces and hyphens are ignored. That is longer than a class code,
because this one works without an account and can grant educator access. The
administrator sees it once and delivers it; Asterism sends no email. The label
is a reminder, not a check on who uses the code.

**When a code works.** Once, within 14 days, until withdrawn, and only while the
administrator who made it is active: not suspended, deleted or moved out of
Admin. Reactivating them makes it work again. Any administrator can see and
withdraw any invite. Every refusal gives the same message.

**Sign-up is the class invite's.** The `/sign-up` action checks the code, creates
the Better Auth account with the system key, then redeems. Redeeming claims the
invite with a conditional update and creates the user in its group in the same
transaction. If it fails, the action deletes the Better Auth account and the code
stays unused. Both kinds of invite share this code and `core/invites.py`, but not
a table: class invites belong to a class and are deleted with it.

**A timeout after repeated failures.** Ten failed sign-ups from one address
within 15 minutes block codes from that address for 15 minutes from the tenth. A
refused code or a refused account, such as an email already in use, is a failure.
Mistakes the form catches, outages and successful sign-ups are not, so a school
behind one address can sign up normally. Attempts in progress hold a place and
the rest wait, so parallel guesses can't pass the limit.

## Consequences

- The timeout is held in memory, like the other sign-up limits: a restart clears
  it, and several frontend processes would each count separately.
- It counts by the address the proxy reports. Without `TRUSTED_PROXIES`
  ([ADR-0071](0071-edge-hardening.md)) everyone shares one count, so one person's
  mistakes can block sign-up for all.
- Someone on a shared network can use up its failures and hold up others there
  for 15 minutes. Class invites, sign-in and other addresses are unaffected.
- Whoever holds an unused code can use it. The administrator sees who did, and
  can change their group, suspend or delete them.
- If the connection drops after a redeem commits but before the answer arrives,
  the sign-in account is deleted although the code was used. The administrator
  creates another code. Class invites already behave this way.
