import { isListed } from "../util/contentVisibility"
import { i18n } from "../i18n"
import { FullSlug, joinSegments, pathToRoot } from "../util/path"
import { CSSResourceToStyleElement, JSResourceToScriptElement } from "../util/resources"
import { googleFontHref, googleFontSubsetHref } from "../util/theme"
import { QuartzComponent, QuartzComponentConstructor, QuartzComponentProps } from "./types"
import { unescapeHTML } from "../util/escape"
import { CustomOgImagesEmitterName } from "../plugins/emitters/ogImage"
export default (() => {
  const Head: QuartzComponent = ({
    cfg,
    fileData,
    isArticlePage,
    externalResources,
    ctx,
  }: QuartzComponentProps) => {
    const titleSuffix = cfg.pageTitleSuffix ?? ""
    const title = fileData.slug === "index" ? cfg.pageTitle :
      (fileData.frontmatter?.title ?? i18n(cfg.locale).propertyDefaults.title) + titleSuffix
    const description =
      fileData.frontmatter?.description?.trim() ||
      (isArticlePage && !fileData.frontmatter?.passphrase && fileData.frontmatter?.ai_summary?.trim()) ||
      (fileData.frontmatter?.passphrase ? i18n(cfg.locale).pages.encryptedContent.defaultDescription :
        unescapeHTML(fileData.description?.trim() || i18n(cfg.locale).propertyDefaults.description))
    const socialDescription = fileData.frontmatter?.socialDescription?.trim() || description

    const { css, js, additionalHead } = externalResources

    const url = new URL(`https://${cfg.baseUrl ?? "example.com"}`)
    const path = url.pathname as FullSlug
    const baseDir = ["403", "404"].includes(fileData.slug ?? "") ? path : pathToRoot(fileData.slug!)
    const iconPath = "/favicon.ico?v=profile-20261111"

    const slug = fileData.slug
    const listed = isListed(fileData, cfg)
    const robots = !listed ? "noindex, nofollow" :
      cfg.passProtected?.enabled && fileData.frontmatter?.passphrase ? "noindex" : undefined
    const canonical = cfg.baseUrl && slug && listed &&
      !["site-404", "403", "404", "observatory/index"].includes(slug)
      ? new URL("/" + slug.replace(/(^|\/)index$/, "$1").split("/").map(encodeURIComponent).join("/"), url).href
      : undefined

    let structuredData
    if (canonical && !robots) {
      if (slug === "index") {
        structuredData = { "@context": "https://schema.org", "@type": "WebSite", name: cfg.pageTitle, url: canonical }
      } else if (isArticlePage) {
        structuredData = {
          "@context": "https://schema.org",
          "@type": "BlogPosting",
          url: canonical,
          headline: fileData.frontmatter?.title ?? title,
          datePublished: fileData.dates?.created.toISOString(),
          dateModified: fileData.dates?.modified.toISOString(),
          author: { "@type": "Person", name: "GoblinCwl", url: new URL("/about", url).href },
        }
      }
    }

    const socialUrl = canonical ?? (slug === "404" ? url.href : joinSegments(url.href, slug!))

    const usesCustomOgImage = ctx.cfg.plugins.emitters.some(
      (e) => e.name === CustomOgImagesEmitterName,
    )
    const ogImageDefaultPath = `https://${cfg.baseUrl}/static/og-image.png`

    return (
      <head>
        {robots && <meta name="robots" content={robots} />}
        <title>{title}</title>
        {canonical && <link rel="canonical" href={canonical} />}
        <meta charSet="utf-8" />
        {structuredData && <script type="application/ld+json" dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, "\\u003c"),
        }} />}
        {cfg.theme.fontOrigin === "local" && [
          "6xK3dSBYKcSV-LCoeQqfX1RYOo3aPw.ttf",
          "6xKydSBYKcSV-LCoeQqfX1RYOo3i54rAkA.ttf",
          "JqzK5SSPQuCQF3t8uOwiUL-taUTtarVKQ9vZ6pJJWlMNIsEATw.ttf",
          "JqzK5SSPQuCQF3t8uOwiUL-taUTtarVKQ9vZ6pJJWlMNxcYATw.ttf",
        ].map((font) => (
          <link rel="preload" href={joinSegments(baseDir, "static/fonts/site", font)} as="font" type="font/ttf" crossOrigin="anonymous" />
        ))}
        {cfg.theme.cdnCaching && cfg.theme.fontOrigin === "googleFonts" && (
          <>
            <link rel="preconnect" href="https://fonts.googleapis.com" />
            <link rel="preconnect" href="https://fonts.gstatic.com" />
            <link rel="stylesheet" href={googleFontHref(cfg.theme)} />
            {cfg.theme.typography.title && (
              <link rel="stylesheet" href={googleFontSubsetHref(cfg.theme, cfg.pageTitle)} />
            )}
          </>
        )}
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover"
        />

        <meta name="og:site_name" content={cfg.pageTitle}></meta>
        <meta property="og:title" content={title} />
        <meta property="og:type" content="website" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={title} />
        <meta name="twitter:description" content={socialDescription} />
        <meta property="og:description" content={socialDescription} />
        <meta property="og:image:alt" content={socialDescription} />

        {!usesCustomOgImage && (
          <>
            <meta property="og:image" content={ogImageDefaultPath} />
            <meta property="og:image:url" content={ogImageDefaultPath} />
            <meta name="twitter:image" content={ogImageDefaultPath} />
            <meta
              property="og:image:type"
              content="image/png"
            />
          </>
        )}

        {cfg.baseUrl && (
          <>
            <meta property="twitter:domain" content={cfg.baseUrl}></meta>
            <meta property="og:url" content={socialUrl}></meta>
            <meta property="twitter:url" content={socialUrl}></meta>
          </>
        )}

        <link rel="icon" type="image/x-icon" href={iconPath} />
        <meta name="description" content={description} />
        <meta name="generator" content="Quartz" />

        {css.map((resource) => CSSResourceToStyleElement(resource, true))}
        {js
          .filter((resource) => resource.loadTime === "beforeDOMReady")
          .map((res) => JSResourceToScriptElement(res, true))}
        {additionalHead.map((resource) => {
          if (typeof resource === "function") {
            return resource(fileData)
          } else {
            return resource
          }
        })}
      </head>
    )
  }

  return Head
}) satisfies QuartzComponentConstructor
