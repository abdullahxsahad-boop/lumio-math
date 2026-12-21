export function classroomJoinCodeMatches(provided: unknown, expected: unknown): boolean {
  if (typeof provided !== "string" || typeof expected !== "string") return false;
  const normalizedProvided = provided.trim().toUpperCase();
  const normalizedExpected = expected.trim().toUpperCase();
  return normalizedProvided.length > 0 && normalizedProvided === normalizedExpected;
}
