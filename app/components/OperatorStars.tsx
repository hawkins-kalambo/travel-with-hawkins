/** "★ 4.6 (12)": an operator's rating from past travellers, shown once it has enough ratings. */
export default function OperatorStars({ rating, className = "" }: { rating: { average: number; count: number } | null | undefined; className?: string }) {
  if (!rating) return null;
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-slate-700 ${className}`}
      aria-label={`Rated ${rating.average.toFixed(1)} out of 5 by ${rating.count} travellers`}
      title={`${rating.count} traveller ratings`}
    >
      <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 text-amber-500" fill="currentColor" aria-hidden="true">
        <path d="M10 1.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L10 14.9l-5.2 2.7 1-5.8L1.5 7.7l5.9-.9L10 1.5z" />
      </svg>
      {rating.average.toFixed(1)}
      <span className="font-normal text-slate-500">({rating.count})</span>
    </span>
  );
}
