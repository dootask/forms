import { createFileRoute } from '@tanstack/react-router'
import { handleExportCsv } from '#/lib/handlers/forms'

export const Route = createFileRoute('/api/forms/$id/export')({
  server: {
    handlers: {
      GET: ({ request, params }: { request: Request; params: { id: string } }) =>
        handleExportCsv(request, params.id),
    },
  },
})
