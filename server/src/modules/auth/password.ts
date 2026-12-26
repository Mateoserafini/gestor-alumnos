import bcrypt from 'bcryptjs';

export const PASSWORD_COST = 12;

export const hashPassword = (plain: string, cost: number) => bcrypt.hash(plain, cost);

export const verifyPassword = (plain: string, hash: string) => bcrypt.compare(plain, hash);

/**
 * Hash que ninguna contraseña cumple, con el mismo costo que los reales: comparar contra él hace
 * que el login tarde lo mismo exista o no el email.
 */
export const unmatchableHash = (cost: number) =>
  `$2b$${String(cost).padStart(2, '0')}$${'.'.repeat(53)}`;
