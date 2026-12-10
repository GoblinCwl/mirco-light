export type Stats=Record<string,any>
export type Point={time:number;stats:Stats}
export type Host={id:string;name:string;status:string;updated:number;info:Stats;current:Stats;history:Point[]}
export type Series={label:string;read:(stats:Stats)=>number|undefined;unit?:string}
export type Metric={id:string;title:string;unit:string;series:Series[];max?:number;dimension?:'day'}
export function formatMetric(n:number|undefined,unit=''):string{
 if(n===undefined||!Number.isFinite(n))return '—'
 if(unit==='B'||unit==='B/s'){const suffix=unit==='B/s'?'/s':'',abs=Math.abs(n),power=abs?Math.min(4,Math.max(0,Math.floor(Math.log(abs)/Math.log(1024)))):0;return `${(n/1024**power).toLocaleString('zh-CN',{maximumFractionDigits:power?2:0})} ${['B','KiB','MiB','GiB','TiB'][power]}${suffix}`}
 return `${n.toLocaleString('zh-CN',{maximumFractionDigits:unit==='RPM'?0:2})}${unit==='%'||unit==='°C'?unit:unit?' '+unit:''}`
}

// Beszel reports capacities in GiB. Choose the smallest display unit that fits.
export function formatCapacity(gib: number): string {
  const units = ['B', 'K', 'M', 'G', 'T', 'P', 'E']
  let unit = 3
  let value = gib
  while (value > 0 && value < 1 && unit > 0) {
    value *= 1024
    unit--
  }
  while (Number(value.toFixed(1)) >= 100 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return Number(value.toFixed(1)) + units[unit]
}

export function minuteAverage(history: Point[], read: Series["read"]): number | undefined {
  let sum = 0, count = 0
  for (const { stats } of history) {
    const value = read(stats)
    if (typeof value === 'number' && Number.isFinite(value)) {
      sum += value
      count++
    }
  }
  return count ? sum / count : undefined
}
