import React, { useState } from 'react';
import { useVoltPak } from '../context/VoltPakContext';

export function VoltPakLogo({
  size = 'md',
  dark = false,
  showPkBadge = false,
  subtitle,
}: {
  size?: 'sm' | 'md';
  dark?: boolean;
  showPkBadge?: boolean;
  subtitle?: string;
}) {
  const { navigate, driver } = useVoltPak();
  const [imgFailed, setImgFailed] = useState(false);
  const boxSize = size === 'sm' ? 'w-9 h-9' : 'w-11 h-11';
  const iconSize = size === 'sm' ? 18 : 20;

  return (
    <button
      type="button"
      onClick={() => navigate(driver.signedIn ? 'locator' : 'landing')}
      className="flex items-center gap-gutter-sm shrink-0 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 cursor-pointer"
    >
      <div className={`${boxSize} flex items-center justify-center shrink-0`}>
        {!imgFailed ? (
          <img
            src="/assets/voltra-logo.png"
            alt="Voltra Logo"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-contain"
          />
        ) : (
          <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M13.5 2L5 13.5H11.5L10.5 22L19 10.5H12.5L13.5 2Z"
              fill="#059669"
              stroke="#68DBA9"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </div>
      <div className="flex items-baseline gap-1.5 whitespace-nowrap shrink-0">
        <span
          className={`font-headline tracking-tight ${
            size === 'sm' ? 'text-headline-md' : 'text-headline-lg'
          } ${dark ? 'text-light-on-primary' : 'text-slate-900 dark:text-slate-100'}`}
        >
          {subtitle ? subtitle : 'Voltra'}
        </span>
        {showPkBadge && (
          <span className="font-label text-label-sm px-1.5 py-0.5 rounded bg-emerald-soft dark:bg-emerald-950/70 text-light-primary dark:text-dark-primary border border-transparent dark:border-emerald-800/60">
            PK
          </span>
        )}
      </div>
    </button>
  );
}

export function ThemeToggleButton({ className = '' }: { className?: string }) {
  const { theme, toggleTheme } = useVoltPak();
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      className={`inline-flex items-center justify-center w-9 h-9 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white transition-colors duration-state-change shrink-0 cursor-pointer ${className}`}
    >
      <MaterialIcon name={isDark ? 'light_mode' : 'dark_mode'} className="text-[18px]" />
    </button>
  );
}

export function MaterialIcon({
  name,
  className = '',
  filled = false,
}: {
  name: string;
  className?: string;
  filled?: boolean;
}) {
  return (
    <span
      className={`material-symbols-outlined ${className}`}
      style={filled ? { fontVariationSettings: "'FILL' 1" } : undefined}
      aria-hidden="true"
    >
      {name}
    </span>
  );
}
