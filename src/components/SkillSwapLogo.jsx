/**
 * Minimal geometric SkillSwap logo mark (crystal blue + emerald green swap nodes).
 */
export default function SkillSwapLogo({ size = 32 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="ss-crystal" x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#38bdf8" />
          <stop offset="1" stopColor="#2563eb" />
        </linearGradient>
        <linearGradient id="ss-emerald" x1="36" y1="0" x2="0" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#10b981" />
          <stop offset="1" stopColor="#059669" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="32" height="32" rx="10" fill="#121926" stroke="#243249" strokeWidth="1.5" />
      <path d="M11 14H22L18.5 10.5" stroke="url(#ss-crystal)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M25 22H14L17.5 25.5" stroke="url(#ss-emerald)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
