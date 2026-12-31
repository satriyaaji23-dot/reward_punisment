export default function RateRing({ value }: { value: number | string }) {
  const rate = Math.min(100, Math.max(0, Number(value) || 0));
  return (
    <svg aria-hidden="true" viewBox="0 0 40 40" className="h-9 w-9 sm:h-12 sm:w-12 shrink-0 -rotate-90 text-emerald-600 dark:text-emerald-400" fill="none" strokeWidth="4">
      <circle cx="20" cy="20" r="17" stroke="currentColor" opacity=".14" />
      <circle cx="20" cy="20" r="17" stroke="currentColor" pathLength="100"
        strokeDasharray={`${rate} 100`} />
    </svg>
  );
}
