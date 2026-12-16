import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleResolve } from '../lib/handlers.ts';

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
): Promise<void> {
  await handleResolve(req, res);
}
