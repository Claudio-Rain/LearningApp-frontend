import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// The app ships only the icons it uses (scripts/subset-icons.py). An icon
// written in the code but left out of the subset shows as an empty square, so
// this lists any such icon: run `npm run icons` and commit the result.

const ROOT = resolve(__dirname, '../..')
const NAME = /mdi-[a-z0-9]+(?:-[a-z0-9]+)*/g

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap(name => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return path.includes(join('assets', 'icons')) ? [] : files(path)
    return /\.(vue|ts|js)$/.test(name) ? [path] : []
  })

describe('icon subset', () => {
  it('has every icon the code uses', () => {
    const css = readFileSync(join(ROOT, 'src/assets/icons/mdi-subset.css'), 'utf8')
    const shipped = new Set([...css.matchAll(/\.(mdi-[a-z0-9-]+)::before/g)].map(m => m[1]))
    const full = readFileSync(join(ROOT, 'node_modules/@mdi/font/css/materialdesignicons.css'), 'utf8')
    const isIcon = (name: string) => full.includes(`.${name}::before`)

    const used = new Set(
      ['src', 'background', 'content'].flatMap(d => files(join(ROOT, d))).flatMap(f => readFileSync(f, 'utf8').match(NAME) ?? [])
    )
    const missing = [...used].filter(n => isIcon(n) && !shipped.has(n)).sort()
    expect(missing, 'icons used but not in the subset: run `npm run icons`').toEqual([])
  })
})
