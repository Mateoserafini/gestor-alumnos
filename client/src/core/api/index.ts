import { createApiClient } from './client';

/** El cliente de la app: uno solo, porque guarda el access token. */
export const api = createApiClient();
