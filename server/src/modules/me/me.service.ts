import type { PublicUser, UpdateMeInput } from '@gestora/shared/auth';
import { getDb } from '../../config/db';
import { UnauthorizedError } from '../../core/errors/app-error';
import { findUserById, updateUser, type UserRow } from '../auth/auth.repository';
import { toPublicUser } from '../auth/auth.service';

/** Un token válido de una cuenta que ya no está no da acceso. */
function profileOf(user: UserRow | undefined): PublicUser {
  if (!user) throw new UnauthorizedError();
  return toPublicUser(user);
}

export async function getProfile(userId: string): Promise<PublicUser> {
  return profileOf(await findUserById(getDb(), userId));
}

export async function updateProfile(userId: string, input: UpdateMeInput): Promise<PublicUser> {
  return profileOf(await updateUser(getDb(), userId, input));
}
