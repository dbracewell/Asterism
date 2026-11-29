"use client";

import { useUser } from "@/features/auth/components/user-context";
import { HelpTopic } from "@/features/help/components/help-topic";
import { useQuery } from "@tanstack/react-query";
import { frameworkCatalogOptions, templateLibraryOptions } from "../queries";
import { LibrarySettings, type LibraryTarget } from "./library-settings";
import {
  TemplateEditorDialog,
  type EditorTarget,
} from "./template-editor-dialog";

const editorTarget = (target: LibraryTarget): EditorTarget =>
  target.type === "duplicate"
    ? {
        type: "duplicate",
        source: target.from === "catalog" ? "framework" : "template",
        id: target.id,
      }
    : target;

/** User Settings → Templates: prompt frameworks and the user's own templates. */
export function TemplatesSettings() {
  const user = useUser();
  return <OwnedTemplatesSettings key={user.id} owner={user.id} />;
}

function OwnedTemplatesSettings({ owner }: { owner: string }) {
  const frameworks = useQuery(frameworkCatalogOptions());
  const useOwned = (query: string, page: number) =>
    useQuery(templateLibraryOptions(owner, query, page));
  return (
    <LibrarySettings
      copy={{
        title: "Templates",
        description:
          "Prompt frameworks and your own templates for the composer's template builder.",
        noun: "template",
        catalogTitle: "Frameworks",
        catalogDescription:
          "Bundled and read-only. Duplicate one to customize it.",
        catalogLoading: "Loading frameworks…",
        catalogError: "Could not load frameworks.",
        ownedLoading: "Loading templates…",
        ownedError: "Could not load templates.",
        emptyDescription:
          "Duplicate a framework above, or create a template from scratch.",
        help: <HelpTopic id="concept.template" />,
      }}
      catalog={frameworks}
      catalogMeta={(framework) => `Framework · revision ${framework.revision}`}
      useOwned={useOwned}
      renderEditor={({ target, ...props }) => (
        <TemplateEditorDialog
          owner={owner}
          target={editorTarget(target)}
          {...props}
        />
      )}
    />
  );
}
