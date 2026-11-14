export function BrandMark({ className = 'h-9 w-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <rect width="40" height="40" rx="5" fill="#b9583a" />
      <path
        d="M10.5 28V20.5C10.5 16.91 13.41 14 17 14h2c3.59 0 6.5 2.91 6.5 6.5V28"
        fill="none"
        stroke="#fcfaf5"
        strokeWidth="3.4"
        strokeLinecap="round"
      />
      <circle cx="29.5" cy="13.5" r="3" fill="#e0c693" />
      <path
        d="M9 31h22"
        fill="none"
        stroke="#fcfaf5"
        strokeOpacity="0.45"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
