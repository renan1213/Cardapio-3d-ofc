import { ChefHat, Clock } from 'lucide-react'

import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'

/** Placeholder shown until the restaurant's menu content is published. */
export function MenuComingSoon() {
  return (
    <Empty className="flex-none border bg-card py-10">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <ChefHat />
        </EmptyMedia>
        <EmptyTitle className="text-base">Cardápio em preparação</EmptyTitle>
        <EmptyDescription>
          Estamos organizando os pratos. Em breve você poderá conferir tudo por aqui.
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}

export function MenuUnavailable() {
  return (
    <Empty className="flex-none border bg-card py-10">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Clock />
        </EmptyMedia>
        <EmptyTitle className="text-base">Cardápio temporariamente indisponível</EmptyTitle>
        <EmptyDescription>
          Este cardápio está pausado. Para atualizar o cadastro ou pedir a reativação,
          fale com a equipe responsável.
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}
