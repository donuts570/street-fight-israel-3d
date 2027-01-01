import { router, json, error } from '@appdeploy/sdk';
import { gameRoutes } from './game';
import { realtimeSubscriptionRoutes } from './realtime-subscribers';
export const handler = router({ 'GET /api/_healthcheck': [async () => json({ message: 'Success' })], ...realtimeSubscriptionRoutes, ...gameRoutes });
