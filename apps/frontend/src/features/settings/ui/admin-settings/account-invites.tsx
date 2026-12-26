"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";

import { InlineError } from "@/components/inline-error";
import { ListSkeleton } from "@/components/loading-skeletons";
import { Pager, useClampedPage } from "@/components/pager";
import { QueryError } from "@/components/query-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useTimeZone } from "@/features/auth/components/user-context";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { client } from "@/lib/api";
import type { AccountInvite, CreatedAccountInvite } from "@/lib/client";
import {
  accountInviteCreateMutation,
  accountInviteGetManyOptions,
  accountInviteRevokeMutation,
} from "@/lib/client/@tanstack/react-query.gen";
import { zAccountInviteCreate } from "@/lib/client/zod.gen";
import { formatDate, fromSeconds } from "@/lib/relative-time";
import { schemaMax } from "@/lib/schema-limits";
import { errorDetail } from "@/lib/utils";

// Short, because the list of accounts follows it.
const PAGE_SIZE = 5;
const MAX_LABEL_LENGTH = schemaMax(zAccountInviteCreate.shape.label);

const GROUP_LABEL: Record<AccountInvite["group"], string> = {
  student: "Student",
  educator: "Educator",
};

const STATUS_LABEL: Record<AccountInvite["status"], string> = {
  unused: "Not used yet",
  used: "Used",
  expired: "Expired",
  revoked: "Withdrawn",
  inactive: "Not working",
};

function InviteForm({
  onCreated,
}: {
  onCreated: (invite: CreatedAccountInvite) => void;
}) {
  const id = useId();
  const [label, setLabel] = useState("");
  const [group, setGroup] = useState<AccountInvite["group"]>("student");
  const [missing, setMissing] = useState(false);
  const create = useMutation({
    ...accountInviteCreateMutation({ client }),
    onSuccess: onCreated,
  });
  const error = missing
    ? "Enter who the invite is for."
    : create.error
      ? errorDetail(create.error, "Could not create the invite.")
      : null;
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setMissing(!label.trim());
        if (label.trim()) {
          create.mutate({ body: { label: label.trim(), group } });
        }
      }}
    >
      <DialogHeader>
        <DialogTitle>Invite someone</DialogTitle>
        <DialogDescription>
          Creates a code that makes one account. It expires after 14 days.
        </DialogDescription>
      </DialogHeader>
      <Field data-invalid={error ? true : undefined}>
        <FieldLabel htmlFor={`${id}-label`}>Who it&apos;s for</FieldLabel>
        <Input
          id={`${id}-label`}
          autoComplete="off"
          maxLength={MAX_LABEL_LENGTH}
          value={label}
          aria-invalid={error ? true : undefined}
          onChange={(event) => setLabel(event.target.value)}
          disabled={create.isPending}
        />
        <FieldDescription>
          A name to help you tell invites apart. It doesn&apos;t limit who can
          use the code.
        </FieldDescription>
        {error && <FieldError>{error}</FieldError>}
      </Field>
      <Field>
        <FieldLabel htmlFor={`${id}-group`}>They join as</FieldLabel>
        <Select
          value={group}
          onValueChange={(value) => setGroup(value as AccountInvite["group"])}
          disabled={create.isPending}
        >
          <SelectTrigger id={`${id}-group`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="student">Student</SelectItem>
            <SelectItem value="educator">Educator</SelectItem>
          </SelectContent>
        </Select>
        <FieldDescription>
          Educators can run classes and invite students to them.
        </FieldDescription>
      </Field>
      <DialogFooter>
        <Button type="submit" disabled={create.isPending}>
          Create invite code
        </Button>
      </DialogFooter>
    </form>
  );
}

function CreatedCode({
  invite,
  onDone,
}: {
  invite: CreatedAccountInvite;
  onDone: () => void;
}) {
  const id = useId();
  const timeZone = useTimeZone();
  const { copy, copied, failed } = useCopyToClipboard();
  return (
    <>
      <DialogHeader>
        <DialogTitle>Invite code for {invite.label}</DialogTitle>
        <DialogDescription>
          Copy this code now and send it to them yourself. It won&apos;t be
          shown again.
        </DialogDescription>
      </DialogHeader>
      <Field>
        <FieldLabel htmlFor={id}>Invite code</FieldLabel>
        <Input
          id={id}
          readOnly
          className="font-mono"
          value={invite.code}
          onFocus={(event) => event.target.select()}
        />
        <FieldDescription>
          They choose &ldquo;Create your account&rdquo; on the sign-in page and
          join as {GROUP_LABEL[invite.group]}. The code works once, until{" "}
          {formatDate(fromSeconds(invite.expires_at), timeZone)}.
        </FieldDescription>
      </Field>
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={() => void copy(invite.code)}
        >
          {copied ? "Copied" : failed ? "Couldn't copy" : "Copy code"}
        </Button>
        <Button type="button" onClick={onDone}>
          Done
        </Button>
      </DialogFooter>
    </>
  );
}

function detail(invite: AccountInvite, timeZone: string | undefined) {
  const day = (seconds: number) => formatDate(fromSeconds(seconds), timeZone);
  switch (invite.status) {
    case "used":
      return `${invite.redeemed_name} joined on ${day(invite.redeemed_at ?? invite.created_at)}`;
    case "unused":
      return `Expires ${day(invite.expires_at)}`;
    case "expired":
      return `Expired ${day(invite.expires_at)}`;
    case "inactive":
      return "Whoever made this code is no longer an active administrator";
    case "revoked":
      return `Created ${day(invite.created_at)}`;
  }
}

function InviteRow({ invite }: { invite: AccountInvite }) {
  const timeZone = useTimeZone();
  const revoke = useMutation(accountInviteRevokeMutation({ client }));
  const open = invite.status === "unused" || invite.status === "inactive";
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-b py-2 text-sm">
      <span className="grid min-w-0 gap-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-medium wrap-anywhere">{invite.label}</span>
          <Badge variant="outline">{GROUP_LABEL[invite.group]}</Badge>
          <Badge variant={invite.status === "unused" ? "secondary" : "outline"}>
            {STATUS_LABEL[invite.status]}
          </Badge>
        </span>
        <span className="text-muted-foreground wrap-anywhere">
          {detail(invite, timeZone)}
        </span>
      </span>
      {open && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={`Withdraw invite for ${invite.label}`}
          disabled={revoke.isPending}
          onClick={() => revoke.mutate({ path: { invite_id: invite.id } })}
        >
          Withdraw
        </Button>
      )}
      {revoke.error && (
        <InlineError className="w-full">
          {errorDetail(revoke.error, "Could not withdraw the invite.")}
        </InlineError>
      )}
    </li>
  );
}

/** Single-use codes for new students and educators (US-143.1, ADR-0087). */
export function AccountInvites() {
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<CreatedAccountInvite | null>(null);
  const [page, setPage] = useState(1);
  const invites = useQuery({
    ...accountInviteGetManyOptions({
      client,
      query: { page, page_size: PAGE_SIZE },
    }),
    retry: false,
  });
  useClampedPage(page, invites.data?.total, PAGE_SIZE, setPage);
  const changeOpen = (next: boolean) => {
    // Cleared on opening, so the code doesn't vanish while the dialog closes.
    if (next) setCreated(null);
    setOpen(next);
  };
  return (
    <section aria-label="Invites" className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-medium">Invites</h3>
        <Button type="button" onClick={() => changeOpen(true)}>
          Invite someone
        </Button>
      </div>
      <Dialog open={open} onOpenChange={changeOpen}>
        <DialogContent
          // A stray click must not lose a code that can't be shown again.
          onInteractOutside={(event) => created && event.preventDefault()}
        >
          {created ? (
            <CreatedCode invite={created} onDone={() => changeOpen(false)} />
          ) : (
            <InviteForm onCreated={setCreated} />
          )}
        </DialogContent>
      </Dialog>
      {invites.isPending && <ListSkeleton label="Loading invites" rows={2} />}
      {invites.error && (
        <QueryError query={invites} message="Could not load invites." />
      )}
      {invites.data?.total === 0 && (
        <p className="text-muted-foreground text-sm">
          No invites yet. An invite code lets one new person create an account
          as a student or an educator.
        </p>
      )}
      {invites.data && invites.data.items.length > 0 && (
        <>
          <ul aria-label="Invites">
            {invites.data.items.map((invite) => (
              <InviteRow key={invite.id} invite={invite} />
            ))}
          </ul>
          <Pager
            page={page}
            total={invites.data.total}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
            noun="invites"
            label="Invite pages"
            busy={invites.isFetching}
          />
        </>
      )}
    </section>
  );
}
