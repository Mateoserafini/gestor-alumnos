import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { createApiClient } from '../../../core/api/client';
import { deferred, fakeApi, json, session, TEACHER } from '../../../test/fakeApi';
import { useProfile } from '../useProfile';

// Todo inventado.
const ANA = { ...TEACHER, theme: 'light' as 'light' | 'dark' };
const BEA = {
  ...ANA,
  id: '9b2d6c10-1f55-4c8e-8a2e-0d7c4b5a6e22',
  email: 'bea@example.com',
  name: 'Bea Inventada',
};

/** El hook con la cuenta que la prueba le ponga, como se la da `AuthProvider`. */
function setup() {
  const patch = deferred<Response>();
  const fake = fakeApi({ '/auth/refresh': () => session(), '/me': () => patch.promise });
  const client = createApiClient(fake.fetch);
  const hook = renderHook(() => {
    const [saved, setSaved] = useState(ANA);
    return { ...useProfile(client, saved, (next) => setSaved(next)), setSaved };
  });
  const switchTo = (user: typeof ANA) => act(() => hook.result.current.setSaved(user));
  const answer = (user: typeof ANA) =>
    act(async () => patch.resolve(json(200, { data: { user } })));
  return { ...hook, switchTo, answer };
}

describe('lo pendiente de una cuenta', () => {
  it('no se ve en otra', () => {
    const { result, switchTo } = setup();
    act(() => result.current.savePreferences({ theme: 'dark', accentColor: '#3366CC' }));
    expect(result.current.user).toMatchObject({ theme: 'dark', accentColor: '#3366CC' });
    switchTo(BEA);
    expect(result.current.user).toEqual(BEA);
  });

  it('la respuesta de un cambio de nombre no cambia a otra', async () => {
    const { result, switchTo, answer } = setup();
    let saving!: Promise<void>;
    act(() => void (saving = result.current.saveName('Ana Nueva')));
    switchTo(BEA);
    await answer({ ...ANA, name: 'Ana Nueva' });
    await saving;
    expect(result.current.user).toEqual(BEA);
  });

  it('la respuesta de un cambio de tema no cambia a otra', async () => {
    const { result, switchTo, answer } = setup();
    act(() => result.current.savePreferences({ theme: 'dark' }));
    switchTo(BEA);
    await answer({ ...ANA, theme: 'dark' });
    expect(result.current.user).toEqual(BEA);
  });
});
