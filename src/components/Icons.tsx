import React from "react";

export const ModelIcon: React.FC<{ className?: string }> = ({ className = "model-icon" }) => (
  <svg className={className} viewBox="0 0 64 64" strokeWidth="3.5" stroke="currentColor" fill="none" aria-hidden="true">
    <circle cx="34.52" cy="11.43" r="5.82" />
    <circle cx="53.63" cy="31.6" r="5.82" />
    <circle cx="34.52" cy="50.57" r="5.82" />
    <circle cx="15.16" cy="42.03" r="5.82" />
    <circle cx="15.16" cy="19.27" r="5.82" />
    <circle cx="34.51" cy="29.27" r="4.7" />
    <line x1="20.17" y1="16.3" x2="28.9" y2="12.93" />
    <line x1="38.6" y1="15.59" x2="49.48" y2="27.52" />
    <line x1="50.07" y1="36.2" x2="38.67" y2="46.49" />
    <line x1="18.36" y1="24.13" x2="30.91" y2="46.01" />
    <line x1="20.31" y1="44.74" x2="28.7" y2="48.63" />
    <line x1="17.34" y1="36.63" x2="31.37" y2="16.32" />
    <line x1="20.52" y1="21.55" x2="30.34" y2="27.1" />
    <line x1="39.22" y1="29.8" x2="47.81" y2="30.45" />
    <line x1="34.51" y1="33.98" x2="34.52" y2="44.74" />
  </svg>
);

export const BrainIcon: React.FC<{ className?: string }> = ({ className = "effort-icon" }) => (
  <svg className={className} viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path
      d="M10 4.5a2.6 2.6 0 0 0-4.9 1A2.7 2.7 0 0 0 3.5 8c0 .8.3 1.5.9 2a2.7 2.7 0 0 0 .5 4.4 2.5 2.5 0 0 0 4.6 1.1M10 4.5a2.6 2.6 0 0 1 4.9 1A2.7 2.7 0 0 1 16.5 8c0 .8-.3 1.5-.9 2a2.7 2.7 0 0 1-.5 4.4 2.5 2.5 0 0 1-4.6 1.1M10 4.5v11"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const GearIcon: React.FC = () => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path
      d="M8.5 3.5h3l.4 1.7a5.4 5.4 0 0 1 1.4.8l1.6-.6 1.5 2.6-1.3 1.1c.1.3.1.6.1.9s0 .6-.1.9l1.3 1.1-1.5 2.6-1.6-.6a5.4 5.4 0 0 1-1.4.8l-.4 1.7h-3l-.4-1.7a5.4 5.4 0 0 1-1.4-.8l-1.6.6-1.5-2.6 1.3-1.1A5 5 0 0 1 4.8 10c0-.3 0-.6.1-.9L3.6 8l1.5-2.6 1.6.6a5.4 5.4 0 0 1 1.4-.8l.4-1.7Z"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    <circle cx="10" cy="10" r="2.2" stroke="currentColor" strokeWidth="1.4" />
  </svg>
);

export const ComposeIcon: React.FC = () => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path d="M11 4H5.5A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16h9a1.5 1.5 0 0 0 1.5-1.5V9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    <path d="M15.2 3.8a1.4 1.4 0 0 1 2 2L10.5 12.5 8 13l.5-2.5 6.7-6.7Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
  </svg>
);

export const ExpandIcon: React.FC = () => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path d="M12.5 4.5h3v3m0-3L11 9M7.5 15.5h-3v-3m0 3L9 11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const CloseIcon: React.FC = () => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path d="M5.5 5.5l9 9m0-9l-9 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export const PlusIcon: React.FC = () => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path d="M10 4.5v11M4.5 10h11" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

export const CaptureIcon: React.FC = () => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path d="M4.5 7V5.5A1.5 1.5 0 0 1 6 4h1.5M12.5 4H14a1.5 1.5 0 0 1 1.5 1.5V7M15.5 13v1.5A1.5 1.5 0 0 1 14 16h-1.5M7.5 16H6a1.5 1.5 0 0 1-1.5-1.5V13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    <circle cx="10" cy="10" r="2.2" stroke="currentColor" strokeWidth="1.4" />
  </svg>
);

export const SendIcon: React.FC = () => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path d="M10 15V5.5m0 0L6 9.5m4-4 4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const StopIcon: React.FC = () => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <rect x="6" y="6" width="8" height="8" rx="1.5" fill="currentColor" />
  </svg>
);

export const CopyIcon: React.FC = () => (
  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <rect x="5.5" y="5.5" width="7.5" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.3" />
    <path d="M3.5 10.5H3A1.5 1.5 0 0 1 1.5 9V3A1.5 1.5 0 0 1 3 1.5h6A1.5 1.5 0 0 1 10.5 3v.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
  </svg>
);

export const CheckIcon: React.FC = () => (
  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M3.5 8.5L6.5 11.5L12.5 4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const PencilIcon: React.FC = () => (
  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M11.3 2.7a1.3 1.3 0 0 1 1.9 1.9L6 11.8l-2.6.7.7-2.6 7.2-7.2Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
  </svg>
);

export const ChevronDownIcon: React.FC = () => (
  <svg className="chevron" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M4.5 6.5L8 10L11.5 6.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const ChevronRightIcon: React.FC<{ className?: string }> = ({ className = "work-chevron" }) => (
  <svg className={className} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M6 4l4 4-4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const SidebarToggleIcon: React.FC = () => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <rect x="3" y="4" width="14" height="12" rx="2.2" stroke="currentColor" strokeWidth="1.5" />
    <path d="M12.5 4v12" stroke="currentColor" strokeWidth="1.5" />
  </svg>
);

export const RefreshIcon: React.FC = () => (
  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M13 8a5 5 0 1 1-1.3-3.4M13 3v2.5h-2.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const PinIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M9.8 2.2l4 4-1.2 1.2-.8-.3-2.5 2.5.4 1.8-1 1-2.6-2.6-3.2 3.2-.7-.7 3.2-3.2-2.6-2.6 1-1 1.8.4 2.5-2.5-.3-.8 1.2-1.2Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
  </svg>
);

export const FocusTabIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <circle cx="8" cy="8" r="4.5" stroke="currentColor" strokeWidth="1.35" />
    <circle cx="8" cy="8" r="1.4" fill="currentColor" />
    <path d="M8 1.5V3.3M8 12.7V14.5M1.5 8H3.3M12.7 8H14.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
  </svg>
);

export const ShieldOffIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path
      d="M12 3l7 3v5c0 4.6-2.9 8.6-7 10-4.1-1.4-7-5.4-7-10V6l7-3Z"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinejoin="round"
    />
    <path d="M8.5 8.5l7 7M15.5 8.5l-7 7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
  </svg>
);

