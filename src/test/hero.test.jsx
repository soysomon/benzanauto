import { describe, expect, it } from 'vitest'
import { getSlideAdvanceDelay } from '../components/home/Hero'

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
