import { createFileRoute } from '@tanstack/react-router'
import { handleSendTestNotification } from '#/lib/handlers/forms'

export const Route = createFileRoute('/api/forms/$id/test-notify')({
  server: {
    handlers: {
      POST: ({ request, params }: { request: Request; params: { id: string } }) =>
        handleSendTestNotification(request, params.id),
    },
  },
})
