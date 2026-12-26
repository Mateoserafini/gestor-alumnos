import { z } from 'zod';

/** Envoltorios de las respuestas de la API. */
export const apiErrorSchema = z.object({
  error: z.object({ code: z.string(), message: z.string(), details: z.array(z.unknown()) }),
});

/** Un elemento de `details` que señala un campo del pedido. */
export const fieldIssueSchema = z.object({
  path: z.array(z.union([z.string(), z.number()])),
  message: z.string(),
});

export type ApiError = z.infer<typeof apiErrorSchema>;

export interface HealthResponse {
  data: { status: 'ok' | 'degraded'; db: 'up' | 'down' };
}
