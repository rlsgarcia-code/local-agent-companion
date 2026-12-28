// Bind a change to the version authorized for the operation. A resumed
// operation can omit targets, while a replacement must preserve every occurrence.
export function confirmsOrderedChange(
  expectedVersion: number | undefined,
  targets: readonly string[] | undefined,
  actualVersion: unknown,
  actual: unknown,
): boolean {
  if (expectedVersion === undefined || !Number.isSafeInteger(expectedVersion) || expectedVersion < 0 ||
      !Number.isSafeInteger(actualVersion) || actualVersion !== expectedVersion + 1 ||
      !Array.isArray(actual) || !actual.length) return false;
  if (!targets?.length) return true;
  return actual.length === targets.length && targets.every((id, index) => actual[index] === id);
}
