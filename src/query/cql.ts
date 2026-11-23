/**
 * Turns a value into a CQL term.
 *
 * - A value that is already wrapped in double quotes (`"foo bar"`, length >= 2) is passed through unchanged
 *   (parity with the Java library; the caller is responsible for its inner escaping).
 * - Any other value is wrapped in double quotes, with `\` and `"` escaped (fixes Java bug B8: a `"` in the value
 *   used to break the query).
 */
export function quoteTerm(value: string): string {
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value;
  }
  return `"${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
}
