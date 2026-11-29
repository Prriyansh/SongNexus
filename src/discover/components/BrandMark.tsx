import { BRANDS, type BrandId } from "../lib/brands";

type Props = { brand: BrandId; size?: number; decorative?: boolean; bare?: boolean };

/**
 * A music app's mark, unaltered, in its own colour: on a white tile, or bare where it already sits on
 * black or white (Spotify allows its green mark on nothing else). Spotify's mark must be at least 21px,
 * so no mark is drawn smaller than 22px. Decorative beside the app's written name; named otherwise.
 */
export default function BrandMark({ brand, size = 44, decorative = false, bare = false }: Props) {
  const { name, color, path } = BRANDS[brand];
  const mark = bare ? size : Math.max(22, Math.round(size * 0.6));
  const svg = (
    <svg
      viewBox="0 0 24 24"
      width={mark}
      height={mark}
      fill={color}
      {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": name })}
    >
      <path d={path} />
    </svg>
  );
  return bare ? (
    svg
  ) : (
    <span className="dx-brand" style={{ width: size, height: size }}>
      {svg}
    </span>
  );
}
