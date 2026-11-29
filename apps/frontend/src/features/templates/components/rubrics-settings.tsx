"use client";

import { useUser } from "@/features/auth/components/user-context";
import { HelpTopic } from "@/features/help/components/help-topic";
import { useQuery } from "@tanstack/react-query";
import { bundledRubricsOptions, rubricLibraryOptions } from "../queries";
import { LibrarySettings, type LibraryTarget } from "./library-settings";
import {
  RubricEditorDialog,
  type RubricEditorTarget,
} from "./rubric-editor-dialog";

const editorTarget = (target: LibraryTarget): RubricEditorTarget =>
  target.type === "duplicate"
    ? {
        type: "duplicate",
        source: target.from === "catalog" ? "bundled" : "owned",
        id: target.id,
      }
    : target;

/** User Settings → Rubrics: bundled rubrics and the user's own (US-57.1). */
export function RubricsSettings() {
  const user = useUser();
  return <OwnedRubricsSettings key={user.id} owner={user.id} />;
}

function OwnedRubricsSettings({ owner }: { owner: string }) {
  const bundled = useQuery(bundledRubricsOptions());
  const useOwned = (query: string, page: number) =>
    useQuery(rubricLibraryOptions(owner, query, page));
  return (
    <LibrarySettings
      copy={{
        title: "Rubrics",
        description:
          "Assessment rubrics for Draft feedback mode. Choose one in the composer and the feedback is organized by its criteria.",
        noun: "rubric",
        catalogTitle: "Bundled rubrics",
        catalogDescription:
          "Read-only. Duplicate one to adapt it to your assignment.",
        catalogLoading: "Loading rubrics…",
        catalogError: "Could not load bundled rubrics.",
        ownedLoading: "Loading your rubrics…",
        ownedError: "Could not load your rubrics.",
        emptyDescription:
          "Duplicate a bundled rubric above, or enter your assignment's rubric from scratch.",
        help: <HelpTopic id="concept.rubric" />,
      }}
      catalog={bundled}
      catalogMeta={(rubric) =>
        `Bundled · ${rubric.document.criteria.length} criteria · revision ${rubric.revision}`
      }
      useOwned={useOwned}
      renderEditor={({ target, ...props }) => (
        <RubricEditorDialog
          owner={owner}
          target={editorTarget(target)}
          {...props}
        />
      )}
    />
  );
}
