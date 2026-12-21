import { createFileRoute } from '@tanstack/react-router'
import { handleSubmitPublicForm } from '#/lib/handlers/public'

export const Route = createFileRoute('/api/public/$token/submit')({
  server: {
    handlers: {
      POST: ({ request, params }: { request: Request; params: { token: string } }) =>
        handleSubmitPublicForm(request, params.token),
    },
  },
})
