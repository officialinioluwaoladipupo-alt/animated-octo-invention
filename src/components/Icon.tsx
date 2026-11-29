type IconProps = { className?: string };

export function ArrowUpRight({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M17.25 15.25V6.75H8.75"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M17 7L6.75 17.25"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ChevronDown({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M20.03 9.53 12.53 17.03a.75.75 0 0 1-1.06 0L3.97 9.53a.75.75 0 1 1 1.06-1.06L12 15.44l6.97-6.97a.75.75 0 1 1 1.06 1.06Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function Instagram({ className }: IconProps) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true" className={className}>
      <path
        d="M9.625 0H4.375A4.375 4.375 0 0 0 0 4.375v5.25A4.375 4.375 0 0 0 4.375 14h5.25A4.375 4.375 0 0 0 14 9.625v-5.25A4.375 4.375 0 0 0 9.625 0Zm3.0625 9.625a3.063 3.063 0 0 1-3.0625 3.0625H4.375A3.063 3.063 0 0 1 1.3125 9.625v-5.25A3.063 3.063 0 0 1 4.375 1.3125h5.25a3.063 3.063 0 0 1 3.0625 3.0625v5.25Z"
        fill="currentColor"
      />
      <path
        d="M7 3.5A3.5 3.5 0 1 0 10.5 7 3.504 3.504 0 0 0 7 3.5Zm0 5.688A2.188 2.188 0 1 1 9.188 7 2.19 2.19 0 0 1 7 9.188Z"
        fill="currentColor"
      />
      <path
        d="M10.762 2.772a.466.466 0 1 0 0 .933.466.466 0 0 0 0-.933Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function Plus({ className }: IconProps) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path d="M2.5 8h11M8 2.5v11" stroke="currentColor" strokeWidth="1.333" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
