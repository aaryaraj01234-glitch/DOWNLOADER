import type { IncomingMessage, ServerResponse } from 'node:http';
import { handlePreview } from '../lib/handlers.ts';

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
): Promise<void> {
  await handlePreview(req, res);
}
