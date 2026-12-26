import { createApp } from './app';
import { getEnv } from './config/env';

// Las variables se validan al arrancar: falla acá y no en el primer pedido.
const { PORT } = getEnv();

createApp().listen(PORT, () => {
  console.log(`API escuchando en http://localhost:${PORT}/api/v1`);
});
