import { TEST_DATABASE_URL } from './database-url';

// Siempre gestor_test: los tests truncan tablas y nunca pueden tocar gestor_dev.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = TEST_DATABASE_URL;
