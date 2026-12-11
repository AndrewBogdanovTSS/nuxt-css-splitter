import { colors } from 'consola/utils'
import { DEFAULT_HEIGHT, getWidthRanges } from '../devtools/media'
import type { WidthRanges } from '../devtools/media'
import { VIEWPORTS, getViewportTotals, memoSize } from './viewports'
import type { ProcessResult, ProcessedFileReport } from '../core/process'

function formatBytes(bytes: number): string {
  if (Math.abs(bytes) < 1000)
    return `${bytes} B`
  return `${(bytes / 1000).toFixed(2)} kB`
}

/** `[js, render-blocking, preload]`, `[js, auto: interaction-only]` */
export function formatStrategy(part: { strategy: string, renderBlocking?: boolean, preload?: boolean, auto?: string }): string {
  return [part.strategy, part.renderBlocking && 'render-blocking', part.preload && 'preload', part.auto && `auto: ${part.auto}`].filter(Boolean).join(', ')
}

function formatRanges(ranges: WidthRanges): string {
  if (ranges.length === 0)
    return 'none'
  if (ranges.length === 1 && ranges[0]![0] === 0 && ranges[0]![1] === null)
    return 'all widths'
  return ranges.map(([from, to]) => to === null ? `${from}px+` : `${from}-${to}px`).join(', ')
}

/**
 * Screen widths that load a merged part, with a mouse and on a touch screen:
 * `mouse: all widths, touch: 0-1440px`. A merged part that loads everywhere saves nothing.
 */
export function formatMergedWidths(media: string): string {
  const env = { type: 'screen' as const, colorScheme: 'light' as const, height: DEFAULT_HEIGHT }
  const mouse = getWidthRanges(media, { ...env, pointer: 'fine' })
  const touch = getWidthRanges(media, { ...env, pointer: 'coarse' })
  const unknown = mouse.unknown || touch.unknown ? ' (some features unknown, the browser decides)' : ''
  return `mouse: ${formatRanges(mouse.ranges)}, touch: ${formatRanges(touch.ranges)}${unknown}`
}

/** `@media (a) (3.40 kB < minSize 4.10 kB) moved anyway: it used to override @media (b), which is moved.` */
export function formatForced(part: { layer?: string, media?: string, size: number, minSize: number, by: string[] }): string {
  const label = [part.layer && `@layer ${part.layer}`, part.media && `@media ${part.media}`].filter(Boolean).join(' × ')
  const by = part.by.join(', ')
  return `${label} (${formatBytes(part.size)} < minSize ${formatBytes(part.minSize)}) moved anyway: it used to override ${by}, ${part.by.length > 1 ? 'which are' : 'which is'} moved.`
}

export function formatReport(report: ProcessedFileReport[]): string {
  const lines: string[] = []

  for (const file of report) {
    if (file.parts.length > 0) {
      const diff = file.transformedSize - file.originalSize
      const ratio = file.originalSize ? (diff / file.originalSize * 100).toFixed(1) : '0'
      lines.push(`${colors.bold(file.file)} ${colors.yellow(formatBytes(file.originalSize))} → ${colors.green(formatBytes(file.transformedSize))} ${colors.gray(`(${ratio}%)`)}`)
      file.parts.forEach((part, index) => {
        const last = index === file.parts.length - 1
        const branch = colors.gray(last ? '└─' : '├─')
        const label = [part.layer && `@layer ${part.layer}`, part.media && `@media ${part.media}`].filter(Boolean).join(' × ')
          + (part.chunk ? ` (${part.chunk[0]}/${part.chunk[1]})` : '')
        lines.push(`  ${branch} ${colors.cyan(label)} ${colors.gray(part.file)} ${colors.yellow(formatBytes(part.size))} ${colors.gray(`[${formatStrategy(part)}]`)}`)
        const indent = `  ${colors.gray(last ? '  ' : '│ ')}   `
        if (part.merged && part.media)
          lines.push(indent + colors.gray(`merged, loaded at ${formatMergedWidths(part.media)}`))
        if (part.interleavedWith?.length)
          lines.push(indent + colors.gray(`own file: interleaved with ${part.interleavedWith.join(', ')} in the source`))
      })
    }
    for (const part of file.forced)
      lines.push(`  ${colors.blue('ℹ minSize')} ${colors.gray(file.file)}: ${formatForced(part)}`)
    for (const pair of file.reordered)
      lines.push(`  ${colors.yellow('⚠ order')} ${colors.gray(file.file)}: ${pair.earlier} now loads after ${pair.later} (orderCheck: 'selector')`)
    for (const warning of file.warnings)
      lines.push(`  ${colors.yellow('⚠')} ${colors.gray(file.file)}: ${warning}`)
    for (const conflict of file.conflicts)
      lines.push(`  ${colors.yellow('⚠ cascade')} ${colors.gray(file.file)}: ${conflict}`)
  }

  return lines.join('\n')
}

/**
 * gzip size of the CSS loaded with the app at a few viewports: applied before the first paint,
 * applied by the loader (possibly after it), downloaded at low priority without applying.
 * `css`: every CSS file of the bundle before the split; `initial`: the files loaded with the app.
 */
export function formatViewportSummary(result: ProcessResult, css: Record<string, string>, initial: string[]): string {
  if (initial.length === 0)
    return ''
  const size = memoSize()
  const lines = [colors.bold('Initial CSS per viewport (gzip):')]
  for (const viewport of VIEWPORTS) {
    const totals = getViewportTotals(result, css, initial, viewport, size)
    const name = `${viewport.name} ${viewport.width}px${viewport.pointer === 'coarse' ? ' touch' : ''}`.padEnd(20)
    lines.push(`  ${name} ${colors.green(formatBytes(totals.blocking))} render-blocking`
      + `, ${colors.yellow(formatBytes(totals['after-paint']))} after first paint`
      + (totals['low-priority'] ? `, ${formatBytes(totals['low-priority'])} downloaded unused` : '')
      + colors.gray(`, ${formatBytes(totals.off)} not loaded`))
  }
  return lines.join('\n')
}
