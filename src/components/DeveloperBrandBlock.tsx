interface DeveloperBrandBlockProps {
  compact?: boolean;
}

const SOCIAL_LINKS = {
  facebook: 'https://www.facebook.com/ExamAiorg',
  youtube: 'https://youtube.com/@examai-org',
  website: 'https://examai-org.github.io',
};

export function DeveloperBrandBlock({ compact = false }: DeveloperBrandBlockProps) {
  return (
    <div className="flex flex-col items-center text-center">
      <div
        className={`${
          compact ? 'text-[10.5px]' : 'text-[11.5px]'
        } font-medium leading-none tracking-[0.02em] text-[#5F6368]`}
      >
        VaraMap . Developed by
      </div>

      <div
        className={`mt-1 select-none font-['Plus_Jakarta_Sans',sans-serif] font-extrabold leading-none tracking-[0.22em] text-[#066F4E] pl-[0.22em] ${
          compact ? 'text-[27px]' : 'text-[33px]'
        }`}
        aria-label="ExamAi"
      >
        ExamAi
      </div>

      <div className={`${compact ? 'mt-2.5 gap-8' : 'mt-3 gap-10'} flex items-center justify-center`}>
        <a
          href={SOCIAL_LINKS.facebook}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="ExamAi Facebook"
          title="Facebook"
          className={`flex items-center justify-center transition-transform hover:scale-115 active:scale-95 ${
            compact ? 'h-4.5 w-4.5' : 'h-5 w-5'
          }`}
        >
          <svg
            viewBox="0 0 24 24"
            className="h-full w-full"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="11.5" fill="#1877F2" />
            <path
              fill="#FFFFFF"
              d="M13.5 21.8v-7.6h2.55l.38-2.96H13.5V9.35c0-.86.24-1.44 1.47-1.44h1.57V5.26c-.27-.04-1.2-.12-2.29-.12-2.26 0-3.81 1.38-3.81 3.92v2.18H7.88v2.96h2.56v7.6h3.06Z"
            />
          </svg>
        </a>

        <a
          href={SOCIAL_LINKS.youtube}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="ExamAi YouTube"
          title="YouTube"
          className={`flex items-center justify-center transition-transform hover:scale-115 active:scale-95 ${
            compact ? 'h-4 w-5.5' : 'h-4.5 w-6'
          }`}
        >
          <svg
            viewBox="0 0 28 20"
            className="h-full w-full"
            aria-hidden="true"
          >
            <path
              fill="#FF0000"
              d="M27.42 3.12A3.52 3.52 0 0 0 24.94.63C22.75 0 14 0 14 0S5.25 0 3.06.63A3.52 3.52 0 0 0 .58 3.12C0 5.31 0 10 0 10s0 4.69.58 6.88a3.52 3.52 0 0 0 2.48 2.49C5.25 20 14 20 14 20s8.75 0 10.94-.63a3.52 3.52 0 0 0 2.48-2.49C28 14.69 28 10 28 10s0-4.69-.58-6.88Z"
            />
            <path fill="#FFFFFF" d="M11.2 14.28 18.48 10 11.2 5.72v8.56Z" />
          </svg>
        </a>

        <a
          href={SOCIAL_LINKS.website}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="ExamAi Website"
          title="Website"
          className={`flex items-center justify-center text-[#1E293B] transition-transform hover:scale-115 hover:text-[#066F4E] active:scale-95 ${
            compact ? 'h-4.5 w-4.5' : 'h-5 w-5'
          }`}
        >
          <svg
            viewBox="0 0 24 24"
            className="h-full w-full"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" />
            <path d="M2 12h20" />
            <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10Z" />
          </svg>
        </a>
      </div>
    </div>
  );
}
