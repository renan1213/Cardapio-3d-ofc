import { SearchX, Store } from 'lucide-react'

import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'

export function NoRestaurants() {
  return (
    <Empty className="flex-none border bg-card py-10">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Store />
        </EmptyMedia>
        <EmptyTitle className="text-base">Nenhum restaurante ainda</EmptyTitle>
        <EmptyDescription>
          Adicione o primeiro restaurante para gerar o link fixo e o QR Code do cardápio.
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}

export function NoSearchResults({ query, hasPaymentFilter }: { query: string; hasPaymentFilter: boolean }) {
  return (
    <Empty className="flex-none border bg-card py-10">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <SearchX />
        </EmptyMedia>
        <EmptyTitle className="text-base">Nenhum resultado</EmptyTitle>
        <EmptyDescription>
          {hasPaymentFilter
            ? 'Nenhum restaurante corresponde aos filtros selecionados.'
            : `Nenhum restaurante corresponde a “${query}”. Confira a grafia ou busque pelo link.`}
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}
