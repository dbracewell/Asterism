export function arraysEqual<T>(a: T[], b: T[]) {
  const aSet = new Set(a);
  const bSet = new Set(b);
  return aSet.size === bSet.size && [...aSet].every((value) => bSet.has(value));
}

/** A copy of `items` with `value` in it, or without it when `present` is false. */
export function withMember<T>(
  items: Iterable<T>,
  value: T,
  present: boolean,
): Set<T> {
  const next = new Set(items);
  if (present) next.add(value);
  else next.delete(value);
  return next;
}
