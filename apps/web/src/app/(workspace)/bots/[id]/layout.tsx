import { BotWorkspace } from '@/components/portal/bot-workspace'
export default async function Layout({
  params,
  children,
}: {
  params: Promise<{ id: string }>
  children: React.ReactNode
}) {
  const { id } = await params
  return (
    <BotWorkspace key={id} id={id}>
      {children}
    </BotWorkspace>
  )
}
