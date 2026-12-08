'use client'

import { Radio } from '@base-ui/react/radio'
import { Check } from 'lucide-react'
import { useId } from 'react'

import { FieldError, FieldLegend, FieldSet } from '@/components/ui/field'
import { RadioGroup } from '@/components/ui/radio-group'
import { BRAND_COLORS, getBrandColorName, prefersLightText } from '@/lib/restaurants/brand'
import { cn } from '@/lib/utils'

type BrandColorPickerProps = {
  value: string
  onChange: (value: string) => void
  error?: string
}

export function BrandColorPicker({ value, onChange, error }: BrandColorPickerProps) {
  const legendId = useId()

  return (
    <FieldSet data-invalid={error ? true : undefined}>
      <FieldLegend id={legendId} variant="label">
        Cor da marca{' '}
        <span className="font-normal text-muted-foreground">· {getBrandColorName(value)}</span>
      </FieldLegend>
      <RadioGroup
        value={value}
        onValueChange={(nextValue) => onChange(String(nextValue))}
        aria-labelledby={legendId}
        className="flex flex-wrap gap-3"
      >
        {BRAND_COLORS.map((color) => (
          <Radio.Root
            key={color.value}
            value={color.value}
            aria-label={color.name}
            className="flex size-9 items-center justify-center rounded-full ring-offset-2 ring-offset-popover transition-shadow focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring data-checked:ring-2 data-checked:ring-foreground"
            style={{ backgroundColor: color.value }}
          >
            <Radio.Indicator
              className={cn(
                'flex',
                prefersLightText(color.value) ? 'text-primary-foreground' : 'text-foreground',
              )}
            >
              <Check aria-hidden="true" className="size-4" />
            </Radio.Indicator>
          </Radio.Root>
        ))}
      </RadioGroup>
      <FieldError>{error}</FieldError>
    </FieldSet>
  )
}
