import { useId, type CSSProperties, type ReactNode } from 'react';

type Tile = {
  value: string;
  name: string;
  content: ReactNode;
  className: string;
  style?: CSSProperties;
};

/** Grupo de radios nativos dibujados como fichas: las flechas del teclado vienen del navegador. */
export function RadioTiles({
  label,
  value,
  onChange,
  disabled,
  tiles,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  tiles: Tile[];
}) {
  const group = useId();
  return (
    <fieldset disabled={disabled} className="min-w-0 disabled:opacity-55">
      <legend className="mb-1 text-sm font-semibold">{label}</legend>
      <div className="grid w-fit grid-cols-6 gap-2">
        {tiles.map((tile) => (
          <label key={tile.value} title={tile.name} className="group relative cursor-pointer has-disabled:cursor-not-allowed">
            <input
              type="radio"
              name={group}
              value={tile.value}
              checked={tile.value === value}
              onChange={() => onChange(tile.value)}
              className="peer sr-only"
            />
            <span
              style={tile.style}
              className={`flex size-11 items-center justify-center rounded-field border peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent group-hover:border-ink ${tile.className}`}
            >
              {tile.content}
            </span>
            <span className="sr-only">{tile.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
