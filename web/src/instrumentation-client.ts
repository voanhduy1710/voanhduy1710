import { initBotId } from 'botid/client/core'
import { BOT_ROUTES } from '@/lib/botRoutes'

// Only in builds made on Vercel: elsewhere the challenge script does not exist, and waiting for it would break the form.
if (process.env.NEXT_PUBLIC_BOT_CHECK === '1') initBotId({ protect: BOT_ROUTES })
