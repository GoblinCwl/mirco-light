import {repoEscape as e} from './repoShared'
const colors:Record<string,string>={Python:'#3572a5',TypeScript:'#3178c6',JavaScript:'#c7ae32',Java:'#b07219',Go:'#00add8',Rust:'#dea584','C#':'#9567b8','C++':'#f34b7d',C:'#666c87',HTML:'#e34c26',CSS:'#8e65b5',Vue:'#41b883',Shell:'#78a64b',Kotlin:'#a97bff',Swift:'#ef8056',SCSS:'#c6538c'}
export function repoLanguageChart(raw:Record<string,number>){
 const entries=Object.entries(raw).filter(([,bytes])=>Number.isFinite(bytes)&&bytes>0).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))
 const total=entries.reduce((sum,[,bytes])=>sum+bytes,0)
 if(!total)return '<p class="repo-language-caption">暂无语言统计</p>'
 const segments=entries.map(([name,bytes])=>({name,percent:bytes/total*100,color:colors[name]||'#8796a8'}))
 const percentage=(percent:number)=>percent===100?'100%':`${percent.toFixed(1)}%`
 const primary=segments[0]
 const dot=(color:string)=>`<i class="repo-language-key" aria-hidden="true" style="background:${color}"></i>`
 if(segments.length===1)return `<span class="repo-primary-language">${dot(primary.color)}${e(primary.name)}</span>`

 const bar=segments.map(({percent,color})=>`<i style="width:${percent}%;background:${color}"></i>`).join('')
 const rows=segments.map(({name,percent,color})=>`<li>${dot(color)}<span>${e(name)}</span><span>${percentage(percent)}</span></li>`).join('')
 return `<details class="repo-language-details"><summary class="repo-primary-language" aria-label="默认分支语言分布：${e(primary.name)} ${percentage(primary.percent)}"><span class="repo-language-bar" aria-hidden="true">${bar}</span>${e(primary.name)} <span>${percentage(primary.percent)}</span></summary></details><ul class="repo-language-values" aria-label="默认分支语言占比">${rows}</ul>`
}
