import { createFileRoute } from '@tanstack/react-router'
import {
  handleDeleteForm,
  handleGetForm,
  handleUpdateForm,
} from '#/lib/handlers/forms'

export const Route = createFileRoute('/api/forms/$id')({
  server: {
    handlers: {
      GET: ({ request, params }: { request: Request; params: { id: string } }) =>
        handleGetForm(request, params.id),
      PATCH: ({ request, params }: { request: Request; params: { id: string } }) =>
        handleUpdateForm(request, params.id),
      DELETE: ({ request, params }: { request: Request; params: { id: string } }) =>
        handleDeleteForm(request, params.id),
    },
  },
})
