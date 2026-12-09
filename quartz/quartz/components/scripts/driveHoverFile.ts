import {setupDrivePreview} from './drivePreview'
import type {PreviewFile} from './drivePreviewOptions'
import type {PreviewAccess} from './driveArchivePreview'
import {node} from './driveUi'

/** The same file-only viewport and loading state for Share and Repo hovers. */
export function driveHoverFile(file:PreviewFile,address:string,access:PreviewAccess,signal:AbortSignal,source?:{text:string}) {
  const {wrapper,chooser,body}=previewElements()
  const preview=setupDrivePreview(body,signal,{chooser,hover:true,source})
  void preview.load(file,address,access,signal).catch(()=>{})
  return wrapper
}

function previewElements(articleVideo = false) {
  const wrapper=node('div','','drive-page drive-hover-file'),chooser=node('div'),select=node('select'),body=node('div')
  body.className='drive-preview-body drive-hover-preview-body'
  wrapper.setAttribute('data-drive-loading-root','')
  const loading=node('span','',articleVideo ? 'image-loading-overlay' : 'drive-loading-overlay')
  loading.setAttribute('data-drive-page-loading','');loading.setAttribute('role','status');loading.setAttribute('aria-label','正在加载文件预览')
  loading.innerHTML=articleVideo ? '<span class="image-loading-spinner" aria-hidden="true"></span>' : '<span class="drive-loading-badge"><span class="drive-loading" aria-hidden="true"><svg class="drive-loading-progress" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="11" pathLength="100"/></svg><i></i></span></span>'
  chooser.hidden=true;chooser.append(select);wrapper.append(chooser,body,loading)
  return {wrapper,chooser,body}
}

export function mountArticleVideos() {
  for (const target of document.querySelectorAll<HTMLElement>('.center article .article-video-placeholder, .center article video[controls][src]')) {
    const video = target instanceof HTMLVideoElement ? target : document.createElement('video')
    if (target !== video) {
      video.controls = true
      video.preload = 'metadata'
      if (target.dataset.videoPoster) video.poster = target.dataset.videoPoster
    }
    if (target.closest('.popover,.drive-page') || video.childElementCount || video.autoplay || video.loop) continue
    const url = new URL(target.dataset.videoSrc || video.src, document.baseURI)
    if (!['https:', 'http:'].includes(url.protocol)) continue
    const {wrapper,chooser,body} = previewElements(true)
    wrapper.className = 'drive-page article-video-preview'
    body.className = 'drive-preview-body'
    const viewport = node('div')
    viewport.setAttribute('data-drive-preview', '')
    body.replaceWith(viewport)
    viewport.append(body)
    const lifecycle = new AbortController()
    const restore = () => {
      if (lifecycle.signal.aborted) return
      video.src = url.href
      lifecycle.abort()
      wrapper.replaceWith(video)
    }
    window.addCleanup(() => { lifecycle.abort(); wrapper.replaceWith(target) })
    target.replaceWith(wrapper)
    const preview = setupDrivePreview(body,lifecycle.signal,{chooser,hover:true,articleVideoFallback:restore})
    const file = {name: url.pathname.split('/').pop() || 'video', is_dir:false, size:0, modified:'', type:2}
    void preview.load(file,url.href,{view:'article',requestPath:url.origin + url.pathname,password:'',cover:video.poster || undefined},lifecycle.signal).catch(restore)
  }
}
