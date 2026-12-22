import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'

const FRONTEND_DIR = path.resolve(import.meta.dirname, '..')
const INDEX_HTML = fs.readFileSync(
  path.join(FRONTEND_DIR, 'index.html'),
  'utf8',
)
const INDEX_CSS = fs.readFileSync(
  path.join(FRONTEND_DIR, 'src', 'index.css'),
  'utf8',
)

describe('mobile viewport and responsive layout rules', () => {
  it('configures safe-area viewport without disabling global browser zoom', () => {
    assert.match(INDEX_HTML, /viewport-fit=cover/)
    assert.doesNotMatch(INDEX_HTML, /user-scalable=no|maximum-scale=1/)
  })

  it('scopes touch-action: none strictly to the interactive graph surface', () => {
    assert.match(INDEX_CSS, /\.plot-grid--interactive,\s*\.plotly-mount\s*\{\s*touch-action:\s*none;/s)
    assert.doesNotMatch(INDEX_CSS, /body\s*\{[^}]*touch-action:\s*none/s)
    assert.doesNotMatch(INDEX_CSS, /\.app-shell\s*\{[^}]*touch-action:\s*none/s)
  })

  it('includes tablet, mobile, and small-phone breakpoints with iOS 16px inputs and dvh sizing', () => {
    assert.match(INDEX_CSS, /@media \(max-width:\s*1024px\)/)
    assert.match(INDEX_CSS, /@media \(max-width:\s*680px\)/)
    assert.match(INDEX_CSS, /@media \(max-width:\s*430px\)/)
    assert.match(INDEX_CSS, /@media \(max-width:\s*360px\)/)
    assert.match(INDEX_CSS, /100dvh/)
    assert.match(INDEX_CSS, /env\(safe-area-inset-/)
    assert.match(INDEX_CSS, /font-size:\s*16px/)
    assert.match(INDEX_CSS, /@media \(prefers-reduced-motion:\s*reduce\)/)
  })

  it('includes accessible mode-selector styles and resets parametric editor indentation', () => {
    assert.match(INDEX_CSS, /\.mode-selector\s*\{[^}]*repeat\(auto-fit,\s*minmax\(84px,\s*1fr\)\)/)
    assert.match(INDEX_CSS, /\.mode-selector-button:focus-visible\s*\{/)
    assert.match(INDEX_CSS, /\.parametric-editor \.equation-error/)
  })
})
