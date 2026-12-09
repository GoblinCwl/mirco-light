export type VisitorRegion = { region: string; count: number }

export function visitorDistribution(regions: VisitorRegion[]) {
  const valid = regions.filter(item => Number.isFinite(item.count) && item.count > 0)
  valid.sort((a, b) => b.count - a.count)
  const total = valid.reduce((sum, item) => sum + item.count, 0)
  return valid.map(item => ({ ...item, percent: item.count / total * 100 }))
}
