import { createFileRoute } from '@tanstack/react-router'
import { handleToggleSubscription } from '#/lib/handlers/forms'

export const Route = createFileRoute('/api/forms/$id/subscription')({
  server: {
    handlers: {
      POST: ({ request, params }: { request: Request; params: { id: string } }) =>
        handleToggleSubscription(request, params.id),
    },
  },
})
