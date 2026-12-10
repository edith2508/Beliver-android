import React, { useState } from 'react';

interface BeliverBrandLogoProps {
  className?: string;
  alt?: string;
  roundedClassName?: string;
}

export function BeliverBrandLogo({
  className = 'w-9 h-9',
  alt = 'BELIVER',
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
            <stop offset="0%" stopColor="#4242DE" />
            <stop offset="52%" stopColor="#2B2578" />
            <stop offset="100%" stopColor="#1D164D" />
          </linearGradient>
          <radialGradient id="beliverFallbackGlow" cx="50%" cy="52%" r="36%">
            <stop offset="0%" stopColor="#6D28D9" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#2B2578" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="512" height="512" rx="112" fill="url(#beliverFallbackBg)" />
        <rect width="512" height="512" rx="112" fill="url(#beliverFallbackGlow)" />
        {/* Open book pages on left */}
        <path
          d="M145 196H158V316C184 318 214 330 236 352L222 356C198 338 172 329 145 329V196Z"
          fill="#FFFFFF"
        />
        <path
          d="M168 178H182V298C205 304 228 318 244 340L232 346C213 324 192 312 168 309V178Z"
          fill="#FFFFFF"
        />
        <path
          d="M192 164C217 170 238 184 250 206V334C234 314 214 300 192 293V164Z"
          fill="#FFFFFF"
        />
        {/* Sculpted B on right */}
        <path
          d="M204 158H298C332 158 354 176 354 205C354 224 343 240 326 248C348 257 362 276 362 301C362 336 334 358 292 358H260V322H288C310 322 324 312 324 296C324 280 310 270 288 270H260V236H284C304 236 316 226 316 211C316 196 304 188 284 188H246C233 173 219 163 204 158Z"
          fill="#FFFFFF"
        />
        {/* 4-point sparkle star */}
        <path
          d="M328 136L339 165L368 176L339 187L328 216L317 187L288 176L317 165L328 136Z"
          fill="#FFFFFF"
          stroke="#2B2578"
          strokeWidth="8"
          strokeLinejoin="round"
        />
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
