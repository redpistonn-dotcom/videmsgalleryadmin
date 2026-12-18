import { EmptyState, LinkButton } from '../ui/index.jsx'
import { usePageTitle } from '../lib/hooks.js'

export default function NotFound() {
  usePageTitle('Page not found')
  return <EmptyState icon="search" title="Page not found" action={<LinkButton to="/" variant="primary">Back to dashboard</LinkButton>}>This page does not exist in the admin.</EmptyState>
}
