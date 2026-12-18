/** Firestore rejects class instances and undefined values, so strip both from DTOs before saving. */
export function toPlain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
