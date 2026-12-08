'use client'

import { Download, TriangleAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'

import { RestaurantMonogram } from '@/components/restaurant-monogram'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Spinner } from '@/components/ui/spinner'
import { createQrCode, downloadBlob, qrCodeToPngBlob, qrCodeToSvg } from '@/lib/qr-code'
import { getMenuUrl } from '@/lib/restaurants/links'
import type { Restaurant } from '@/lib/restaurants/types'

type QrCodeDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  restaurant: Restaurant
  baseUrl: string
}

export function QrCodeDialog({ open, onOpenChange, restaurant, baseUrl }: QrCodeDialogProps) {
  const menuUrl = getMenuUrl(baseUrl, restaurant.slug)
  const qrCode = useMemo(() => createQrCode(menuUrl), [menuUrl])
  const [isExportingPng, setIsExportingPng] = useState(false)
  const fileName = `qrcode-${restaurant.slug}`

  async function handleDownloadPng() {
    setIsExportingPng(true)
    try {
      downloadBlob(await qrCodeToPngBlob(qrCode), `${fileName}.png`)
      toast.success('QR Code baixado', { description: `${fileName}.png` })
    } catch {
      toast.error('Não foi possível gerar o arquivo PNG.')
    } finally {
      setIsExportingPng(false)
    }
  }

  function handleDownloadSvg() {
    downloadBlob(new Blob([qrCodeToSvg(qrCode)], { type: 'image/svg+xml' }), `${fileName}.svg`)
    toast.success('QR Code baixado', { description: `${fileName}.svg` })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-sm">
        <DialogHeader className="flex-row items-center gap-3">
          <RestaurantMonogram name={restaurant.name} brandColor={restaurant.brandColor} size="sm" />
          <div className="flex min-w-0 flex-col gap-1">
            <DialogTitle>QR Code do cardápio</DialogTitle>
            <DialogDescription className="truncate">{restaurant.name}</DialogDescription>
          </div>
        </DialogHeader>

        <div className="flex flex-col items-center gap-3">
          <div className="w-full max-w-64 rounded-2xl bg-card p-2 ring-1 ring-border">
            <svg
              role="img"
              aria-label={`QR Code que abre ${menuUrl}`}
              viewBox={`0 0 ${qrCode.dimension} ${qrCode.dimension}`}
              shapeRendering="crispEdges"
              className="aspect-square w-full"
            >
              <rect width={qrCode.dimension} height={qrCode.dimension} className="fill-card" />
              <path d={qrCode.path} className="fill-foreground" />
            </svg>
          </div>
          <p className="w-full text-center font-mono text-sm break-all text-muted-foreground">
            {menuUrl}
          </p>
          {!restaurant.isActive && (
            <Alert>
              <TriangleAlert />
              <AlertTitle>Link desativado</AlertTitle>
              <AlertDescription>
                Quem escanear verá o aviso de cardápio indisponível até você reativar o link.
              </AlertDescription>
            </Alert>
          )}
          <p className="text-center text-xs leading-relaxed text-muted-foreground">
            PNG para o dia a dia. SVG para gráficas e impressões grandes.
          </p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={handleDownloadSvg}>
            <Download data-icon="inline-start" />
            Baixar SVG
          </Button>
          <Button onClick={handleDownloadPng} disabled={isExportingPng}>
            {isExportingPng ? (
              <Spinner aria-label="Gerando arquivo" data-icon="inline-start" />
            ) : (
              <Download data-icon="inline-start" />
            )}
            Baixar PNG
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
