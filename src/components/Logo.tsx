export function EduPathLogo({
  size = 34,
  showText = true,
  className = '',
}: {
  size?: number;
  showText?: boolean;
  className?: string;
}) {
  return (
    <div className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="edupathGrad" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#2563EB" />
            <stop offset="55%" stopColor="#4F46E5" />
            <stop offset="100%" stopColor="#7C3AED" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="36" height="36" rx="10" fill="url(#edupathGrad)" />
        {/* Graduation cap mortarboard */}
        <path
          d="M20 9.5L8.5 15L20 20.5L31.5 15L20 9.5Z"
          stroke="white"
          strokeWidth="1.9"
          strokeLinejoin="round"
          fill="rgba(255,255,255,0.16)"
        />
        {/* Cap base / AI circuit stem */}
        <path
          d="M13 17.5V23.2C13 24.8 16.1 26.8 20 26.8C23.9 26.8 27 24.8 27 23.2V17.5"
          stroke="white"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        {/* AI network nodes & links */}
        <path d="M30 15.8V23.5" stroke="white" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="30" cy="25.5" r="2" fill="#93C5FD" stroke="white" strokeWidth="1.2" />
        <circle cx="20" cy="30.5" r="2" fill="#C4B5FD" stroke="white" strokeWidth="1.2" />
        <circle cx="11.5" cy="27.5" r="1.7" fill="#93C5FD" />
        <path
          d="M13.2 26.8L18.2 29.8M21.8 29.8L28.2 26.3"
          stroke="rgba(255,255,255,0.75)"
          strokeWidth="1.3"
          strokeLinecap="round"
        />
      </svg>
      {showText && (
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
          EduPath AI
        </span>
      )}
    </div>
  );
}
