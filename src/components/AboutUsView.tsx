import {
  ArrowLeft,
  Bus,
  Clock,
  Globe,
  Mail,
  MapPin,
  Navigation,
  RefreshCw,
  Scissors,
  ShieldCheck,
  Smartphone,
  TrainFront,
} from 'lucide-react';
import { UI_COPY } from '../lib/i18n';
import type { Language } from '../types/fares';

interface AboutUsViewProps {
  lang: Language;
  onBack: () => void;
}

export function AboutUsView({ lang, onBack }: AboutUsViewProps) {
  const copy = UI_COPY[lang];

  const features = [
    {
      icon: MapPin,
      color: '#0D6B53',
      titleEn: 'Closest Route & Map Integration',
      titleBn: 'সবচেয়ে কাছের রুট ও ম্যাপ সুবিধা',
      descEn:
        'Search any destination in Dhaka, use auto-locate GPS, or drop a pin directly on the map. Always prioritizes the shortest/closest road route.',
      descBn:
        'ঢাকার যেকোনো গন্তব্য সার্চ করুন, অটো-লোকেট GPS ব্যবহার করুন বা ম্যাপে পিন দিন। সবসময় সবচেয়ে কাছের রুট প্রাধান্য দিয়ে ভাড়া দেখায়।',
    },
    {
      icon: Bus,
      color: '#0F766E',
      titleEn: 'Max, Per-Person & Reserve Fare Clarity',
      titleBn: 'সর্বোচ্চ, জনপ্রতি ও রিজার্ভ ভাড়ার স্পষ্ট হিসাব',
      descEn:
        'Shows clear maximum reference fares for Local Bus, Minibus, AC Bus, CNG, Bike, Auto/E-Rickshaw, Pedal Rickshaw, and Taxi/Car with per-person vs full-vehicle labels.',
      descBn:
        'বাসের ক্ষেত্রে জনপ্রতি ভাড়া এবং রিকশা, অটো, সিএনজি, বাইক ও ট্যাক্সির ক্ষেত্রে ফুল গাড়ির রিজার্ভ ভাড়া স্পষ্টভাবে উল্লেখ থাকে।',
    },
    {
      icon: TrainFront,
      color: '#008060',
      titleEn: 'Dhaka Metro Rail (MRT-6) Integration',
      titleBn: 'ঢাকা মেট্রো রেল (MRT-6) ভাড়া ও চার্ট',
      descEn:
        'Automatically matches nearby Metro Rail stations along your route, displaying station-to-station fare, Rapid Pass 10% discount, and full fare table.',
      descBn:
        'আপনার রুট মেট্রো লাইনের কাছাকাছি হলে স্টেশন-টু-স্টেশন ভাড়া, র‍্যাপিড পাস ডিসকাউন্ট ও পূর্ণাঙ্গ ভাড়া চার্ট স্বয়ংক্রিয়ভাবে দেখায়।',
    },
    {
      icon: Clock,
      color: '#1A73E8',
      titleEn: 'Departure Time & Scheduled Bus Finder',
      titleBn: 'সময় ও দিন অনুযায়ী বাস/মেট্রো সময়সূচি',
      descEn:
        'Choose "Leave now" or select any future day and time to see which buses or Metro trains are running, estimated intervals, and traffic-adjusted arrival times.',
      descBn:
        'এখনই বা অন্য কোনো দিন/সময় বেছে নিয়ে তখন কোন বাস বা মেট্রো চালু থাকবে, আনুমানিক কত মিনিট পরপর পাওয়া যাবে ও পৌঁছানোর সময় দেখতে পারবেন।',
    },
    {
      icon: Scissors,
      color: '#B45309',
      titleEn: 'Connected & Broken-Journey Calculator',
      titleBn: 'কানেকটেড ও ভেঙ্গে ভেঙ্গে যাত্রার হিসাব',
      descEn:
        'Switch first/last-mile feeders (Walk, Rickshaw, E-Rickshaw, CNG, Bike) or build custom multi-leg journeys across vehicles to compute exact combined fares.',
      descBn:
        'সরাসরি বাস না থাকলে রিকশা/অটো/সিএনজি/বাইক/বাস/মেট্রোতে ভেঙ্গে ভেঙ্গে যাওয়ার ধাপ সাজিয়ে মোট ভাড়া হিসাব করা যায়।',
    },
    {
      icon: Navigation,
      color: '#1D4ED8',
      titleEn: 'Live GPS Ride Tracking',
      titleBn: 'লাইভ জিপিএস রাইড ট্র্যাকিং',
      descEn:
        'Track your actual route while riding and compare the original closest-route fare against the actual traveled path fare upon arrival.',
      descBn:
        'যাত্রার সময় লাইভ রুট ট্র্যাক করুন এবং গন্তব্যে পৌঁছে আগের পরিকল্পিত ভাড়া ও প্রকৃত রুটের ভাড়া পাশাপাশি তুলনা করুন।',
    },
    {
      icon: RefreshCw,
      color: '#0369A1',
      titleEn: 'Monthly GitHub JSON Sync & Offline Support',
      titleBn: 'মাসিক গিটহাব JSON সিঙ্ক ও অফলাইন সাপোর্ট',
      descEn:
        'Loads fare rules and gazette references from a configurable GitHub JSON file once per month (Asia/Dhaka timezone) and caches tariffs locally for offline use.',
      descBn:
        'গিটহাবের একটি JSON ফাইল থেকে প্রতি মাসে স্বয়ংক্রিয়ভাবে ভাড়া ও গেজেট তথ্য আপডেট হয় এবং অফলাইনেও ক্যাশ থেকে কাজ করে।',
    },
    {
      icon: Smartphone,
      color: '#4B5563',
      titleEn: 'Mobile-First & Installable Web App',
      titleBn: 'ছোট স্ক্রিন ও ব্রাউজার ইনস্টল সুবিধা',
      descEn:
        'Designed to run smoothly on every screen size including compact phones, with one-tap home-screen install support as a lightweight web app.',
      descBn:
        'ছোট ডিসপ্লের ফোনেও সহজে চলে এবং ব্রাউজার থেকে সরাসরি হোম-স্ক্রিনে অ্যাপ হিসেবে ইনস্টল করে ব্যবহার করা যায়।',
    },
  ];

  return (
    <main className="mx-auto max-w-3xl space-y-4 px-3 pb-12 pt-4 sm:px-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1 rounded-full border border-[#DADCE0] bg-white px-2.5 py-1 text-xs font-medium text-[#3C4043] hover:bg-[#F1F3F4]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>{copy.backToCalc}</span>
      </button>

      <section className="rounded-2xl border border-[#DADCE0] bg-white p-4 shadow-sm sm:p-5">
        <h1 className="text-lg font-bold tracking-tight text-[#111827] sm:text-xl">
          {copy.aboutHeading}
        </h1>
        <p className="mt-2 text-xs leading-relaxed text-[#3C4043] sm:text-sm">
          {copy.aboutIntro}
        </p>
        <div className="mt-3 flex items-start gap-2 rounded-xl bg-[#F2F8F6] px-3 py-2 text-[11px] text-[#0D6B53]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{copy.aboutTransparency}</span>
        </div>
      </section>

      <section className="space-y-2.5">
        <h2 className="text-sm font-bold text-[#111827]">{copy.aboutFeaturesHeading}</h2>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {features.map((f) => {
            const Icon = f.icon;
            return (
              <article
                key={f.titleEn}
                className="flex items-start gap-3 rounded-2xl border border-[#DADCE0] bg-white p-3.5 shadow-sm"
              >
                <span
                  className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                  style={{ backgroundColor: f.color }}
                >
                  <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-xs font-bold text-[#111827] sm:text-[13px]">
                    {lang === 'bn' ? f.titleBn : f.titleEn}
                  </h3>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#5F6368]">
                    {lang === 'bn' ? f.descBn : f.descEn}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Developer & Feedback Contact */}
      <section className="rounded-2xl border border-[#DADCE0] bg-white p-4 shadow-sm">
        <div className="flex flex-col items-center text-center">
          <div className="w-[108px]">
            <div className="text-[11px] font-medium leading-none tracking-[0.04em] text-[#5F6368]">
              {copy.developedBy}
            </div>
            <svg
              viewBox="0 0 108 26"
              className="mt-0.5 block h-auto w-full"
              role="img"
              aria-label="ExamAi"
            >
              <text
                x="54"
                y="21"
                textAnchor="middle"
                textLength="108"
                lengthAdjust="spacingAndGlyphs"
                fill="#066F4E"
                fontFamily="Plus Jakarta Sans, sans-serif"
                fontWeight="800"
                fontSize="24"
              >
                ExamAi
              </text>
            </svg>
          </div>
          <p className="mt-2 max-w-md text-xs text-[#5F6368]">{copy.aboutContactNote}</p>

          <div className="mt-3 grid w-full max-w-sm grid-cols-2 gap-2">
            <a
              href="mailto:hhpranto89@gmail.com?subject=Feedback%20%26%20Suggestions"
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#066F4E] px-3 text-xs font-semibold text-white hover:bg-[#05583E]"
            >
              <Mail className="h-3.5 w-3.5 shrink-0" />
              <span>{copy.emailBtn}</span>
            </a>
            <a
              href="https://examai-org.github.io/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#DADCE0] bg-white px-3 text-xs font-semibold text-[#111827] hover:bg-[#F1F3F4]"
            >
              <Globe className="h-3.5 w-3.5 shrink-0" />
              <span>{copy.websiteBtn}</span>
            </a>
          </div>
        </div>
      </section>
    </main>
  );
}
