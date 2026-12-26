/** Hueco con la forma de lo que se está cargando; dale tamaño con `className`. */
export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={`animate-pulse rounded-field bg-paper-3 motion-reduce:animate-none ${className}`}
    />
  );
}
