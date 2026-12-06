export function selectCurrentForm(results) {
  const candidates = results.filter((entry) => entry.result?.available &&
    !entry.result.error && entry.result.visible !== false);
  if (!candidates.length) throw new Error("No visible Dynamics record form found. Open a record form and try again.");
  const priority = (entry) => (entry.result.priority ?? 10) + (entry.frameId === 0 ? 1 : 0);
  candidates.sort((a, b) => priority(b) - priority(a));
  const highest = priority(candidates[0]);
  const leaders = candidates.filter((entry) => priority(entry) === highest);
  const identity = (entry) => JSON.stringify([
    entry.result.entity, entry.result.formId, entry.result.recordId
  ]);
  if (highest < 0 || leaders.some((entry) => identity(entry) !== identity(leaders[0]))) {
    throw new Error("Cannot identify the current form safely. Close inactive record dialogs or focus the intended record, then retry.");
  }
  const selected = leaders.find((entry) => entry.frameId === 0) || leaders[0];
  return { frameId: selected.frameId, ...selected.result };
}
