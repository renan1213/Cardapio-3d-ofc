'use client'

import { Trash2, TriangleAlert } from 'lucide-react'
import { type FormEvent, useState, useTransition } from 'react'
import { toast } from 'sonner'

import { createRestaurant, updateRestaurant } from '@/app/admin/actions'
import { BrandColorPicker } from '@/components/admin/brand-color-picker'
import { RestaurantMonogram } from '@/components/restaurant-monogram'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from '@/components/ui/input-group'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { DEFAULT_BRAND_COLOR } from '@/lib/restaurants/brand'
import { EXTERNAL_MENU, getMenuPath } from '@/lib/restaurants/links'
import { SLUG_MAX_LENGTH, sanitizeSlugInput, slugify } from '@/lib/restaurants/slug'
import type { Restaurant } from '@/lib/restaurants/types'
import {
  DESCRIPTION_MAX_LENGTH,
  NAME_MAX_LENGTH,
  type RestaurantFieldErrors,
} from '@/lib/restaurants/validation'
import { menuExperiences } from '@/menus/experiences'

type RestaurantFormDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  restaurant: Restaurant | null
  baseUrl: string | null
  onRequestDelete: (restaurant: Restaurant) => void
}

export function RestaurantFormDialog({
  open,
  onOpenChange,
  restaurant,
  baseUrl,
  onRequestDelete,
}: RestaurantFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <RestaurantForm
          key={restaurant?.id ?? 'new'}
          restaurant={restaurant}
          baseUrl={baseUrl}
          onSaved={() => onOpenChange(false)}
          onRequestDelete={onRequestDelete}
        />
      </DialogContent>
    </Dialog>
  )
}

type RestaurantFormProps = {
  restaurant: Restaurant | null
  baseUrl: string | null
  onSaved: () => void
  onRequestDelete: (restaurant: Restaurant) => void
}

function RestaurantForm({ restaurant, baseUrl, onSaved, onRequestDelete }: RestaurantFormProps) {
  const [name, setName] = useState(restaurant?.name ?? '')
  // While creating, the link follows the name until the user edits it directly.
  const [customSlug, setCustomSlug] = useState<string | null>(restaurant?.slug ?? null)
  const [menuSource, setMenuSource] = useState(
    restaurant?.externalMenuUrl ? EXTERNAL_MENU : restaurant?.menuKey ?? '',
  )
  const [externalMenuUrl, setExternalMenuUrl] = useState(restaurant?.externalMenuUrl ?? '')
  const [description, setDescription] = useState(restaurant?.description ?? '')
  const [brandColor, setBrandColor] = useState(restaurant?.brandColor ?? DEFAULT_BRAND_COLOR)
  const [errors, setErrors] = useState<RestaurantFieldErrors>({})
  const [isPending, startTransition] = useTransition()

  const slug = customSlug ?? slugify(name)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)

    startTransition(async () => {
      const result = restaurant
        ? await updateRestaurant(restaurant.id, formData)
        : await createRestaurant(formData)
      if (!result) return

      if (!result.ok) {
        setErrors(result.fieldErrors ?? {})
        if (result.error) toast.error(result.error)
        return
      }

      toast.success(restaurant ? 'Alterações salvas' : 'Restaurante adicionado', {
        description: name.trim(),
      })
      onSaved()
    })
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-6">
      <DialogHeader className="flex-row items-center gap-3">
        <RestaurantMonogram name={name} brandColor={brandColor} size="sm" />
        <div className="flex min-w-0 flex-col gap-1">
          <DialogTitle>{restaurant ? 'Editar restaurante' : 'Novo restaurante'}</DialogTitle>
          <DialogDescription>
            {restaurant
              ? 'As mudanças aparecem na página pública assim que você salvar.'
              : 'O link fixo e o QR Code são gerados automaticamente.'}
          </DialogDescription>
        </div>
      </DialogHeader>

      <FieldGroup>
        <Field data-invalid={errors.name ? true : undefined}>
          <FieldLabel htmlFor="restaurant-name">Nome do restaurante</FieldLabel>
          <Input
            id="restaurant-name"
            name="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={NAME_MAX_LENGTH}
            placeholder="Ex.: Cantina da Nonna"
            autoComplete="off"
            required
            aria-invalid={errors.name ? true : undefined}
          />
          <FieldError>{errors.name}</FieldError>
        </Field>

        <Field data-invalid={errors.slug ? true : undefined}>
          <FieldLabel htmlFor="restaurant-slug">Endereço público</FieldLabel>
          <InputGroup>
            <InputGroupAddon>
              <InputGroupText className="font-mono">/cardapio/</InputGroupText>
            </InputGroupAddon>
            <InputGroupInput
              id="restaurant-slug"
              name="slug"
              value={slug}
              onChange={(event) => setCustomSlug(sanitizeSlugInput(event.target.value))}
              maxLength={SLUG_MAX_LENGTH}
              placeholder="nome-do-restaurante"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
              aria-invalid={errors.slug ? true : undefined}
              aria-describedby="restaurant-slug-preview"
              className="font-mono"
            />
          </InputGroup>
          {errors.slug ? (
            <FieldError>{errors.slug}</FieldError>
          ) : (
            <FieldDescription id="restaurant-slug-preview" className="font-mono text-xs break-all">
              {baseUrl}
              {getMenuPath(slug || 'nome-do-restaurante')}
            </FieldDescription>
          )}
          {restaurant && slug !== restaurant.slug && (
            <Alert variant="destructive">
              <TriangleAlert />
              <AlertTitle>O link atual vai parar de funcionar</AlertTitle>
              <AlertDescription>
                QR Codes já impressos com {getMenuPath(restaurant.slug)} deixarão de abrir o
                cardápio.
              </AlertDescription>
            </Alert>
          )}
        </Field>

        <Field data-invalid={errors.menuKey ? true : undefined}>
          <FieldLabel htmlFor="restaurant-menu">Cardápio vinculado</FieldLabel>
          <select
            id="restaurant-menu"
            name="menuKey"
            value={menuSource}
            onChange={(event) => setMenuSource(event.target.value)}
            className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring"
            aria-invalid={errors.menuKey ? true : undefined}
            aria-describedby={errors.menuKey ? 'restaurant-menu-error' : undefined}
          >
            <option value="">Escolher mais tarde</option>
            <option value={EXTERNAL_MENU}>Usar link de cardápio</option>
            {menuExperiences.map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
          <FieldError id="restaurant-menu-error">{errors.menuKey}</FieldError>
        </Field>

        {menuSource === EXTERNAL_MENU && (
          <Field data-invalid={errors.externalMenuUrl ? true : undefined}>
            <FieldLabel htmlFor="restaurant-external-menu">Link do cardápio</FieldLabel>
            <Input
              id="restaurant-external-menu"
              name="externalMenuUrl"
              value={externalMenuUrl}
              onChange={(event) => setExternalMenuUrl(event.target.value)}
              type="url"
              placeholder="https://seurestaurante.com.br/cardapio"
              maxLength={2048}
              required
              aria-invalid={errors.externalMenuUrl ? true : undefined}
              aria-describedby="restaurant-external-menu-help"
            />
            <FieldDescription id="restaurant-external-menu-help">
              Cole o endereço em que o cardápio já está publicado.
            </FieldDescription>
            <FieldError>{errors.externalMenuUrl}</FieldError>
          </Field>
        )}

        <Field data-invalid={errors.paymentDueDate ? true : undefined}>
          <FieldLabel htmlFor="restaurant-payment-due-date">
            Próximo vencimento
            <span className="font-normal text-muted-foreground">(opcional)</span>
          </FieldLabel>
          <Input
            id="restaurant-payment-due-date"
            name="paymentDueDate"
            type="date"
            min="0001-01-01"
            max="9999-12-31"
            defaultValue={restaurant?.paymentDueDate ?? ''}
            className="min-w-0"
            aria-invalid={errors.paymentDueDate ? true : undefined}
            aria-describedby="restaurant-payment-due-date-description"
          />
          <FieldDescription id="restaurant-payment-due-date-description">
            Use a data do próximo pagamento combinado.
          </FieldDescription>
          <FieldError>{errors.paymentDueDate}</FieldError>
        </Field>

        <Field data-invalid={errors.description ? true : undefined}>
          <FieldLabel htmlFor="restaurant-description">
            Descrição curta
            <span className="font-normal text-muted-foreground">(opcional)</span>
          </FieldLabel>
          <Textarea
            id="restaurant-description"
            name="description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={DESCRIPTION_MAX_LENGTH}
            rows={2}
            placeholder="Ex.: Massas artesanais desde 1998"
            aria-invalid={errors.description ? true : undefined}
          />
          {errors.description ? (
            <FieldError>{errors.description}</FieldError>
          ) : (
            <FieldDescription>
              Aparece abaixo do nome na página pública · {description.length}/
              {DESCRIPTION_MAX_LENGTH}
            </FieldDescription>
          )}
        </Field>

        <BrandColorPicker value={brandColor} onChange={setBrandColor} error={errors.brandColor} />
        <input type="hidden" name="brandColor" value={brandColor} />
      </FieldGroup>

      <DialogFooter>
        {restaurant && (
          <Button
            type="button"
            variant="destructive"
            className="sm:mr-auto"
            onClick={() => onRequestDelete(restaurant)}
            disabled={isPending}
          >
            <Trash2 data-icon="inline-start" />
            Excluir
          </Button>
        )}
        <DialogClose render={<Button type="button" variant="outline" />}>Cancelar</DialogClose>
        <Button type="submit" disabled={isPending}>
          {isPending && <Spinner aria-label="Salvando" data-icon="inline-start" />}
          {restaurant ? 'Salvar alterações' : 'Adicionar restaurante'}
        </Button>
      </DialogFooter>
    </form>
  )
}
