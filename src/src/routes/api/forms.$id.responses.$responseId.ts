import { createFileRoute } from '@tanstack/react-router'
import {
  handleDeleteResponse,
  handleGetResponse,
} from '#/lib/handlers/forms'

export const Route = createFileRoute('/api/forms/$id/responses/$responseId')({
  server: {
    handlers: {
      GET: ({
        request,
        params,
      }: {
        request: Request
        params: { id: string; responseId: string }
      }) => handleGetResponse(request, params.id, params.responseId),
      DELETE: ({
        request,
        params,
      }: {
        request: Request
        params: { id: string; responseId: string }
      }) => handleDeleteResponse(request, params.id, params.responseId),
    },
  },
})
