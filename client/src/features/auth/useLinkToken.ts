import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

/** El token del link viene en el fragmento: se lee una vez y se saca de la barra y del historial. */
export function useLinkToken(): string {
  const { pathname, hash } = useLocation();
  const navigate = useNavigate();
  const [token] = useState(() => new URLSearchParams(hash.slice(1)).get('token') ?? '');

  useEffect(() => {
    if (hash) navigate(pathname, { replace: true });
  }, [pathname, hash, navigate]);

  return token;
}
