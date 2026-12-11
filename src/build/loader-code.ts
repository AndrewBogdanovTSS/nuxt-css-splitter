import type { SplitManifest } from '../core/types'
import type { ClientManifest } from '../client/loader'
import { LOADER_FUNCTION } from '../client/loader.generated'

export function toClientManifest(manifest: SplitManifest): ClientManifest {
  const client: ClientManifest = {}
  for (const [source, parts] of Object.entries(manifest)) {
    client[source] = parts.map((part) => {
      if (part.renderBlocking && part.strategy === 'js')
        return [part.file, part.strategy, part.media ?? '', 1]
      return part.media ? [part.file, part.strategy, part.media] : [part.file, part.strategy]
    })
  }
  return client
}

/** Inline `<script>` contents: the loader called with the client manifest. */
export function getLoaderCode(manifest: SplitManifest): string {
  const json = JSON.stringify(toClientManifest(manifest)).replace(/</g, '\\u003c')
  return `${LOADER_FUNCTION}(${json})`
}
