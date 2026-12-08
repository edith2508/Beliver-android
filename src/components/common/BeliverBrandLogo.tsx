import React, { useState } from 'react';

interface BeliverBrandLogoProps {
  className?: string;
  alt?: string;
  roundedClassName?: string;
}

export function BeliverBrandLogo({
  className = 'w-9 h-9',
  alt = 'BELIVER logo with designer B and growth arrow',
  roundedClassName = 'rounded-xl',
}: BeliverBrandLogoProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (imgFailed) {
    return (
      <svg
        viewBox="0 0 512 512"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${className} ${roundedClassName} shrink-0`}
        role="img"
        aria-label={alt}
      >
        <defs>
          <linearGradient id="beliverFallbackBg" x1="0" y1="0" x2="512" y2="512" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#221E6B" />
            <stop offset="100%" stopColor="#0D0B30" />
          </linearGradient>
          <linearGradient id="beliverFallbackArrow" x1="150" y1="310" x2="390" y2="105" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#3B82F6" />
            <stop offset="50%" stopColor="#06B6D4" />
            <stop offset="100%" stopColor="#10B981" />
          </linearGradient>
        </defs>
        <rect width="512" height="512" rx="112" fill="url(#beliverFallbackBg)" />
        <path
          d="M156 96H276C320 96 350 121 350 158C350 182 336 201 314 210C344 220 362 243 362 275C362 316 329 342 280 342H156V96Z"
          stroke="#FFFFFF"
          strokeWidth="30"
          strokeLinejoin="round"
        />
        <path d="M156 218H286" stroke="#C7D2FE" strokeWidth="24" strokeLinecap="round" />
        <path
          d="M148 326L252 222L284 252L372 148"
          stroke="url(#beliverFallbackArrow)"
          strokeWidth="26"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M322 136L396 118L378 192L356 164L322 136Z" fill="#10B981" />
        <text
          x="256"
          y="440"
          textAnchor="middle"
          fill="#FFFFFF"
          fontFamily="Bricolage Grotesque, Plus Jakarta Sans, sans-serif"
          fontWeight="800"
          fontSize="68"
          letterSpacing="7"
        >
          BELIVER
        </text>
      </svg>
    );
  }

  return (
    <img
      src="/beliver-logo.png"
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`${className} ${roundedClassName} object-cover shrink-0 shadow-xs ring-1 ring-indigo-500/25`}
    />
  );
}
