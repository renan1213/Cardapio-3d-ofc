# Central de cardápios

A equipe entra em `/admin` com a senha da central. Cada restaurante tem um link público e um QR Code em PNG ou SVG. Na Brasa Burger, o cliente abre o cardápio original com fotos, busca e realidade aumentada. Ao desativar o link no painel, a página pública mostra automaticamente que o cardápio está indisponível, inclusive quando já está aberta. O link direto da experiência também consulta o status do restaurante.

## Configuração local

Use Node.js 22 ou superior e um PostgreSQL. Execute os comandos a partir da raiz do repositório.

```sh
npm ci
cd sistema
corepack pnpm install --frozen-lockfile
cp .env.example .env.local
```

Preencha `DATABASE_URL` e `ADMIN_PASSWORD` no arquivo `.env.local`. Em produção, configure `SITE_URL` com o endereço HTTPS que deve aparecer nos links e QR Codes.

```sh
npm run db:migrate
npm run dev
```

A migração também funciona sobre o banco já usado pela central original. Ela preserva os cadastros, sessões e dados existentes. O cardápio é compilado a partir do Vite sempre que você inicia o servidor de desenvolvimento ou cria um build da central.

## Cadastrar a Brasa Burger

1. Abra `/admin` e adicione **Brasa Burger** com o link `brasa-burger`.
2. Em **Cardápio vinculado**, escolha **Brasa Burger — Cardápio 3D**.
3. Use **Abrir** ou **QR Code** para acessar `/cardapio/brasa-burger`.
4. Use o controle **Ativo/Inativo** para pausar ou liberar o link.

Cada restaurante pode ser cadastrado antes de ter um cardápio pronto. Os itens, preços e fotos da Brasa Burger continuam no projeto Vite. O painel gerencia o cadastro, o vínculo e o acesso público.

## Vincular um cardápio publicado em outro site

Em **Cardápio vinculado**, escolha **Usar link de cardápio** e cole o endereço em **Link do cardápio**. Compartilhe com o restaurante o **Endereço público** do cadastro ou o QR Code. Quando o link estiver ativo, a página pública mostra o botão **Abrir cardápio**. Pausar o cadastro bloqueia o acesso pelo link e pelo QR gerados pela central. O endereço do outro site é controlado por quem publicou aquele cardápio.

## Acompanhar vencimentos

Preencha **Próximo vencimento** ao cadastrar ou editar um restaurante. Use o filtro
**Filtrar por vencimento** para ver os pagamentos em dia, perto de vencer, atrasados
ou com a data ainda em aberto. **Perto de vencer** inclui hoje e os próximos 7 dias,
pelo horário de São Paulo. Atualize a data após confirmar o pagamento. A equipe
continua decidindo quando pausar ou reativar o cardápio.

## Publicar na Vercel

Use `sistema` como **Root Directory** do projeto Next.js e habilite a inclusão dos arquivos fora da pasta raiz durante o build. A central usa o código Vite na raiz do mesmo repositório. Configure as variáveis de produção e execute a migração no banco correspondente antes de liberar o painel. Sirva a central em HTTPS para a câmera funcionar em celulares compatíveis.

O QR Code antigo da Brasa Burger aponta para a raiz do domínio Vercel existente. Para mantê-lo, sirva a central nesse mesmo domínio, configure `LEGACY_BRASA_ROOT=1` antes do deploy e vincule o cardápio no painel. Assim, `/` e os atalhos antigos levam ao cadastro da Brasa Burger e passam pelo mesmo controle de acesso. O deploy Vite independente, enquanto estiver acessível em outro endereço público, serve uma cópia fora do controle do painel.
