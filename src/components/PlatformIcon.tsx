import React from 'react';
import { SocialPlatform } from '../types';

export const PlatformIcon: React.FC<{ platform: SocialPlatform; className?: string }> = ({
  platform,
  className = 'h-5 w-5',
}) => {
  switch (platform) {
    case 'youtube':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <path
            fill="#DC2626"
            d="M21.58 7.19a2.5 2.5 0 0 0-1.76-1.77C18.25 5 12 5 12 5s-6.25 0-7.82.42A2.5 2.5 0 0 0 2.42 7.2 26 26 0 0 0 2 12a26 26 0 0 0 .42 4.81 2.5 2.5 0 0 0 1.76 1.77C5.75 19 12 19 12 19s6.25 0 7.82-.42a2.5 2.5 0 0 0 1.76-1.77A26 26 0 0 0 22 12a26 26 0 0 0-.42-4.81Z"
          />
          <path fill="#FFFFFF" d="m10 15.2 5.2-3.2L10 8.8v6.4Z" />
        </svg>
      );
    case 'tiktok':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect width="24" height="24" rx="6" fill="#0F172A" />
          <path
            fill="#FFFFFF"
            d="M16.2 7.6a3.4 3.4 0 0 1-2-3.1h-2.1v10.2a1.9 1.9 0 1 1-1.3-1.8V10.7a4 4 0 1 0 3.4 4V9.4a5.4 5.4 0 0 0 3.2 1.1V8.4c-.4 0-.8-.3-1.2-.8Z"
          />
        </svg>
      );
    case 'instagram':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect width="24" height="24" rx="6" fill="#C026D3" />
          <rect x="6" y="6" width="12" height="12" rx="3.5" fill="none" stroke="#FFFFFF" strokeWidth="1.8" />
          <circle cx="12" cy="12" r="2.8" fill="none" stroke="#FFFFFF" strokeWidth="1.8" />
          <circle cx="15.8" cy="8.2" r="1" fill="#FFFFFF" />
        </svg>
      );
    case 'facebook':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect width="24" height="24" rx="6" fill="#1D4ED8" />
          <path
            fill="#FFFFFF"
            d="M13.6 19v-6.2h2.1l.3-2.4h-2.4V8.9c0-.7.2-1.2 1.2-1.2h1.3V5.5c-.2 0-1-.1-1.9-.1-1.9 0-3.2 1.2-3.2 3.3v1.7H9v2.4h2V19h2.6Z"
          />
        </svg>
      );
    case 'pinterest':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="10.5" fill="#BE123C" />
          <path
            fill="#FFFFFF"
            d="M12.2 6.5c-3.1 0-4.7 2.2-4.7 4 0 1.1.4 2.1 1.3 2.5.1.1.3 0 .3-.2l.2-.9c0-.1 0-.2-.1-.3-.3-.3-.4-.8-.4-1.3 0-1.6 1.2-3 3.1-3 1.7 0 2.6 1 2.6 2.4 0 1.8-.8 3.3-2 3.3-.7 0-1.2-.5-1-1.2.2-.8.6-1.7.6-2.3 0-.5-.3-1-.9-1-.7 0-1.2.7-1.2 1.6 0 .6.2 1 .2 1l-.8 3.5c-.2 1-.1 2.2 0 2.3h.1c.1-.1.9-1.1 1.2-2.2l.4-1.6c.2.4.9.8 1.6.8 2.1 0 3.6-1.9 3.6-4.5 0-1.9-1.6-3.7-4.1-3.7Z"
          />
        </svg>
      );
  }
};
