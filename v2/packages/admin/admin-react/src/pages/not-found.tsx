import { useAdminNavigate } from '../components/ui/admin-link'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { EmptyState } from '../components/ui/empty-state'

export default function NotFoundPage() {
  const navigate = useAdminNavigate()

  return (
    <Card>
      <EmptyState
        title="Page not found"
        description="That address does not match any admin screen. It may have been removed, or the link may be incomplete."
        action={
          <Button variant="outline" onClick={() => navigate('/')}>
            Back to overview
          </Button>
        }
      />
    </Card>
  )
}
