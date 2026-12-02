// A lit-up part's place in the panel (the tour's and the guide's frames, Tour.tsx), and whether two readings of it
// are the same place. On their own, so the tests can load them without the panel.

export interface Hole {
  top: number
  left: number
  width: number
  height: number
}

/** The same places, to half a point (a rectangle read twice can differ in its last digits). */
export function sameHoles(a: Hole[], b: Hole[]): boolean {
  const near = (x: number, y: number) => Math.abs(x - y) < 0.5
  return a.length === b.length && a.every((h, i) => near(h.top, b[i].top) && near(h.left, b[i].left) && near(h.width, b[i].width) && near(h.height, b[i].height))
}

/** Whether any two lit-up parts cross (2.8 (116), the owner: «Watch this page…» and «Watching» lie one under the
 *  other in the "…" menu, and their two rings, each a little wider than its row, crossed). Parts that cross are lit as
 *  one: a single ring around them all. */
export function partsCross(parts: Hole[]): boolean {
  for (let i = 0; i < parts.length; i++) {
    for (let j = i + 1; j < parts.length; j++) {
      const a = parts[i]
      const b = parts[j]
      if (a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height) return true
    }
  }
  return false
}
