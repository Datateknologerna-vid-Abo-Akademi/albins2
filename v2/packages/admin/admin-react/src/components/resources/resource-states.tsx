import { useAdminNavigate } from '../ui/admin-link'
import { Button } from '../ui/button'
import { Card } from '../ui/card'
import { EmptyState } from '../ui/empty-state'

export function ResourceMissing({ resourceName }: { resourceName: string }) {
  const navigate = useAdminNavigate()
  return (
    <Card>
      <EmptyState
        title="Resource not found"
        description={`No resource named "${resourceName}" is exposed to this account. It may have been removed, or your access changed.`}
        action={
          <Button variant="outline" onClick={() => navigate('/')}>
            Back to overview
          </Button>
        }
      />
    </Card>
  )
}

export function ResourceAccessDenied({ resourceLabel }: { resourceLabel: string }) {
  const navigate = useAdminNavigate()
  return (
    <Card>
      <EmptyState
        title="You do not have access"
        description={`Your account cannot view ${resourceLabel.toLowerCase()} right now. Ask an administrator to grant the matching permission.`}
        action={
          <Button variant="outline" onClick={() => navigate('/')}>
            Back to overview
          </Button>
        }
      />
    </Card>
  )
}
