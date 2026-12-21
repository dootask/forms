import { createFileRoute } from '@tanstack/react-router'
import {
  handleListResponses,
  handleSubmitResponseAuthenticated,
} from '#/lib/handlers/forms'

export const Route = createFileRoute('/api/forms/$id/responses')({
  server: {
    handlers: {
      GET: ({ request, params }: { request: Request; params: { id: string } }) =>
        handleListResponses(request, params.id),
      POST: ({ request, params }: { request: Request; params: { id: string } }) =>
        handleSubmitResponseAuthenticated(request, params.id),
    },
  },
})
