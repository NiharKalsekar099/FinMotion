export function BrandMark({size = 20}: {size?: number}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect x="2" y="2" width="16" height="16" rx="4" stroke="#D6DBF0" strokeWidth="1.5" fill="#FFFFFF" />
      <path d="M6.5 13V7H12.5" stroke="#111827" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="13" cy="13" r="2" fill="#2563EB" />
    </svg>
  );
}
