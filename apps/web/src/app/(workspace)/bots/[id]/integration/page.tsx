import { BotIntegration } from '@/components/portal/bot-integration'
import { publicChatEndpoint } from '@/lib/api-config'

export default function IntegrationPage() {
  return <BotIntegration endpoint={publicChatEndpoint()} />
}
