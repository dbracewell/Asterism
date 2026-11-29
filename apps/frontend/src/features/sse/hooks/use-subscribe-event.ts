import { eventBus } from "@/features/sse/lib/event-bus";
import { EventPayloadMap } from "@/features/sse/schemas";
import { EventType } from "@/features/sse/types";
import { useEffect, useEffectEvent } from "react";

export type SubscribeEventProps<T extends EventType> = {
  type: T;
  handler: (event: EventPayloadMap[T]) => void;
};

/** Calls the latest `handler` for each server event of `type`. */
export const useSubscribeEvent = <T extends EventType>({
  type,
  handler,
}: SubscribeEventProps<T>) => {
  // Always the current handler, without resubscribing when it changes.
  const onEvent = useEffectEvent((payload: EventPayloadMap[T]) =>
    handler(payload),
  );
  useEffect(() => eventBus.on(type, onEvent), [type]);
};
