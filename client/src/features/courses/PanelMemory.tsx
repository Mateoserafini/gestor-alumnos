import { createContext, useContext, useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { Notice } from '../../core/components/Notice';

type Memory = {
  /** La dirección del panel como la dejó, con sus filtros. */
  panelPath: string;
  /** Avisa un fallo del panel cuando ella ya salió de él; sin mensaje, saca el aviso. */
  reportLost: (message?: string) => void;
};

const MemoryContext = createContext<Memory>({ panelPath: '/', reportLost: () => {} });

export const usePanelMemory = () => useContext(MemoryContext);

/** Lo del panel que sigue valiendo al pasar a otra pantalla. Se olvida al cerrar la sesión. */
export function PanelMemory() {
  const { pathname, search } = useLocation();
  const [filters, setFilters] = useState('');
  const [lost, setLost] = useState<string>();
  if (pathname === '/' && search !== filters) setFilters(search);

  return (
    <MemoryContext value={{ panelPath: `/${filters}`, reportLost: setLost }}>
      <Outlet />
      {lost && (
        <Notice tone="error" floating onDismiss={() => setLost(undefined)}>
          {lost}
        </Notice>
      )}
    </MemoryContext>
  );
}
