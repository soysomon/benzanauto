import { render, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { MediaBackground, getSlideAdvanceDelay } from '../components/home/Hero'

describe('getSlideAdvanceDelay', () => {
  it('uses the declared duration for image slides', () => {
    expect(getSlideAdvanceDelay({ type: 'image', duration: 5500 })).toBe(5500)
  })

  it('advances YouTube slides ten seconds before the detected end', () => {
    expect(getSlideAdvanceDelay({ type: 'youtube', videoId: 'abc123' }, 64_000)).toBe(54_000)
  })

  it('falls back to the default YouTube window when metadata is not ready yet', () => {
    expect(getSlideAdvanceDelay({ type: 'youtube', videoId: 'abc123' })).toBe(50_000)
  })

  it('avoids cutting extremely short videos too aggressively', () => {
    expect(getSlideAdvanceDelay({ type: 'youtube', videoId: 'abc123' }, 12_000)).toBe(6_000)
  })
})

describe('MediaBackground YouTube lifecycle', () => {
  it('does not recreate the YouTube player when duration metadata updates local state', async () => {
    const playerConstructor = vi.fn()
    const onGoTo = vi.fn()

    class MockPlayer {
      constructor(node, options) {
        playerConstructor()
        this.node = node
        this.options = options
        this.iframe = document.createElement('iframe')
        this.node.appendChild(this.iframe)

        queueMicrotask(() => {
          this.options.events.onReady?.({ target: this })
        })
      }

      mute() {}

      playVideo() {
        this.options.events.onStateChange?.({
          target: this,
          data: window.YT.PlayerState.PLAYING,
        })
      }

      getDuration() {
        return 64
      }

      getIframe() {
        return this.iframe
      }

      destroy() {
        this.iframe.remove()
      }
    }

    window.YT = {
      Player: MockPlayer,
      PlayerState: {
        PLAYING: 1,
        ENDED: 0,
      },
    }

    render(<MediaBackground current={2} onGoTo={onGoTo} />)

    await waitFor(() => {
      expect(playerConstructor).toHaveBeenCalledTimes(1)
    })

    await new Promise((resolve) => window.setTimeout(resolve, 25))
    expect(playerConstructor).toHaveBeenCalledTimes(1)
  })
})
