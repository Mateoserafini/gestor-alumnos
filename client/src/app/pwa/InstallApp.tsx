import { Download } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../core/components/Button';
import { promptInstall, useInstallOffer } from './installPrompt';

const isInstalled = () =>
  window.matchMedia?.('(display-mode: standalone)').matches === true ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

// El iPad se presenta como una Mac: se lo distingue por la pantalla táctil.
const isIos = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);

/**
 * "Instalar la app": donde el navegador lo permite abre su aviso; en iPhone y iPad muestra los
 * pasos. Ya instalada, o sin forma de instalar, no muestra nada.
 */
export function InstallApp() {
  const offer = useInstallOffer();
  const [steps, setSteps] = useState(false);
  const ios = isIos();
  if (isInstalled() || (!offer && !ios)) return null;

  return (
    <div className="flex flex-col gap-1">
      <Button
        variant="quiet"
        icon={Download}
        className="justify-start"
        aria-expanded={offer ? undefined : steps}
        onClick={() => (offer ? void promptInstall() : setSteps((shown) => !shown))}
      >
        Instalar la app
      </Button>
      {!offer && steps && (
        <ol className="list-decimal pl-5 text-sm text-ink-2">
          <li>En Safari, tocá «Compartir».</li>
          <li>Elegí «Agregar a inicio».</li>
        </ol>
      )}
    </div>
  );
}
