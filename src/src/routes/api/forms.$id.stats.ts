import { createFileRoute } from '@tanstack/react-router'
import { handleGetFormStats } from '#/lib/handlers/forms'

export const Route = createFileRoute('/api/forms/$id/stats')({
  server: {
    handlers: {
      GET: ({ request, params }: { request: Request; params: { id: string } }) =>
        handleGetFormStats(request, params.id),
    },
  },
})
