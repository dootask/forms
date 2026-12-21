import { createFileRoute } from '@tanstack/react-router'
import { handleConvertResponseToTask } from '#/lib/handlers/forms'

export const Route = createFileRoute('/api/forms/$id/responses/$responseId/task')({
  server: {
    handlers: {
      POST: ({
        request,
        params,
      }: {
        request: Request
        params: { id: string; responseId: string }
      }) => handleConvertResponseToTask(request, params.id, params.responseId),
    },
  },
})
