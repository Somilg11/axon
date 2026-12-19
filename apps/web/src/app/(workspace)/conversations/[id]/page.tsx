import { Conversation } from '@/components/portal/conversation'
export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <>
      <Conversation id={id} />
    </>
  )
}
