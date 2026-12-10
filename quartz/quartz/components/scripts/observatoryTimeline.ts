export const minute = 60_000
export function observationTimeline(now: number) {
  const end = Math.floor(now / minute) * minute
  const range = 30 * minute
  return { start: end - range, end, range }
}
