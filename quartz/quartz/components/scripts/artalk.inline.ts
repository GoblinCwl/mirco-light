import { notifyArtalkIdentityChange } from "./artalkIdentity"
import { showPasswordToast } from "./passwordFeedback"
import { commentLoading } from "./commentLoading"
import { setCommentLikes } from "./commentLikes"
import { commentToolbar, type CommentOrder } from "./commentToolbar"
import {readSiteSettings} from './siteSettings'
import { syncArtalkNotificationTheme } from "./artalkNotificationTheme"
import { commentAvatar, observeArtalkIdenticons } from "./identicon"
import { alignCommentLayout } from "./commentLayout"
import { observeArtalkAdminLogout, syncArtalkAdminSession, useSiteArtalkAdminVerifier } from "./artalkAdminSession"
import { homeIcons } from "../../home/icons"
import { parseFriends } from "../../util/friends.mjs"
import { RequestCache } from "./sharedRequest"

type FriendSite = { name: string; url: URL }
const friendSitesCache = new RequestCache<FriendSite[]>(60_000, 1)
const paperclipMark = `<svg viewBox="0 0 24 24" fill="none">
  <path d="m17.8 12.1-7.1 7.1a4.6 4.6 0 0 1-6.5-6.5l8.4-8.4a3.2 3.2 0 0 1 4.5 4.5l-7.7 7.7a1.55 1.55 0 0 1-2.2-2.2L14 7.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
  <path d="M20 15q.5 2 2.5 2.5Q20.5 18 20 20q-.5-2-2.5-2.5Q19.5 17 20 15Z" fill="currentColor"/>
</svg>`
let friendMarkMaskIndex = 0

function friendMark() {
  const maskId = `comment-friend-star-cutout-${++friendMarkMaskIndex}`
  const frontStar = "M15 6Q17 12 23 14Q17 16 15 22Q13 16 7 14Q13 12 15 6Z"
  return `<svg viewBox="0 0 24 24" fill="currentColor">
    <mask id="${maskId}" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
      <rect width="24" height="24" fill="white"/>
      <path d="${frontStar}" fill="black" stroke="black" stroke-width="3" stroke-linejoin="round"/>
    </mask>
    <path d="M9 4Q11 10 17 12Q11 14 9 20Q7 14 1 12Q7 10 9 4Z" mask="url(#${maskId})"/>
    <path d="${frontStar}"/>
  </svg>`
}

function isAdminBadge(name: string | undefined) {
  return ["管理员", "拾光者"].includes(name?.trim() || "")
}

function findFriendSite(link: Pick<URL, "host" | "pathname">, sites: FriendSite[]) {
  const host = link.host.replace(/^www\./, "")
  return sites.find(({ url }) => {
    const path = url.pathname.replace(/\/$/, "")
    return url.host.replace(/^www\./, "") === host &&
      (link.pathname === path || link.pathname.startsWith(`${path}/`))
  })
}

// Keep labels consistent after Artalk renders, paginates or updates a vote.
function observeCommentLabels(root: HTMLElement, instance: any) {
  let localLoading: ReturnType<typeof commentLoading> | undefined
  let sorting = false
  let selectedOrder: CommentOrder = "hot"
  const friendSitesController = new AbortController()
  let friendSites = friendSitesCache.peek("friends")
  let friendSitesRequested = false
  const votes = new Map<HTMLElement, { count: number; active: boolean; pending: boolean; timer?: ReturnType<typeof setTimeout> }>()
  const finishSorting = () => {
    if (!sorting) return
    sorting = false
    localLoading?.finish()
    toolbar?.setBusy(false)
  }
  instance.on("list-fetched", finishSorting)
  let toolbar: ReturnType<typeof commentToolbar> | undefined
  const loadFriendSites = () => {
    if (friendSitesRequested) return
    friendSitesRequested = true
    void friendSitesCache.read("friends", async signal => {
      const response = await fetch("/api/site/friends", {
        signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const { friends } = await response.json()
      return parseFriends(friends).filter(friend => !friend.example)
        .map(friend => ({ name: friend.name, url: new URL(friend.url) }))
    }, { signal: friendSitesController.signal }).catch(() => []).then(sites => {
      if (friendSitesController.signal.aborted) return
      friendSites = sites
      update()
    })
  }
  const update = (records: MutationRecord[] = []) => {
    // Artalk may recreate the editor after authentication or a reply.
    for (const input of root.querySelectorAll<HTMLInputElement>('input:is([name="name"], [name="email"], [name="link"]):not([autocomplete])')) {
      input.setAttribute("autocomplete", input.name === "link" ? "url" : input.name === "name" ? "nickname" : "email")
    }
    for (const field of root.querySelectorAll<HTMLTextAreaElement>("textarea:not([name]):not([id])")) {
      field.name = "comment"
      field.autocomplete = "off"
    }
    for (const [action, state] of votes) {
      if (!root.contains(action)) { clearTimeout(state.timer); votes.delete(action) }
    }
    const changedActions = new Set<HTMLElement>()
    for (const record of records) {
      const element = record.target instanceof Element ? record.target : record.target.parentElement
      const action = element?.closest<HTMLElement>(".atk-common-action-btn")
      if (action) changedActions.add(action)
    }
    const header = root.querySelector<HTMLElement>(".atk-list-header")
    if (header) {
      if (!toolbar || !header.contains(toolbar.element)) {
        toolbar = commentToolbar(order => {
          if (sorting || instance.ctx?.getData?.().getLoading?.()) return
          const index = { newest: 0, oldest: 2, hot: 1 }[order]
          const action = root.querySelectorAll<HTMLElement>(".atk-comment-count .atk-dropdown-item > span")[index]
          const stage = root.querySelector<HTMLElement>(".atk-list-body")
          if (!action || !stage) return
          localLoading ||= commentLoading(stage)
          localLoading.begin(); sorting = true; toolbar?.setBusy(true)
          selectedOrder = order
          action.click()
          toolbar?.setOrder(order)
        })
        header.prepend(toolbar.element)
      }
      const count = root.querySelector(".atk-comment-count-num")?.textContent?.trim()
      if (!sorting) toolbar.setTotal(count && /^\d+$/.test(count) ? Number(count) : undefined)
      toolbar.setOrder(selectedOrder)
    }
    if (root.dataset.adminOnly === "true") for (const notice of root.querySelectorAll(".atk-comment-closed")) notice.remove()
    // Draft restoration stays enabled; its informational toast is unnecessary.
    for (const content of root.querySelectorAll<HTMLElement>(".atk-notify-wrap .atk-notify-content")) {
      if (["内容已自动恢复", "Content has been restored", "內容已自動恢復"].includes(content.textContent?.trim() || "")) content.closest(".atk-notify")?.remove()
    }
    for (const link of root.querySelectorAll<HTMLAnchorElement>(".atk-avatar a[href], a.atk-avatar[href], .atk-header :is(.atk-nick a[href], a.atk-nick[href])")) {
      if ((link.protocol !== "http:" && link.protocol !== "https:") || link.username || link.password) {
        link.removeAttribute("href")
        continue
      }
      const avatar = link.closest(".atk-avatar")
      if (!avatar && !link.matches(".atk-header > .atk-nick a, .atk-header > a.atk-nick")) continue
      if (avatar) {
        const name = link.closest(".atk-comment")?.querySelector(":scope > .atk-main > .atk-header .atk-nick")?.textContent?.trim()
        link.setAttribute("aria-label", name ? `${name} 的网站` : "评论者的网站")
      }
      if (!friendSites) {
        loadFriendSites()
        continue
      }
      const friend = findFriendSite(link, friendSites)
      if (friend) link.dataset.externalLinkTitle = friend.name
      else delete link.dataset.externalLinkTitle
      if (!avatar && !link.querySelector(".comment-nick-link-mark")) {
        const mark = document.createElement("span")
        mark.className = "comment-nick-link-mark"
        if (friend) mark.classList.add("is-friend")
        mark.setAttribute("aria-hidden", "true")
        mark.innerHTML = friend ? friendMark() : paperclipMark
        link.append(mark)
      }
    }
    for (const label of root.querySelectorAll<HTMLElement>(".atk-collapsed .atk-text")) {
      if (label.textContent?.trim() === "该评论已被系统或管理员折叠") {
        label.textContent = "此消息已被拾光者引入页隙"
      }
    }
    for (const badge of root.querySelectorAll<HTMLElement>(".atk-header .atk-badge")) {
      const admin = isAdminBadge(badge.textContent ?? undefined)
      const nick = badge.closest(".atk-header")?.querySelector(":scope > .atk-nick")
      if (!nick) continue
      nick.classList.toggle("comment-admin-name", admin)
      const existingMark = nick.querySelector(":scope > .comment-admin-mark")
      if (admin && !existingMark) {
        const mark = document.createElement("span")
        mark.className = "comment-admin-mark"
        mark.setAttribute("aria-hidden", "true")
        mark.innerHTML = homeIcons.reading
        nick.append(mark)
      } else if (!admin) {
        existingMark?.remove()
      }
    }
    for (const comment of instance.ctx?.getCommentNodes?.() ?? []) {
      const replyTo = comment.getOpts().replyTo
      if (!replyTo) continue
      const nick = comment.getEl().querySelector(":scope > .atk-comment > .atk-main :is(.atk-reply-at, .atk-reply-to) .atk-nick")
      if (!nick) continue
      nick.classList.toggle("comment-admin-name", isAdminBadge(replyTo.badge_name))
      if (!friendSites && replyTo.link) loadFriendSites()
      const url = URL.canParse(replyTo.link) ? new URL(replyTo.link) : undefined
      const friend = url && /^https?:$/.test(url.protocol) && !url.username && !url.password &&
        friendSites && findFriendSite(url, friendSites)
      nick.classList.toggle("comment-friend-name", Boolean(friend))
    }
    const replies = new Set<HTMLButtonElement>()
    for (const action of root.querySelectorAll<HTMLElement>(".atk-actions > .atk-common-action-btn")) {
      const label = action.textContent?.trim() || ""
      const reply = ["回复", "回覆", "Reply"].includes(label)
      const vote = action.dataset.commentVote === "true" || /^(赞同|共鸣|讚同|Vote|Upvote)(?:\s|\(|$)/i.test(label)
      action.classList.toggle("comment-inline-action", reply || vote)
      if (!reply && !vote) continue
      const header = action.closest(".atk-main")?.querySelector<HTMLElement>(":scope > .atk-header")
      if (!header) continue
      let controls = header.querySelector<HTMLElement>(":scope > .comment-header-actions")
      if (!controls) {
        controls = document.createElement("div")
        controls.className = "comment-header-actions"
        header.append(controls)
      }
      if (reply) {
        let button = controls.querySelector<HTMLButtonElement>(".comment-reply-button")
        if (!button) {
          button = document.createElement("button")
          button.type = "button"
          button.className = "comment-reply-button"
          button.title = "回复"
          button.setAttribute("aria-label", "回复此评论")
          button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m10 6-6 6 6 6v-4h4a6 6 0 0 1 6 4v-3a5 5 0 0 0-5-5h-5V6Z"/></svg>'
          button.append("回复")
          controls.prepend(button)
        }
        button.onclick = () => action.click()
        replies.add(button)
      }
      if (vote) {
        action.dataset.commentVote = "true"
        const raw = label.match(/\(([\d,]+)\)/)?.[1]?.replaceAll(",", "")
        let state = votes.get(action)
        if (!state) { state = { count: Number(raw || 0), active: false, pending: false }; votes.set(action, state) }
        if (state.pending && changedActions.has(action)) {
          clearTimeout(state.timer); state.pending = false
          if (raw !== undefined) {
            const next = Number(raw)
            state.active = next >= state.count
          } else { showPasswordToast("点赞失败，请重试", true) }
        }
        if (raw !== undefined) state.count = Number(raw)
        setCommentLikes(controls, state.count, {
          active: state.active, pending: state.pending,
          click: () => {
            const current = votes.get(action)!
            if (current.pending) return
            current.pending = true
            current.timer = setTimeout(() => {
              current.pending = false
              showPasswordToast("点赞暂未完成，请重试", true)
              if (root.isConnected) update()
            }, 20000)
            update()
            action.click()
          },
        })
      }
    }
    for (const button of root.querySelectorAll<HTMLButtonElement>(".comment-reply-button")) {
      if (!replies.has(button)) button.remove()
    }
  }
  const observer = new MutationObserver(update)
  observer.observe(root, { childList: true, subtree: true, characterData: true })
  update()
  const preventMentionClick = (event: Event) => {
    if (!(event.target instanceof Element) || !event.target.closest(".atk-reply-at")) return
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  root.addEventListener("click", preventMentionClick, true)
  root.addEventListener("auxclick", preventMentionClick, true)
  return () => {
    friendSitesController.abort()
    observer.disconnect()
    for (const state of votes.values()) clearTimeout(state.timer)
    votes.clear()
    instance.off("list-fetched", finishSorting)
    localLoading?.dispose()
    root.removeEventListener("click", preventMentionClick, true)
    root.removeEventListener("auxclick", preventMentionClick, true)
  }
}

// 保存Artalk实例的引用
let activeCommentLayout:(()=>void)|undefined
let disposeActiveArtalk:(()=>void)|undefined
let artalkInstance: any = null;
let artalkInitializingContainer: HTMLElement | null = null;
let artalkInitializedContainer: HTMLElement | null = null;

// 检查页面是否被加密
const isPageEncrypted = (): boolean => {
  const lockElement = document.getElementById("lock");
  return lockElement !== null;
};

// The page theme is authoritative; never restore an independent Artalk preference.
const syncCommentTheme = () => {
  const isDarkMode = document.documentElement.getAttribute("saved-theme") === "dark"
  if (artalkInstance && typeof artalkInstance.setDarkMode === 'function') {
    try {
      artalkInstance.setDarkMode(isDarkMode)
    } catch (error) {
      console.warn('Could not update Artalk theme:', error)
    }
  }
}
const changeArtalkTheme = () => syncCommentTheme()

// 处理ReaderMode变化
const changeArtalkReaderMode = (e: any) => {
  const mode: string = e.detail.mode
  const artalkContainer = document.getElementById("artalk-comments")
  if (artalkContainer) {
    if (mode === "on") {
      artalkContainer.classList.add("readermode-enabled")
    } else {
      artalkContainer.classList.remove("readermode-enabled")
    }
  }
}

// 初始化ViewImage灯箱功能
const initArtalkImageView = () => {
  // 等待一小段时间确保Artalk图片已渲染
  setTimeout(() => {
    if (window && (window as any).ViewImage) {
      // ViewImage has one global selector. Keep article images in it when Artalk finishes loading.
      (window as any).ViewImage.init('article img, .content img, #artalk-comments img:not(.atk-avatar):not(.atk-emo):not(.atk-item img)');
    } else {
      // 如果ViewImage还未加载，等待其加载后初始化
      const checkViewImage = setInterval(() => {
        if (window && (window as any).ViewImage) {
          clearInterval(checkViewImage);
          (window as any).ViewImage.init('article img, .content img, #artalk-comments img:not(.atk-avatar):not(.atk-emo):not(.atk-item img)');
        }
      }, 100);
      
      // 设置超时以防止无限等待
      setTimeout(() => {
        clearInterval(checkViewImage);
      }, 5000);
    }
  }, 500);
}

// 验证Artalk资源是否真正可用
const isArtalkAvailable = (): boolean => {
  return !!(window as any).Artalk;
};

// 尝试加载Artalk
const tryLoadArtalk = async () => {
  const settingsValues=await readSiteSettings()
  const artalkContainer: HTMLElement | null = document.getElementById("artalk-comments")
  if (!artalkContainer || artalkContainer.hidden || artalkContainer.dataset.driveShareComments === "pending") {
    return;
  }

  // A decrypt event can be delivered more than once after SPA navigation.
  // Only one load/initialization may own a given container.
  if (
    artalkInitializingContainer === artalkContainer ||
    artalkInitializedContainer === artalkContainer
  ) {
    return;
  }

  artalkInitializingContainer = artalkContainer;
  const initializationKey=artalkContainer.dataset.pageKey
  const stopCommentLayout = alignCommentLayout(artalkContainer)
  activeCommentLayout=stopCommentLayout
  const releaseInitialization = () => {
    if (artalkInitializingContainer === artalkContainer) {
      artalkInitializingContainer = null;
    }
  };
  if (window && (window as any).addCleanup) {
    (window as any).addCleanup(releaseInitialization)
    ;(window as any).addCleanup(stopCommentLayout)
  }
  
  // 添加loading类以隐藏容器，避免FOUC
  artalkContainer.classList.add("artalk-loading");
  
  const finishLoading = () => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        artalkContainer.classList.remove("artalk-loading")
      })
    })
  }

  // 动态加载 Artalk CSS。加载期间保持容器隐藏，避免 FOUC。
  const loadArtalkCSS = () => {
    return new Promise<boolean>((resolve) => {
      const server: string = String(settingsValues["api.artalk.publicUrl"] || artalkContainer.getAttribute("data-server") || "")
      const cssUrl: string = `${server}/dist/Artalk.css`
      
      // 检查是否已经加载了相同的CSS
      const existingLink = Array.from(document.querySelectorAll('link[rel="stylesheet"]'))
          // @ts-ignore
        .find((link: HTMLLinkElement) => link.href === cssUrl) as HTMLLinkElement;
        
      if (existingLink) {
        resolve(true)
        return;
      }

      const link: HTMLLinkElement = document.createElement("link")
      link.rel = "stylesheet"
      link.type = "text/css"
      link.href = cssUrl
      link.crossOrigin = "anonymous";
      
      link.onload = () => {
        resolve(true)
      };
      
      link.onerror = () => {
        console.error('Failed to load Artalk CSS');
        resolve(false)
      };
      
      document.head.appendChild(link)
    });
  }

  // 动态加载 Artalk 脚本。它与 CSS 并行下载，但不会提前初始化。
  const loadArtalk = () => {
    if ((window as any).Artalk) return Promise.resolve(true)

    return new Promise<boolean>((resolve) => {
      const loadFallback = () => {
        const fallbackScript: HTMLScriptElement = document.createElement("script")
        fallbackScript.src = "https://cdn.jsdelivr.net/npm/artalk@2.9.1/dist/Artalk.js"
        fallbackScript.crossOrigin = "anonymous"
        fallbackScript.onload = () => resolve(isArtalkAvailable())
        fallbackScript.onerror = () => resolve(false)
        document.head.appendChild(fallbackScript)
      }

      const artalkScript: HTMLScriptElement = document.createElement("script")
      const server: string = String(settingsValues["api.artalk.publicUrl"] || artalkContainer.getAttribute("data-server") || "")
      artalkScript.src = `${server}/dist/Artalk.js`
      artalkScript.crossOrigin = "anonymous"
      artalkScript.onload = () => resolve(isArtalkAvailable())
      artalkScript.onerror = () => {
        console.error("Failed to load Artalk script from server; trying fallback CDN")
        loadFallback()
      }
      document.head.appendChild(artalkScript)
    })
  }

  // 初始化Artalk
  const initArtalk = () => {
    if (!isArtalkAvailable()) {
      console.error("Artalk is not loaded, hiding comment section")
      artalkContainer.style.display = 'none';
      releaseInitialization()
      return
    }

    const server: string = String(settingsValues["api.artalk.publicUrl"] || artalkContainer.getAttribute("data-server") || "")
    const site: string = artalkContainer.getAttribute("data-site") || ""
    const theme: string = artalkContainer.getAttribute("data-theme") || "light"
    const lang: string = artalkContainer.getAttribute("data-lang") || "zh-CN"
    const useBackendConf: boolean = artalkContainer.getAttribute("data-use-backend-conf") === "true"
    const pageKey: string = artalkContainer.getAttribute("data-page-key") || ""
    const pageTitle: string = artalkContainer.getAttribute("data-page-title") || ""
    const requestedAdminOnly = artalkContainer.getAttribute("data-admin-only") === "true"
    
    const currentTheme: string = document.documentElement.getAttribute('saved-theme') || document.documentElement.getAttribute('data-theme') || 'light'
    const isCurrentlyDark: boolean = currentTheme === 'dark'

      // @ts-ignore - Artalk API
      artalkInstance = (window as any).Artalk.init({
        el: "#artalk-comments",
        pageKey: pageKey,
        pageTitle: pageTitle,
        server: server,
        site: site,
        theme: theme,
        lang: lang,
        darkMode: isCurrentlyDark,
        useBackendConf: useBackendConf,
        flatMode: false,
        pagination: { readMore: true, autoLoad: true },
        listFetchParamsModifier: (params: { sort_by?: string }) => { params.sort_by = "vote" },
        avatarURLBuilder: (comment: { email_encrypted?: string; nick?: string; badge_name?: string }) =>
          commentAvatar(comment.email_encrypted?.toLowerCase() || comment.nick || "访客",
            comment.badge_name === "管理员" || comment.badge_name === "拾光者"),
      })
      const stopNotificationTheme = syncArtalkNotificationTheme()
      const stopIdenticons = observeArtalkIdenticons(artalkContainer)
      const stopLabels = observeCommentLabels(artalkContainer, artalkInstance)
      artalkInitializedContainer = artalkContainer
      releaseInitialization()

      const currentArtalkInstance = artalkInstance
      const refreshManagedComments = () => currentArtalkInstance.reload()
      document.addEventListener('comments-admin-changed', refreshManagedComments)
      const stopAdminVerifier = useSiteArtalkAdminVerifier(currentArtalkInstance)
      const stopAdminLogout = observeArtalkAdminLogout(currentArtalkInstance)
      // Artalk initializes asynchronously; its plugins may reset the user until created.
      const syncAdminLogin = () => { void syncArtalkAdminSession(currentArtalkInstance) }
      currentArtalkInstance.on("created", syncAdminLogin)
      let detachedEditor: HTMLElement | undefined
      const syncRestrictedEditor = (open = false) => {
        if (!requestedAdminOnly || !artalkContainer.isConnected) return
        const admin = Boolean(currentArtalkInstance.ctx?.getUser?.().getData?.().is_admin)
        artalkContainer.dataset.adminEditor = String(admin)
        if (admin) {
          if (detachedEditor) { artalkContainer.prepend(detachedEditor); detachedEditor = undefined }
          if (open) currentArtalkInstance.ctx?.editorPlugs?.getEvents?.().trigger("editor-open")
        } else {
          const editor = artalkContainer.querySelector<HTMLElement>(".atk-main-editor")
          if (editor) { detachedEditor = editor; editor.remove() }
        }
      }
      const refreshEditorAccess = () => queueMicrotask(() => syncRestrictedEditor(true))
      const editorObserver = new MutationObserver(() => syncRestrictedEditor())
      if (requestedAdminOnly) editorObserver.observe(artalkContainer, { childList: true, subtree: true })
      currentArtalkInstance.on("created", refreshEditorAccess)
      currentArtalkInstance.on("user-changed", refreshEditorAccess)
      currentArtalkInstance.on("user-changed", notifyArtalkIdentityChange)
      const removeComments = () => artalkContainer.remove()
      const onPageLoaded = (page: { admin_only?: boolean }) => {
        syncCommentTheme()
        if (page?.admin_only !== requestedAdminOnly) {
          removeComments()
          return
        }
        refreshEditorAccess()
        artalkContainer.classList.remove("artalk-admin-only-pending")
      }
      currentArtalkInstance.on("page-loaded", onPageLoaded)

      syncCommentTheme()

      // 初始化ViewImage灯箱功能
      initArtalkImageView();

      let disposed=false
      const dispose=()=>{
          if(disposed)return;disposed=true;stopCommentLayout()
          stopNotificationTheme()
          stopAdminLogout()
          document.removeEventListener('comments-admin-changed', refreshManagedComments)
          stopAdminVerifier()
          stopIdenticons()
          stopLabels()
          currentArtalkInstance.off("page-loaded", onPageLoaded)
          currentArtalkInstance.off("created", refreshEditorAccess)
          currentArtalkInstance.off("created", syncAdminLogin)
          currentArtalkInstance.off("user-changed", refreshEditorAccess)
          currentArtalkInstance.off("user-changed", notifyArtalkIdentityChange)
          editorObserver.disconnect()
          detachedEditor = undefined
          if (artalkInstance === currentArtalkInstance) {
            currentArtalkInstance.destroy?.()
            artalkInstance = null
          }
          if (artalkInitializedContainer === artalkContainer) {
            artalkInitializedContainer = null
          }
      }
      disposeActiveArtalk=dispose
      if(window && (window as any).addCleanup)(window as any).addCleanup(dispose)

    }

    // CSS 与 JS 并行请求；二者就绪后再初始化与显示评论区。
    Promise.all([loadArtalkCSS(), loadArtalk()]).then(([cssLoaded, scriptLoaded]) => {
      if (!cssLoaded || !scriptLoaded) {
        artalkContainer.style.display = "none"
        releaseInitialization()
        console.error("Failed to load Artalk resources")
        return
      }

      if(!artalkContainer.isConnected||artalkContainer.dataset.pageKey!==initializationKey){stopCommentLayout();releaseInitialization();return}
      initArtalk()
      finishLoading()
    })

  // 监听主题和ReaderMode变化
  document.addEventListener("themechange" as any, changeArtalkTheme)
  document.addEventListener("readermodechange" as any, changeArtalkReaderMode)
  
  if (window && (window as any).addCleanup) {
    (window as any).addCleanup(() => {
      document.removeEventListener("themechange" as any, changeArtalkTheme)
      document.removeEventListener("readermodechange" as any, changeArtalkReaderMode)
    })
  }
};

// 检查页面加密状态并在适当时候加载Artalk
const handleArtalkLoading = () => {
  // 如果页面没有被加密，直接加载Artalk
  if (!isPageEncrypted()) {
    const root = document.getElementById("artalk-comments")
    if (root && root.dataset.driveShareComments !== "pending") root.hidden = false
    tryLoadArtalk();
    return;
  }

  // 如果页面被加密，等待解密完成事件
  const encryptedPageContainer = document.getElementById("artalk-comments")
  const onDecryptComplete = () => {
    // 延迟加载，确保内容已完全替换
    setTimeout(() => {
      // Ignore a deferred event from a page that has already been replaced by SPA navigation.
      if (document.getElementById("artalk-comments") === encryptedPageContainer && !isPageEncrypted()) {
        if (encryptedPageContainer) encryptedPageContainer.hidden = false
        tryLoadArtalk();
      }
    }, 100);
  }
  document.addEventListener('decryptComplete', onDecryptComplete, { once: true });

  // The global nav listener persists across Quartz SPA navigation, so remove
  // this page-specific listener when leaving an encrypted page before decrypting.
  if (window && (window as any).addCleanup) {
    (window as any).addCleanup(() => {
      document.removeEventListener('decryptComplete', onDecryptComplete)
    })
  }
};

// 在导航事件中处理Artalk加载
document.addEventListener("nav", handleArtalkLoading);

// Share pages are initialized only after successful access and server-side permissions.
document.addEventListener("drive-share-comments-ready", handleArtalkLoading)

document.addEventListener('repo-comments-reset',()=>{
 disposeActiveArtalk?.();disposeActiveArtalk=undefined;activeCommentLayout?.();activeCommentLayout=undefined
 document.removeEventListener('themechange',changeArtalkTheme);document.removeEventListener('readermodechange',changeArtalkReaderMode)
 artalkInitializingContainer=null;artalkInitializedContainer=null
})
