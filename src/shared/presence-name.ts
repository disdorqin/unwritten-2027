/** Wire-form guest names. Browser identity selection and server admission share the same rule. */
export function validName(value: unknown): string | undefined {
  if (typeof value !== 'string' || /[\p{Cc}\p{Cf}\p{Cs}]/u.test(value)) return undefined;
  const name = value.trim();
  return name && Array.from(name).length <= 24 ? name : undefined;
}
