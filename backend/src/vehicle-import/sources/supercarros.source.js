const DEFAULT_HEADERS = Object.freeze({
  accept: 'text/html,application/xhtml+xml',
  'user-agent': 'BenzanAutoInventoryImporter/1.0 (+https://benzanauto.com)',
})

export class SupercarrosSource {
  constructor({ dealerUrl, fetchImpl = fetch, timeoutMs = 15_000, minRequestIntervalMs = 1_250 }) {
    this.dealerUrl = dealerUrl
    this.fetch = fetchImpl
    this.timeoutMs = timeoutMs
    this.minRequestIntervalMs = minRequestIntervalMs
    this.lastRequestAt = 0
  }

  async fetchHtml(url) {
    const elapsed = Date.now() - this.lastRequestAt
    if (elapsed < this.minRequestIntervalMs) await sleep(this.minRequestIntervalMs - elapsed)
    this.lastRequestAt = Date.now()
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs)
    try {
      const response = await this.fetch(url, { headers: DEFAULT_HEADERS, signal: controller.signal, redirect: 'follow' })
      if (response.status === 429) {
        const retryAfter = Number.parseInt(response.headers.get('retry-after'), 10)
        await sleep(Number.isFinite(retryAfter) ? retryAfter * 1_000 : 30_000)
        return this.fetchHtml(url)
      }
      if (!response.ok) throw new Error(`Supercarros respondió ${response.status} para ${url}`)
      const contentType = response.headers.get('content-type') ?? ''
      if (!contentType.includes('text/html')) throw new Error(`Respuesta inesperada (${contentType}) para ${url}`)
      return response.text()
    } finally {
      clearTimeout(timeout)
    }
  }
}

function sleep(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}
