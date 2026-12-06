import React from 'react';

interface IconProps {
  size?: number;
  className?: string;
}

export const AgentXLogoSvg: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M12 2.75L20 7.35V16.65L12 21.25L4 16.65V7.35L12 2.75Z"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
    />
    <path
      d="M8.5 15.25L12 8.25L15.5 15.25"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M9.6 13.1H14.4"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
    />
  </svg>
);

export const BrowserEngineSvg: React.FC<{ engine: 'chromium' | 'firefox' | 'webkit'; size?: number }> = ({
  engine,
  size = 15,
}) => {
  if (engine === 'chromium') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.65" />
        <circle cx="12" cy="12" r="3.5" stroke="currentColor" strokeWidth="1.65" />
        <path d="M12 8.5H20.2" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
        <path d="M8.97 13.75L4.87 6.65" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
        <path d="M15.03 13.75L10.93 20.85" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
      </svg>
    );
  }

  if (engine === 'firefox') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.65" />
        <path
          d="M16.5 8.5C15.1 7.3 13.3 7 11.6 7.5C9.3 8.2 7.8 10.4 8 12.8C8.2 15.3 10.4 17.2 12.9 17C15.5 16.8 17.5 14.4 17.2 11.8"
          stroke="currentColor"
          strokeWidth="1.65"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.65" />
      <path
        d="M15.5 8.5L13.3 13.3L8.5 15.5L10.7 10.7L15.5 8.5Z"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export const SpinnerSvg: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    className={`svg-spin ${className ?? ''}`}
    aria-hidden="true"
  >
    <circle
      cx="12"
      cy="12"
      r="9"
      stroke="currentColor"
      strokeOpacity="0.22"
      strokeWidth="2"
    />
    <path
      d="M12 3A9 9 0 0 1 21 12"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
);
