import { updateMeInputSchema, userResponseSchema } from '@gestora/shared/auth';
import { endpoint } from '../../core/http/endpoint';
import { getUserId } from '../../core/middleware/require-auth';
import { getProfile, updateProfile } from './me.service';

export const show = endpoint({ response: userResponseSchema }, async ({ req }) => ({
  data: { user: await getProfile(getUserId(req)) },
}));

export const update = endpoint(
  { body: updateMeInputSchema, response: userResponseSchema },
  async ({ req, body }) => ({ data: { user: await updateProfile(getUserId(req), body) } }),
);
