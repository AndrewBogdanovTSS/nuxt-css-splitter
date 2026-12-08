import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'pathe'

import { REPORT_VERSION } from './report'
import type { DevtoolsReport } from './report'

/**
 * Where `nuxt build` stores its report for the DevTools tab: in the project's
 * `node_modules/.cache`, outside of `buildDir` (cleared by builds) and of the published output.
 */
export function getReportPath(rootDir: string): string {
  return join(rootDir, 'node_modules/.cache/nuxt-css-splitter/report.json')
}

export function writeBuildReport(path: string, report: DevtoolsReport): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(report))
}

/** Modification time of the stored report (ms), `0` when there is none. */
export function getBuildReportTime(path: string): number {
  try {
    return statSync(path).mtimeMs
  }
  catch {
    return 0
  }
}

/** The stored report, or `undefined` when there is none or it was written by another version. */
export function readBuildReport(path: string): DevtoolsReport | undefined {
  try {
    const report = JSON.parse(readFileSync(path, 'utf8')) as DevtoolsReport
    return report.version === REPORT_VERSION ? report : undefined
  }
  catch {
    return undefined
  }
}
