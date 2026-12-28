import { Bus, BusFront, Car, CarFront, Navigation, Ship, Snowflake, TrainFront } from 'lucide-react';

/**
 * Unmistakable Dhaka cycle-rickshaw silhouette (filled curved hood canopy,
 * passenger seat/box, large rear wheel, front puller fork, small front wheel).
 * Distinct from bicycles and motorbikes even at 12-14px!
 */
function RickshawSvg({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {/* Solid curved Dhaka rickshaw hood / canopy */}
      <path
        d="M3 13.5V9.5C3 5.9 5.9 3.5 9.5 3.5C11.4 3.5 12.8 4.4 13.4 5.7L12 13.5H3Z"
        fill="currentColor"
      />
      {/* Passenger seat deck & body panel */}
      <rect x="3" y="12.2" width="9.8" height="3.2" rx="1" fill="currentColor" />
      {/* Connecting chassis & front fork to puller side */}
      <path
        d="M12.5 14.5H16.5L18.2 9.2H20.3M16.5 14.5L18.8 17.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Large rear passenger wheel */}
      <circle cx="7.2" cy="18" r="3" stroke="currentColor" strokeWidth="2.1" fill="none" />
      <circle cx="7.2" cy="18" r="0.9" fill="currentColor" />
      {/* Front steering wheel */}
      <circle cx="19" cy="18" r="2.4" stroke="currentColor" strokeWidth="2" fill="none" />
    </svg>
  );
}

/** Distinct battery auto / e-rickshaw (easy-bike) silhouette with boxy roof & windshield. */
function ERickshawSvg({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {/* Box canopy roof */}
      <path
        d="M3.5 6.5C3.5 5.4 4.4 4.5 5.5 4.5H15.5C16.6 4.5 17.5 5.4 17.5 6.5V8H3.5V6.5Z"
        fill="currentColor"
      />
      {/* Roof pillars & windshield */}
      <path
        d="M4.5 8V14M10.5 8V14M17 8L19.5 12.2V14.5"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Lower body */}
      <rect x="3" y="13.2" width="17.5" height="3.2" rx="1.2" fill="currentColor" />
      {/* Two small auto wheels */}
      <circle cx="7" cy="18.2" r="2.3" stroke="currentColor" strokeWidth="2" fill="none" />
      <circle cx="16.8" cy="18.2" r="2.3" stroke="currentColor" strokeWidth="2" fill="none" />
    </svg>
  );
}

/** Distinct motorbike / motorcycle silhouette (so Bike is never confused with a rickshaw or bicycle). */
function MotorbikeSvg({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="5.5" cy="17" r="3" />
      <circle cx="18.5" cy="17" r="3" />
      <path d="M8.5 17H13.5L16.2 10.5H12.5" />
      <path d="M6.5 12.5H11.5L13 10.5" fill="currentColor" stroke="none" />
      <path d="M5.5 12.5L10.5 12.5L13 10.5H16.2L17.5 14" />
      <path d="M14.8 7.5H18.2" />
    </svg>
  );
}

export function VehicleIcon({ id, className = 'h-5 w-5' }: { id: string; className?: string }) {
  switch (id) {
    case 'bus_ac':
      return <Snowflake className={className} aria-hidden="true" />;
    case 'bus_non_ac':
    case 'minibus':
      return <Bus className={className} aria-hidden="true" />;
    case 'laguna':
      return <BusFront className={className} aria-hidden="true" />;
    case 'water_taxi':
      return <Ship className={className} aria-hidden="true" />;
    case 'metro':
      return <TrainFront className={className} aria-hidden="true" />;
    case 'rickshaw':
      return <RickshawSvg className={className} />;
    case 'e_rickshaw':
      return <ERickshawSvg className={className} />;
    case 'bike':
      return <MotorbikeSvg className={className} />;
    case 'taxi_car':
      return <Car className={className} aria-hidden="true" />;
    case 'cng':
      return <CarFront className={className} aria-hidden="true" />;
    default:
      return <Navigation className={className} aria-hidden="true" />;
  }
}
