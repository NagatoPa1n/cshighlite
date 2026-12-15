/** CSHighlite logo: orange hexagon with a play mark, optionally followed by the name. */
export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true">
      <path d="M14 2l11 6.5v11L14 26 3 19.5v-11z" fill="#FF5A00" />
      <path d="M11 8.8l8.2 5.2-8.2 5.2z" fill="#0D0D0D" />
    </svg>
  );
}

export default function Logo({ size = 30 }: { size?: number }) {
  return (
    <span className="logo">
      <LogoMark size={size} />
      <span className="wordmark">CS<span>HIGHLITE</span></span>
    </span>
  );
}
