interface GoogleMapsIconProps {
  className?: string;
}

/**
 * Recognizable multi-color Google Maps pin mark (pure inline SVG, zero network requests).
 */
export function GoogleMapsIcon({ className = 'h-5 w-5' }: GoogleMapsIconProps) {
  return (
    <svg
      viewBox="0 0 48 48"
      className={className}
      aria-hidden="true"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M24 4C15.72 4 9 10.72 9 19c0 4.02 1.58 7.67 4.16 10.36L24 44l10.84-14.64C37.42 26.67 39 23.02 39 19c0-8.28-6.72-15-15-15z"
        fill="#34A853"
      />
      <path
        d="M24 4c-4.78 0-9.03 2.24-11.78 5.72l6.86 5.76A6.5 6.5 0 0 1 24 12.5V4z"
        fill="#EA4335"
      />
      <path
        d="M12.22 9.72A14.93 14.93 0 0 0 9 19c0 3.06.92 5.91 2.5 8.28l7.58-6.36A6.5 6.5 0 0 1 19.08 15.48l-6.86-5.76z"
        fill="#4285F4"
      />
      <path
        d="M24 4v8.5a6.5 6.5 0 0 1 5.04 10.6l7.32 4.3A14.93 14.93 0 0 0 39 19c0-8.28-6.72-15-15-15z"
        fill="#1A73E8"
      />
      <path
        d="M11.5 27.28c.5.75 1.06 1.44 1.66 2.08L24 44l5.86-7.92-10.78-15.16-7.58 6.36z"
        fill="#FBBC04"
      />
      <path
        d="M24 25.5a6.5 6.5 0 0 0 5.04-2.4l7.32 4.3c-.45.7-.96 1.35-1.52 1.96L29.86 36.08 24 25.5z"
        fill="#34A853"
      />
      <circle cx="24" cy="19" r="6" fill="#FFFFFF" />
    </svg>
  );
}
