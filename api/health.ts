import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleHealth } from '../lib/handlers.ts';

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  handleHealth(req, res);
}
