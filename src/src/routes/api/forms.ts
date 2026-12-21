import { createFileRoute } from '@tanstack/react-router'
import { handleCreateForm, handleListForms } from '#/lib/handlers/forms'

export const Route = createFileRoute('/api/forms')({
  server: {
    handlers: {
      GET: ({ request }: { request: Request }) => handleListForms(request),
      POST: ({ request }: { request: Request }) => handleCreateForm(request),
    },
  },
})
