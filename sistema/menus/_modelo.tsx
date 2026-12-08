import type { MenuProps } from './registry'

/**
 * Modelo de cardápio. Não é publicado: copie para `menus/<slug>.tsx` e registre em `registry.ts`.
 * O cabeçalho com nome, descrição e cor do restaurante já é exibido pela página pública;
 * aqui entra somente o conteúdo do cardápio (categorias, pratos, fotos, modelos 3D etc.).
 */
export default function MenuModelo({ restaurant }: MenuProps) {
  return (
    <section aria-label={`Cardápio de ${restaurant.name}`} className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Categoria</h2>
        <article className="flex items-start justify-between gap-4 rounded-2xl bg-card p-4 ring-1 ring-border">
          <div className="flex min-w-0 flex-col gap-1">
            <h3 className="font-medium">Nome do prato</h3>
            <p className="text-sm leading-relaxed text-muted-foreground">Descrição do prato.</p>
          </div>
          <p className="shrink-0 font-semibold" style={{ color: restaurant.brandColor }}>
            R$ 0,00
          </p>
        </article>
      </div>
    </section>
  )
}
