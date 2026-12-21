import React from 'react';

interface PanasunaLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const PanasunaLogo: React.FC<PanasunaLogoProps> = ({
  size = 'md',
  className = '',
}) => {
  const iconSize = size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-11 h-11' : 'w-9 h-9';
  const titleSize =
    size === 'sm' ? 'text-xs' : size === 'lg' ? 'text-base' : 'text-sm';

  return (
    <span className={`inline-flex items-center gap-3 select-none ${className}`}>
      <svg
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${iconSize} shrink-0`}
        aria-hidden="true"
      >
        <rect width="40" height="40" rx="10" fill="#064E3B" />
        <rect x="1.5" y="1.5" width="37" height="37" rx="8.5" stroke="#F59E0B" strokeWidth="1.5" />
        <circle cx="20" cy="20" r="11" stroke="#FBBF24" strokeWidth="1.75" />
        <path
          d="M20 9V31M9 20H31M12.2 12.2L27.8 27.8M27.8 12.2L12.2 27.8"
          stroke="#34D399"
          strokeWidth="1.2"
          strokeOpacity="0.65"
        />
        <circle cx="20" cy="20" r="5.5" fill="#F59E0B" />
        <path
          d="M17.5 17.5H22.5M17.5 20H21.8M19.5 17.5C21.1 17.5 21.6 18.6 21.1 19.6C20.7 20.4 19.5 20.6 18.4 20.6L21.7 23.2"
          stroke="#064E3B"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="flex flex-col items-start leading-tight text-left">
        <span className={`font-display font-extrabold tracking-tight text-slate-900 ${titleSize} whitespace-nowrap`}>
          Chakkaravarthy Finance
        </span>
        <span className="text-[11px] font-semibold tracking-wide text-emerald-800 whitespace-nowrap">
          Maharaaja Finance · Prince Finance
        </span>
      </span>
    </span>
  );
};
