'use client'

import { useTransition } from 'react'
import { toast } from 'sonner'

import { deleteRestaurant } from '@/app/admin/actions'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Spinner } from '@/components/ui/spinner'
import { getMenuPath } from '@/lib/restaurants/links'
import type { Restaurant } from '@/lib/restaurants/types'

type DeleteRestaurantDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  restaurant: Restaurant
}

export function DeleteRestaurantDialog({
  open,
  onOpenChange,
  restaurant,
}: DeleteRestaurantDialogProps) {
  const [isPending, startTransition] = useTransition()

  function handleDelete() {
    startTransition(async () => {
      const result = await deleteRestaurant(restaurant.id)
      if (!result) return
      if (!result.ok) {
        toast.error(result.error ?? 'Não foi possível excluir o restaurante.')
        return
      }
      toast.success('Restaurante excluído', { description: restaurant.name })
      onOpenChange(false)
    })
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Excluir {restaurant.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            O link {getMenuPath(restaurant.slug)} e o QR Code deixarão de funcionar. Esta ação não
            pode ser desfeita. Para pausar o cardápio por um tempo, desative o link.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Cancelar</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={handleDelete} disabled={isPending}>
            {isPending && <Spinner aria-label="Excluindo" data-icon="inline-start" />}
            Excluir restaurante
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
