export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  if (
    from < 0 ||
    to < 0 ||
    from >= items.length ||
    to >= items.length ||
    from === to
  ) {
    return [...items];
  }

  const reordered = [...items];
  const [item] = reordered.splice(from, 1);
  if (item !== undefined) reordered.splice(to, 0, item);
  return reordered;
}
