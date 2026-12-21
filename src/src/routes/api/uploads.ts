import { createFileRoute } from '@tanstack/react-router'
import { handleAuthUpload } from '#/lib/handlers/uploads'

export const Route = createFileRoute('/api/uploads')({
  server: {
    handlers: {
      POST: ({ request }: { request: Request }) => handleAuthUpload(request),
    },
  },
})
