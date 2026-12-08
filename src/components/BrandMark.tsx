import { useState } from 'react';
import ustedCrest from '../assets/images/usted-crest.png';

interface BrandMarkProps {
  variant?: 'maroon' | 'light';
  className?: string;
}

export function BrandMark({ variant = 'maroon', className = 'w-9 h-9' }: BrandMarkProps) {
  if (variant === 'light') {
    return (
      <span
        className={`inline-flex items-center justify-center rounded-lg bg-white p-0.5 shadow-sm ring-1 ring-white/25 overflow-hidden ${className}`}
      >
        <img
          src={ustedCrest}
          alt="USTED Official Logo"
          width={40}
          height={40}
          decoding="async"
          className="w-full h-full object-contain"
        />
      </span>
    );
  }

  return (
    <img
      src={ustedCrest}
      alt="USTED Official Logo"
      width={40}
      height={40}
      decoding="async"
      className={`object-contain ${className}`}
    />
  );
}

interface ResilientImageProps {
  src: string;
  alt: string;
  fallbackTitle: string;
  className?: string;
  loading?: 'eager' | 'lazy';
  fetchPriority?: 'high' | 'low' | 'auto';
}

export function ResilientImage({
  src,
  alt,
  fallbackTitle,
  className = 'w-full h-full object-cover',
  loading = 'lazy',
  fetchPriority = 'auto',
}: ResilientImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-[#8c003b] via-[#730030] to-[#4d001f] flex flex-col items-center justify-center p-6 text-center text-white">
        <BrandMark variant="light" className="w-10 h-10 opacity-90" />
        <p className="mt-3 text-sm font-medium text-white/90">{fallbackTitle}</p>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      decoding="async"
      fetchPriority={fetchPriority}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
