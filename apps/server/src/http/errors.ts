import type { FastifyError, FastifyInstance } from 'fastify';
import { HttpError } from '../lib/errors.js';

export function registerErrorHandling(app: FastifyInstance): void {
  app.setErrorHandler((err: FastifyError | HttpError, req, reply) => {
    if (err instanceof HttpError)
      return reply
        .status(err.status)
        .send({ error: err.code, message: err.message !== err.code ? err.message : undefined });
    if ('statusCode' in err && err.statusCode && err.statusCode < 500) {
      return reply.status(err.statusCode).send({ error: err.code ?? 'bad_request', message: err.message });
    }
    req.log.error({ err }, 'unhandled error');
    return reply.status(500).send({ error: 'internal_error' });
  });

  app.setNotFoundHandler((req, reply) => {
    if (req.raw.url?.startsWith('/api/') || req.raw.url?.startsWith('/uploads/'))
      return reply.status(404).send({ error: 'not_found' });
    // SPA fallback for client-side routes.
    if (req.method === 'GET' && typeof reply.sendFile === 'function') return reply.sendFile('index.html');
    return reply.status(404).send({ error: 'not_found' });
  });
}
