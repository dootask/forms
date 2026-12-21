import { createFileRoute } from '@tanstack/react-router'
import { handleGetPublicForm } from '#/lib/handlers/public'

export const Route = createFileRoute('/api/public/$token')({
  server: {
    handlers: {
      GET: ({ request, params }: { request: Request; params: { token: string } }) =>
        handleGetPublicForm(request, params.token),
    },
  },
})
