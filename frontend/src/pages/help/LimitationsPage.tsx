import { Markdown } from '../../components/Markdown'
import limitations from '../../content/limitations.md?raw'

export function LimitationsPage() {
  return <Markdown text={limitations} />
}
