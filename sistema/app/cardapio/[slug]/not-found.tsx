import { SearchX } from 'lucide-react'

import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'

export default function MenuNotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-12">
      <Empty className="w-full max-w-md flex-none border bg-card py-10">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <SearchX />
          </EmptyMedia>
          <h1 className="text-base font-medium tracking-tight">Cardápio não encontrado</h1>
          <EmptyDescription>
            Confira se o link está correto ou escaneie o QR Code novamente.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    </main>
  )
}
