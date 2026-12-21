import { createFileRoute } from '@tanstack/react-router'
import { handleUpdateFormStatus } from '#/lib/handlers/forms'

export const Route = createFileRoute('/api/forms/$id/status')({
  server: {
    handlers: {
      PATCH: ({ request, params }: { request: Request; params: { id: string } }) =>
        handleUpdateFormStatus(request, params.id),
    },
  },
})
