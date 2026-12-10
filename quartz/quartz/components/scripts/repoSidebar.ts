import {activityTimeline} from "./activityTimeline"
import { creatorProfile, creatorIcons } from "./creatorProfile"
import { repoHref, type RepoCatalog } from "./repoShared"
import { sortRepoCatalog } from "./repoList"

export function repoCatalogSidebar(catalog: RepoCatalog) {
  const recent=sortRepoCatalog(catalog.repositories,"updated").slice(0,3)
  const profile=catalog.social?.profile
  return creatorProfile({platform:"github",name:profile?.name||catalog.owner,avatar:profile?.avatar||(catalog.owner.toLowerCase()==="goblincwl"?"/static/Profile_compressed.png":undefined),href:`https://github.com/${encodeURIComponent(catalog.owner)}`,subtitle:`@${profile?.login||catalog.owner}`,
    metrics:[{label:"公开仓库",icon:creatorIcons.repository,value:String(profile?.public_repos??catalog.repositories.length)},{label:"关注者",icon:creatorIcons.people,value:profile?.followers==null?'—':String(profile.followers)},{label:"正在关注",icon:creatorIcons.following,value:profile?.following==null?'—':String(profile.following)}]})+
    activityTimeline("仓库动态",catalog.social?.activities!=null?catalog.social.activities.map(item=>({...item,href:item.url|| (item.repository?.toLowerCase().startsWith(catalog.owner.toLowerCase()+"/")&&catalog.repositories.some(repo=>`${catalog.owner}/${repo.name}`.toLowerCase()===item.repository?.toLowerCase())?repoHref(item.repository.split("/")[1]):`https://github.com/${item.repository||catalog.owner}`)})):recent.map(repo=>({id:repo.name,repository:`${catalog.owner}/${repo.name}`,label:"更新仓库",text:"",date:repo.pushed_at||"",href:repoHref(repo.name)})))
}
