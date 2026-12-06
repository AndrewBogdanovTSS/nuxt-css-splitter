import { colors } from 'consola/utils'
import type { ProcessedFileReport } from '../core/process'

function formatBytes(bytes: number): string {
  if (Math.abs(bytes) < 1000)
    return `${bytes} B`
  return `${(bytes / 1000).toFixed(2)} kB`
}

export function formatReport(report: ProcessedFileReport[]): string {
  const lines: string[] = []

  for (const file of report) {
    if (file.parts.length > 0) {
      const diff = file.transformedSize - file.originalSize
      const ratio = file.originalSize ? (diff / file.originalSize * 100).toFixed(1) : '0'
      lines.push(`${colors.bold(file.file)} ${colors.yellow(formatBytes(file.originalSize))} → ${colors.green(formatBytes(file.transformedSize))} ${colors.gray(`(${ratio}%)`)}`)
      file.parts.forEach((part, index) => {
        const branch = colors.gray(index === file.parts.length - 1 ? '└─' : '├─')
        const label = [part.layer && `@layer ${part.layer}`, part.media && `@media ${part.media}`].filter(Boolean).join(' × ')
          + (part.chunk ? ` (${part.chunk[0]}/${part.chunk[1]})` : '')
        lines.push(`  ${branch} ${colors.cyan(label)} ${colors.gray(part.file)} ${colors.yellow(formatBytes(part.size))} ${colors.gray(`[${part.strategy}]`)}`)
      })
    }
    for (const warning of file.warnings)
      lines.push(`  ${colors.yellow('⚠')} ${colors.gray(file.file)}: ${warning}`)
    for (const conflict of file.conflicts)
      lines.push(`  ${colors.yellow('⚠ cascade')} ${colors.gray(file.file)}: ${conflict}`)
  }

  return lines.join('\n')
}
