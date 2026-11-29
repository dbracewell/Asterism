"use client";

import { EmptyState } from "@/components/empty-state";
import { ListSkeleton } from "@/components/loading-skeletons";
import { Pager, useClampedPage } from "@/components/pager";
import { QueryError } from "@/components/query-error";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  SettingsPane,
  SettingsSection,
} from "@/features/settings/ui/settings-section";
import type { UseQueryResult } from "@tanstack/react-query";
import { useRef, useState, type MouseEvent, type ReactNode } from "react";
import { LIBRARY_PAGE_SIZE } from "../queries";

/** What the editor should open: a new document, a copy, or one of yours. */
export type LibraryTarget =
  | { type: "new" }
  | { type: "edit"; id: string }
  | { type: "duplicate"; from: "catalog" | "owned"; id: string };

type Item = { id: string; name: string; description: string; revision: number };

/** The words one library uses, such as templates or rubrics. */
export type LibraryCopy = {
  title: string;
  description: string;
  /** "template": "New template", "Create a template", "Your templates". */
  noun: string;
  catalogTitle: string;
  catalogDescription: string;
  catalogLoading: string;
  catalogError: string;
  ownedLoading: string;
  ownedError: string;
  emptyDescription: string;
  help: ReactNode;
};

/**
 * A settings pane with a read-only catalog to duplicate from and the person's
 * own searchable, paged library (templates and rubrics, US-57.1).
 */
export function LibrarySettings<C extends Item, O extends Item>({
  copy,
  catalog,
  catalogMeta,
  useOwned,
  renderEditor,
}: {
  copy: LibraryCopy;
  catalog: UseQueryResult<{ items: C[] }, unknown>;
  catalogMeta: (item: C) => string;
  /** The person's library for a search and page. */
  useOwned: (
    query: string,
    page: number,
  ) => UseQueryResult<{ items: O[]; total: number }, unknown>;
  renderEditor: (props: EditorProps) => ReactNode;
}) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<LibraryTarget | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const newButton = useRef<HTMLButtonElement>(null);
  const owned = useOwned(query, page);
  useClampedPage(page, owned.data?.total, LIBRARY_PAGE_SIZE, setPage);
  const open = (event: MouseEvent<HTMLElement>, target: LibraryTarget) => {
    returnFocus.current = event.currentTarget;
    setEditing(target);
  };
  const search = (value: string) => {
    setQuery(value);
    setPage(1);
  };
  const { noun } = copy;
  const nouns = `${noun}s`;
  const searchId = `${noun}-search`;
  return (
    <SettingsPane
      title={copy.title}
      description={copy.description}
      actions={
        <Button
          ref={newButton}
          onClick={(event) => open(event, { type: "new" })}
        >
          New {noun}
        </Button>
      }
    >
      <SettingsSection
        title={copy.catalogTitle}
        description={copy.catalogDescription}
      >
        {catalog.isPending && (
          <ListSkeleton label={copy.catalogLoading} rows={3} detail />
        )}
        {!!catalog.error && (
          <QueryError query={catalog} message={copy.catalogError} />
        )}
        {catalog.data && (
          <LibraryRows label={copy.catalogTitle}>
            {catalog.data.items.map((item) => (
              <LibraryRow
                key={item.id}
                name={item.name}
                description={item.description}
                meta={catalogMeta(item)}
              >
                <Button
                  variant="outline"
                  aria-label={`Duplicate ${item.name}`}
                  onClick={(event) =>
                    open(event, {
                      type: "duplicate",
                      from: "catalog",
                      id: item.id,
                    })
                  }
                >
                  Duplicate
                </Button>
              </LibraryRow>
            ))}
          </LibraryRows>
        )}
      </SettingsSection>
      <SettingsSection title={`Your ${nouns}`}>
        <Field>
          <FieldLabel htmlFor={searchId}>Search {nouns}</FieldLabel>
          <Input
            id={searchId}
            maxLength={200}
            value={query}
            onChange={(event) => search(event.target.value)}
          />
        </Field>
        {owned.isPending && (
          <ListSkeleton label={copy.ownedLoading} rows={3} detail />
        )}
        {!!owned.error && (
          <QueryError
            query={owned}
            message={
              owned.data
                ? `Could not refresh ${nouns}. Showing saved results.`
                : copy.ownedError
            }
          />
        )}
        {owned.data?.total === 0 && (
          <EmptyState
            title={query ? `No matching ${nouns}` : `No ${nouns} yet`}
            help={query ? undefined : copy.help}
            description={
              query
                ? "Try a different name or description."
                : copy.emptyDescription
            }
            action={
              query ? (
                <Button variant="outline" onClick={() => search("")}>
                  Clear search
                </Button>
              ) : (
                <Button
                  variant="outline"
                  onClick={(event) => open(event, { type: "new" })}
                >
                  Create a {noun}
                </Button>
              )
            }
          />
        )}
        {!!owned.data?.items.length && (
          <LibraryRows label={`Your ${nouns}`}>
            {owned.data.items.map((item) => (
              <LibraryRow
                key={item.id}
                name={item.name}
                description={item.description}
                meta={`Revision ${item.revision}`}
              >
                <Button
                  variant="outline"
                  aria-label={`Duplicate ${item.name}`}
                  onClick={(event) =>
                    open(event, {
                      type: "duplicate",
                      from: "owned",
                      id: item.id,
                    })
                  }
                >
                  Duplicate
                </Button>
                <Button
                  variant="outline"
                  aria-label={`Edit ${item.name}`}
                  onClick={(event) =>
                    open(event, { type: "edit", id: item.id })
                  }
                >
                  Edit
                </Button>
              </LibraryRow>
            ))}
          </LibraryRows>
        )}
        {owned.data && (
          <Pager
            page={page}
            total={owned.data.total}
            pageSize={LIBRARY_PAGE_SIZE}
            onPageChange={setPage}
            noun={nouns}
            label={`${noun[0].toUpperCase()}${noun.slice(1)} pages`}
            busy={owned.isFetching}
          />
        )}
      </SettingsSection>
      {editing && (
        <EditorSlot
          render={renderEditor}
          target={editing}
          onClose={(deleted) => {
            if (deleted) returnFocus.current = null;
            setEditing(null);
          }}
          restoreFocus={() => {
            if (returnFocus.current?.isConnected) returnFocus.current.focus();
            else newButton.current?.focus();
          }}
        />
      )}
    </SettingsPane>
  );
}

type EditorProps = {
  target: LibraryTarget;
  onClose: (deleted?: boolean) => void;
  restoreFocus: () => void;
};

// The handlers arrive as props, so nothing reads the refs during render.
function EditorSlot({
  render,
  ...props
}: EditorProps & { render: (props: EditorProps) => ReactNode }) {
  return render(props);
}

export function LibraryRows({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <ul aria-label={label} className="min-w-0 divide-y border-y">
      {children}
    </ul>
  );
}

export function LibraryRow({
  name,
  description,
  meta,
  children,
}: {
  name: string;
  description: string;
  meta: string;
  children: ReactNode;
}) {
  return (
    <li className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
      <div className="flex min-w-0 flex-1 basis-56 flex-col gap-0.5">
        <p className="font-medium wrap-anywhere">{name}</p>
        <p className="text-muted-foreground text-sm wrap-anywhere">
          {description}
        </p>
        <p className="text-muted-foreground text-xs">{meta}</p>
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </li>
  );
}
