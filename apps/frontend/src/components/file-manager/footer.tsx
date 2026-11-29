"use client";
import { PAGE_SIZE, useFileManager } from "@/components/file-manager/context";
import { formatPlural } from "@/lib/formatters";
import { Pager } from "@/components/pager";

export const Footer = () => {
  const { dispatch, queryParameters, totalFiles, filesLoading, filesError } =
    useFileManager();
  if (filesLoading || filesError) return null;
  return (
    <div className="bg-muted text-muted-foreground flex min-w-0 shrink-0 flex-wrap items-center gap-2 rounded-none border-t px-4 py-2 text-xs">
      <p>{formatPlural(totalFiles, "file", "total files")}</p>

      {!!queryParameters.query?.trim() && (
        <p className="max-w-full min-w-0 truncate font-bold">
          <span className="inline">Search:</span> {queryParameters.query}
        </p>
      )}
      <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2">
        <Pager
          page={queryParameters.page}
          total={totalFiles}
          pageSize={PAGE_SIZE}
          onPageChange={(page) => dispatch({ property: "page", value: page })}
          noun="files"
          label="File pages"
        />
      </div>
    </div>
  );
};
