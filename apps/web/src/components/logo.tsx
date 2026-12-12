// The AREA mark from the mock: a filled and an outlined circle joined by a line.
export function Logo() {
  return (
    <svg
      role="img"
      aria-label="AREA"
      width="40"
      height="18"
      viewBox="0 0 44 20"
      fill="none"
    >
      <circle cx="10" cy="10" r="8" fill="currentColor" />
      <path d="M18 10h8" stroke="currentColor" strokeWidth="2" />
      <circle cx="34" cy="10" r="7" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}
