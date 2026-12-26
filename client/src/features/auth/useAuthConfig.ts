import { authConfigResponseSchema } from '@gestora/shared/auth';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from './AuthProvider';

/** Qué se puede usar en este server: registro y recuperación por mail, y Google. */
export function useAuthConfig() {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['auth', 'config'],
    queryFn: async () => (await client.request('/auth/config', authConfigResponseSchema)).data,
  });
}
