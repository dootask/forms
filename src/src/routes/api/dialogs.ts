import { createFileRoute } from '@tanstack/react-router'
import { handleListDialogs } from '#/lib/handlers/forms'

export const Route = createFileRoute('/api/dialogs')({
  server: {
    handlers: {
      GET: ({ request }: { request: Request }) => handleListDialogs(request),
    },
  },
})
