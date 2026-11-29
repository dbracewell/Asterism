"use client";

import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { type ReactNode, useDeferredValue, useId, useState } from "react";
import { ListSkeleton } from "@/components/loading-skeletons";
import { QueryError } from "@/components/query-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { SettingsSection } from "@/features/settings/ui/settings-section";
import { dayInZone } from "@/features/usage/format";
import { useSetupDraft } from "@/features/setup/setup-draft";
import { client } from "@/lib/api";
import type { UsageReport, UsageUserRow } from "@/lib/client";
import {
  usageGetReportOptions,
  usageSettingsGetOptions,
  usageSettingsUpdateMutation,
} from "@/lib/client/@tanstack/react-query.gen";
import { errorDetail } from "@/lib/utils";
import {
  formatCost,
  formatNumber,
  formatPlural,
  formatTokenCount,
} from "@/lib/formatters";

/** Admin Settings → Usage: tokens and estimated cost per user, model and group (US-86.3). */
export function UsageSettings() {
  const settings = useQuery(usageSettingsGetOptions({ client }));
  return (
    <div className="grid gap-6">
      {settings.isPending && <ListSkeleton label="Loading usage settings…" />}
      {settings.error && (
        <QueryError
          error={settings.error}
          message="Could not load usage settings."
          retry={settings.refetch}
          isRetrying={settings.isFetching}
        />
      )}
      {settings.data && (
        <>
          <UsageReportSection
            key={settings.data.timezone}
            timeZone={settings.data.timezone}
          />
          <TimezoneSection
            key={`zone-${settings.data.timezone}`}
            timeZone={settings.data.timezone}
          />
        </>
      )}
    </div>
  );
}

const PAGE_SIZE = 50;
const ALL_GROUPS = "all";

function firstOfMonth(day: string) {
  return `${day.slice(0, 8)}01`;
}

function UsageReportSection({ timeZone }: { timeZone: string }) {
  const id = useId();
  const today = dayInZone(new Date(), timeZone);
  const [start, setStart] = useState(firstOfMonth(today));
  const [end, setEnd] = useState(today);
  const [group, setGroup] = useState(ALL_GROUPS);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const term = useDeferredValue(search.trim());
  const valid = Boolean(start && end && start <= end);
  const report = useQuery({
    ...usageGetReportOptions({
      client,
      query: {
        start,
        end,
        group_id: group === ALL_GROUPS ? undefined : group,
        search: term || undefined,
        page,
        page_size: PAGE_SIZE,
      },
    }),
    enabled: valid,
    placeholderData: keepPreviousData,
  });
  return (
    <SettingsSection
      title="Usage"
      description={`Input and output tokens of every model call, and images made, per user and model. Cost is estimated from each model's price when the call ran. Days follow ${timeZone}.`}
    >
      <form
        className="flex flex-wrap items-end gap-4"
        onSubmit={(event) => event.preventDefault()}
      >
        <div className="grid gap-1">
          <Label htmlFor={`${id}-start`}>From</Label>
          <Input
            id={`${id}-start`}
            type="date"
            className="w-44"
            value={start}
            max={end || undefined}
            onChange={(event) => {
              setStart(event.target.value);
              setPage(1);
            }}
          />
        </div>
        <div className="grid gap-1">
          <Label htmlFor={`${id}-end`}>To (included)</Label>
          <Input
            id={`${id}-end`}
            type="date"
            className="w-44"
            value={end}
            min={start || undefined}
            onChange={(event) => {
              setEnd(event.target.value);
              setPage(1);
            }}
          />
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setStart(firstOfMonth(today));
            setEnd(today);
            setPage(1);
          }}
        >
          This month
        </Button>
      </form>
      {!valid && (
        <p role="alert" className="text-destructive text-sm">
          Choose a start date on or before the end date.
        </p>
      )}
      {valid && report.isPending && <ListSkeleton label="Loading usage…" />}
      {report.error && (
        <QueryError
          error={report.error}
          message={errorDetail(report.error, "Could not load usage.")}
          retry={report.refetch}
          isRetrying={report.isFetching}
        />
      )}
      {valid && report.data && (
        <ReportTables
          report={report.data}
          filters={
            <UserFilters
              groups={report.data.groups}
              group={group}
              search={search}
              onGroup={(value) => {
                setGroup(value);
                setPage(1);
              }}
              onSearch={(value) => {
                setSearch(value);
                setPage(1);
              }}
            />
          }
          filtered={group !== ALL_GROUPS || Boolean(term)}
          busy={report.isFetching}
          onPage={setPage}
        />
      )}
    </SettingsSection>
  );
}

function UserFilters({
  groups,
  group,
  search,
  onGroup,
  onSearch,
}: {
  groups: UsageReport["groups"];
  group: string;
  search: string;
  onGroup: (group: string) => void;
  onSearch: (search: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        type="search"
        aria-label="Search users"
        placeholder="Search names, emails or IDs"
        className="w-64"
        maxLength={320}
        value={search}
        onChange={(event) => onSearch(event.target.value)}
      />
      <Select value={group} onValueChange={onGroup}>
        <SelectTrigger aria-label="Group" className="w-44">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_GROUPS}>All groups</SelectItem>
          {groups
            .filter((row) => row.group_id !== null)
            .map((row) => (
              <SelectItem key={row.group_id} value={row.group_id as string}>
                {row.group_name ?? row.group_id}
              </SelectItem>
            ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function ReportTables({
  report,
  filters,
  filtered,
  busy,
  onPage,
}: {
  report: UsageReport;
  filters: ReactNode;
  filtered: boolean;
  busy: boolean;
  onPage: (page: number) => void;
}) {
  if (report.groups.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">No usage in this period.</p>
    );
  }
  const first = (report.page - 1) * report.page_size + 1;
  const last = first + report.users.length - 1;
  return (
    <div className="grid gap-6">
      <p className="text-sm">
        {formatTokenCount(report.total_tokens)} · estimated{" "}
        {formatCost(report.cost_usd)}
      </p>
      <Table aria-label="Usage per group">
        <TableHeader>
          <TableRow>
            <TableHead>Group</TableHead>
            <TableHead className="text-right">Users</TableHead>
            <TableHead className="text-right">Tokens</TableHead>
            <TableHead className="text-right">Images</TableHead>
            <TableHead className="text-right">Estimated cost</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {report.groups.map((group) => (
            <TableRow key={group.group_id ?? "none"}>
              <TableCell>{group.group_name ?? "No group"}</TableCell>
              <TableCell className="text-right">{group.users}</TableCell>
              <TableCell className="text-right">
                {formatNumber(group.total_tokens)}
              </TableCell>
              <TableCell className="text-right">{group.images}</TableCell>
              <TableCell className="text-right">
                {formatCost(group.cost_usd)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell colSpan={4}>All groups</TableCell>
            <TableCell className="text-right">
              {formatCost(report.cost_usd)}
            </TableCell>
          </TableRow>
        </TableFooter>
      </Table>
      {filters}
      {report.users.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          {filtered ? "No matching users." : "No users on this page."}
        </p>
      ) : (
        <Table aria-label="Usage per user and model">
          <TableHeader>
            <TableRow>
              <TableHead>User</TableHead>
              <TableHead>Model</TableHead>
              <TableHead className="text-right">Input</TableHead>
              <TableHead className="text-right">Output</TableHead>
              <TableHead className="text-right">Images</TableHead>
              <TableHead className="text-right">Estimated cost</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {report.users.map((user) => (
              <UserRows key={user.user_id} user={user} />
            ))}
          </TableBody>
        </Table>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          type="button"
          variant="outline"
          disabled={report.page === 1 || busy}
          onClick={() => onPage(report.page - 1)}
        >
          Previous users
        </Button>
        <span className="text-muted-foreground text-sm">
          {report.users.length > 0
            ? `Users ${first}–${last} of ${report.total_users}, most tokens first`
            : formatPlural(report.total_users, "user")}
        </span>
        <Button
          type="button"
          variant="outline"
          disabled={last >= report.total_users || busy}
          onClick={() => onPage(report.page + 1)}
        >
          Next users
        </Button>
      </div>
      <p className="text-muted-foreground text-xs">
        &ldquo;—&rdquo; means no price: the model has none set, or it ran on a
        member&apos;s ChatGPT plan. Images made with local or ComfyUI generators
        use no tokens.
      </p>
    </div>
  );
}

function UserRows({ user }: { user: UsageUserRow }) {
  const label = user.name || user.email || user.user_id;
  return (
    <>
      {user.models.map((model, index) => (
        <TableRow key={`${model.model_id ?? "none"}-${model.model_name}`}>
          {index === 0 && (
            <TableCell rowSpan={user.models.length} className="align-top">
              <span className="font-medium">{label}</span>
              {user.email && user.email !== label && (
                <span className="text-muted-foreground block">
                  {user.email}
                </span>
              )}
              <span className="text-muted-foreground block">
                {user.group_name ?? "No group"} ·{" "}
                {formatTokenCount(user.total_tokens)}
              </span>
            </TableCell>
          )}
          <TableCell>{model.model_name || "Unknown model"}</TableCell>
          <TableCell className="text-right">
            {formatNumber(model.input_tokens)}
          </TableCell>
          <TableCell className="text-right">
            {formatNumber(model.output_tokens)}
          </TableCell>
          <TableCell className="text-right">{model.images}</TableCell>
          <TableCell className="text-right">
            {formatCost(model.cost_usd)}
          </TableCell>
        </TableRow>
      ))}
    </>
  );
}

function TimezoneSection({ timeZone }: { timeZone: string }) {
  const id = useId();
  const [value, setValue] = useState(timeZone);
  const [saved, setSaved] = useState(false);
  const save = useMutation({
    ...usageSettingsUpdateMutation({ client }),
    onSuccess: () => setSaved(true),
  });
  const trimmed = value.trim();
  useSetupDraft({
    dirty: trimmed !== timeZone,
    save: () => save.mutateAsync({ body: { timezone: trimmed } }),
    blocked: trimmed ? undefined : "Enter a timezone, such as Europe/London.",
  });
  return (
    <SettingsSection
      title="Budget day"
      description="Daily budgets reset at midnight, and monthly budgets on the 1st, in this timezone, for everyone. Use your school's timezone."
    >
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate({ body: { timezone: trimmed } });
        }}
      >
        <div className="grid gap-1">
          <Label htmlFor={`${id}-zone`}>Timezone (IANA name)</Label>
          <Input
            id={`${id}-zone`}
            className="w-64"
            placeholder="Europe/London"
            value={value}
            onChange={(event) => {
              setSaved(false);
              setValue(event.target.value);
            }}
            disabled={save.isPending}
          />
        </div>
        <Button
          type="submit"
          disabled={!trimmed || trimmed === timeZone || save.isPending}
        >
          {save.isPending ? "Saving…" : "Save timezone"}
        </Button>
      </form>
      {save.error && (
        <p role="alert" className="text-destructive text-sm">
          {errorDetail(save.error, "Could not save the timezone.")}
        </p>
      )}
      {saved && (
        <p role="status" className="text-sm">
          Timezone saved.
        </p>
      )}
    </SettingsSection>
  );
}
