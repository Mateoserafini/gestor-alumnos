import tseslint from 'typescript-eslint';

/** El SQL sale de las plantillas `sql` de Drizzle, que mandan los valores como parámetros. */
const SAFE_SQL = [
  {
    selector: "MemberExpression[object.name='sql'][property.name='raw']",
    message: 'sql.raw no parametriza: usá la plantilla sql.',
  },
  {
    selector: "ImportSpecifier[imported.name='sql'][local.name!='sql']",
    message: 'No renombres sql: las reglas de SQL lo buscan por ese nombre.',
  },
  {
    selector: "CallExpression[callee.property.name='execute'] > .arguments:not(TaggedTemplateExpression)",
    message: 'execute solo recibe una plantilla sql, nunca un texto armado.',
  },
  {
    selector: "CallExpression[callee.property.name='query']",
    message: 'Sin consultas directas a pg: usá Drizzle.',
  },
];

/** Solo `endpoint` y el manejador de errores responden: así todo pasa por su esquema. */
const ONE_WAY_TO_ANSWER = {
  selector:
    "CallExpression[callee.property.name=/^(json|jsonp|send|sendStatus|sendFile|download|render|redirect|write|end)$/][callee.object.name!='express']",
  message: 'No respondas a mano: devolvé los datos desde un endpoint().',
};

const VALIDATED_INPUT = {
  selector: "MemberExpression[object.name='req'][property.name=/^(body|query|params)$/]",
  message: 'Lo que entra se lee ya validado, de lo que endpoint() le pasa al handler.',
};

const restrict = (...rules) => ({ 'no-restricted-syntax': ['error', ...rules] });
const SERVER_TESTS = ['server/src/**/__tests__/**', 'server/src/test/**'];

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      'playwright-report/**',
      'test-results/**',
      'server/src/db/migrations/**',
      '.claude/**',
      '.agents/**',
      '.hallmark/**',
      '.impeccable/**',
      'odd/**',
      '.vercel/**',
    ],
  },
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  // Cada bloque reemplaza la regla del anterior: por eso repite lo que sigue valiendo.
  {
    files: ['server/src/**/*.ts'],
    // Los CHECK de las migraciones llevan constantes: no admiten parámetros.
    ignores: [...SERVER_TESTS, 'server/src/db/schema/columns.ts'],
    rules: restrict(...SAFE_SQL),
  },
  {
    files: ['server/src/app.ts', 'server/src/core/**/*.ts'],
    ignores: [
      ...SERVER_TESTS,
      'server/src/core/http/endpoint.ts',
      'server/src/core/middleware/error-handler.ts',
    ],
    rules: restrict(...SAFE_SQL, ONE_WAY_TO_ANSWER),
  },
  {
    files: ['server/src/modules/**/*.ts'],
    ignores: SERVER_TESTS,
    rules: restrict(...SAFE_SQL, ONE_WAY_TO_ANSWER, VALIDATED_INPUT),
  },
);
