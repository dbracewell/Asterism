import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyTitle } from "@/components/ui/empty";
import { errorDetail } from "@/lib/utils";

/** The parts of a TanStack query a QueryError reads. */
type RetryableQuery = {
  error: unknown;
  refetch: () => unknown;
  isFetching: boolean;
};

/**
 * A failed load with its reason and a Retry button. Pass the query
 * (`query={projects}`), or `error`, `retry` and `isRetrying` when the retry
 * covers more than one query.
 */
export function QueryError(
  props: { message: string } & (
    | { query: RetryableQuery }
    | { error: unknown; retry: () => unknown; isRetrying: boolean }
  ),
) {
  const { message } = props;
  const { error, retry, isRetrying } =
    "query" in props
      ? {
          error: props.query.error,
          retry: props.query.refetch,
          isRetrying: props.query.isFetching,
        }
      : props;
  const detail = errorDetail(error, "Check your connection, then retry.");

  return (
    <Empty className="flex-none gap-2 p-4">
      <div role="alert">
        <EmptyTitle className="text-destructive">{message}</EmptyTitle>
        <EmptyDescription>{detail}</EmptyDescription>
      </div>
      <Button
        variant="outline"
        size="sm"
        disabled={isRetrying}
        onClick={() => void retry()}
      >
        {isRetrying ? "Retrying…" : "Retry"}
      </Button>
    </Empty>
  );
}
