import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleThumbnail } from '../lib/handlers.ts';

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  await handleThumbnail(req, res);
}
