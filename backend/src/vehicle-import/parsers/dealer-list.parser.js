import { decodeHtml } from './html.js'

const AD_PATH = /^\/([a-z0-9-]+)\/(\d+)\/?$/i

export function parseDealerList(html, baseUrl) {
  const links = new Map()
  const paginationUrls = new Set()
  const dealerUrl = new URL(baseUrl)
  const anchorPattern = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi
  let match

  while ((match = anchorPattern.exec(html)) !== null) {
    const url = new URL(match[1], baseUrl)
    const adMatch = url.pathname.match(AD_PATH)
    if (adMatch) links.set(adMatch[2], { externalId: adMatch[2], url: url.href })
    if (
      url.origin === dealerUrl.origin
      && url.pathname.toLowerCase() === dealerUrl.pathname.toLowerCase()
      && url.searchParams.has('PagingPageSkip')
    ) {
      paginationUrls.add(url.href)
    }
  }

  return { listings: [...links.values()], pages: [...paginationUrls] }
}

export function parseDealerName(html) {
  const match = html.match(/<h[23][^>]*>\s*([^<]*Benzan[^<]*)<\/h[23]>/i)
  return match ? decodeHtml(match[1]) : 'Benzan Auto Import'
}
