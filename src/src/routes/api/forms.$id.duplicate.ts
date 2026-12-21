import { createFileRoute } from '@tanstack/react-router'
import { handleDuplicateForm } from '#/lib/handlers/forms'

export const Route = createFileRoute('/api/forms/$id/duplicate')({
  server: {
    handlers: {
      POST: ({ request, params }: { request: Request; params: { id: string } }) =>
        handleDuplicateForm(request, params.id),
    },
  },
})
