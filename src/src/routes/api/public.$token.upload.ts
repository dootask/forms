import { createFileRoute } from '@tanstack/react-router'
import { handlePublicUpload } from '#/lib/handlers/uploads'

export const Route = createFileRoute('/api/public/$token/upload')({
  server: {
    handlers: {
      POST: ({ request, params }: { request: Request; params: { token: string } }) =>
        handlePublicUpload(request, params.token),
    },
  },
})
