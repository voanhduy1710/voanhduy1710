/**
 * The endpoints Vercel BotID guards. The browser part (src/instrumentation-client.ts) and the server part (lib/botCheck.ts) must
 * name the same routes and the same level, or BotID refuses everybody.
 */
export const BOT_CHECK_LEVEL = 'basic' as const
export const BOT_ROUTES = ['/api/contact', '/api/chat'].map((path) => ({ path, method: 'POST', advancedOptions: { checkLevel: BOT_CHECK_LEVEL } }))
