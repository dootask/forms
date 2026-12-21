import { createFileRoute } from '@tanstack/react-router'
import { handleListTemplates } from '#/lib/handlers/forms'

export const Route = createFileRoute('/api/templates')({
  server: {
    handlers: {
      GET: ({ request }: { request: Request }) => handleListTemplates(request),
    },
  },
})
