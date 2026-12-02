import type { VNode } from "preact"
import { useEffect, useState } from "preact/hooks"

import { t } from "../shared/i18n"
import * as Icon from "./icons"
import { ClipFrame } from "./tips/ClipFrame"
import { say, tipsData } from "./tips/data"

function reducedMotion(): boolean {
  try {
    return matchMedia("(prefers-reduced-motion: reduce)").matches
  } catch {
    // No media queries: it plays.
    return false
  }
}

/** A Tips clip on a tour card: the feature at work (the owner: show it, not only describe it). The app's clip, like
 * the Tips sheet's (ClipFrame); one still frame with Reduce Motion. Before the app has shared it, the card goes
 * without (its words say it all; the Tips sheet is where "open the app once" is said).
 *
 * 2.8 (116), the owner: the clip was a small phone on the card and told nothing. A tap on it opens it large
 * (`onOpen`, ClipBig over the panel); with a mouse (a Mac's panel) the card's own copy is larger too. */
export function TourClip({ name, mouse = false, paused = false, onOpen }: {
  name: string
  mouse?: boolean
  // The large copy is open: this one waits.
  paused?: boolean
  onOpen?: () => void
}): VNode | null {
  const [gone, setGone] = useState(false)
  const data = tipsData()
  if (!data || gone) return null
  const still = reducedMotion()
  return (
    <div class={`cf-guide-clip${mouse ? " mouse" : ""}`}>
      <ClipFrame name={name} lang={say(data.clipLang)} still={still} motion={!still} active={!paused} onMissing={() => setGone(true)} />
      {/* Over the frame: a tap on a frame goes into it, not to the card. */}
      {onOpen && (
        <button type="button" class="cf-guide-clip-open" aria-label={t("tourClipOpen")} title={t("tourClipOpen")} onClick={onOpen}>
          <span class="cf-guide-clip-grow" aria-hidden="true">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" /></svg>
          </span>
        </button>
      )}
    </div>
  )
}

/** A tour card's clip, large over the whole panel: as wide as the panel lets it be, with Close at the top. A tap
 * beside it or Esc closes it too. */
export function ClipBig({ name, onClose }: { name: string; onClose: () => void }): VNode | null {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      e.preventDefault()
      e.stopPropagation()
      onClose()
    }
    window.addEventListener("keydown", key, true)
    return () => window.removeEventListener("keydown", key, true)
  }, [])
  const data = tipsData()
  if (!data) return null
  const still = reducedMotion()
  return (
    <div class="cf-clip-big" role="dialog" aria-modal="true" aria-label={t("tourClipOpen")} onClick={(e) => {
      if (e.target === e.currentTarget) onClose()
    }}>
      <button type="button" class="cf-clip-big-close" aria-label={t("close")} onClick={onClose}><Icon.Close /></button>
      <div class="cf-clip-big-frame">
        <ClipFrame name={name} lang={say(data.clipLang)} still={still} motion={!still} onMissing={onClose} />
      </div>
    </div>
  )
}
