const DAY_MS = 86_400_000;

export function isStaleCheck(checkedAt: string | null | undefined, now = Date.now()) {
  return checkedAt != null && now - Date.parse(checkedAt) > 90 * DAY_MS;
}
