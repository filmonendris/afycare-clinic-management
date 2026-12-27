/**
 * Joins truthy class name strings without extra dependencies.
 */
export function cn(
  ...values: ReadonlyArray<string | false | null | undefined>
): string {
  return values.filter(Boolean).join(' ')
}
