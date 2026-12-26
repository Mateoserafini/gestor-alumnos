import { z } from 'zod';

// Sin compilar validadores con `Function`: la CSP estricta lo bloquea y lo reporta.
z.config({ jitless: true });
