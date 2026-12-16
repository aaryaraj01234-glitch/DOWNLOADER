import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleUpload } from '../lib/handlers.ts';

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  await handleUpload(req, res);
}
