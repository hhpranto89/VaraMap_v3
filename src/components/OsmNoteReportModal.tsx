import { useState } from 'react';
import { CheckCircle2, ExternalLink, Loader2, MapPin, Send, X } from 'lucide-react';
import type { Language } from '../types/fares';

interface OsmNoteReportModalProps {
  lang: Language;
  initialName?: string;
  initialCoords: { lat: number; lng: number; label?: string };
  onClose: () => void;
}

const CATEGORIES = [
  { id: 'school', bn: 'স্কুল / কলেজ', en: 'School / College' },
  { id: 'madrasa', bn: 'মাদ্রাসা', en: 'Madrasa' },
  { id: 'market', bn: 'মার্কেট / বাজার', en: 'Market / Bazar' },
  { id: 'junction', bn: 'মোড় / চত্বর', en: 'Junction / Square' },
  { id: 'office_bank', bn: 'অফিস / ব্যাংক', en: 'Office / Bank' },
  { id: 'road', bn: 'রাস্তা', en: 'Road' },
  { id: 'other', bn: 'অন্যান্য', en: 'Other' },
];

export function OsmNoteReportModal({
  lang,
  initialName = '',
  initialCoords,
  onClose,
}: OsmNoteReportModalProps) {
  const [reportType, setReportType] = useState<'missing' | 'wrong'>('missing');
  const [placeName, setPlaceName] = useState(initialName);
  const [category, setCategory] = useState('school');
  const [details, setDetails] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedNoteId, setSubmittedNoteId] = useState<number | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = placeName.trim();
    const cleanDetails = details.trim();
    if (!cleanName && !cleanDetails) {
      setErrorMsg(
        lang === 'bn'
          ? 'দয়া করে জায়গার নাম অথবা বিবরণ লিখুন।'
          : 'Please enter a place name or details.'
      );
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    const catObj = CATEGORIES.find((c) => c.id === category);
    const kindLabel = reportType === 'missing' ? 'Missing place' : 'Wrong info / Correction';
    const noteLines = [
      `[VaraMap Report - ${kindLabel}]`,
      cleanName ? `Name: ${cleanName}` : null,
      catObj ? `Category: ${catObj.en} (${catObj.bn})` : null,
      cleanDetails ? `Details: ${cleanDetails}` : null,
      `Location: ${initialCoords.lat.toFixed(6)}, ${initialCoords.lng.toFixed(6)}`,
    ].filter(Boolean);

    try {
      const body = new URLSearchParams({
        lat: initialCoords.lat.toFixed(6),
        lon: initialCoords.lng.toFixed(6),
        text: noteLines.join('\n'),
      });
      // Sends directly to OpenStreetMap public Notes API — nothing is stored by VaraMap!
      const res = await fetch('https://api.openstreetmap.org/api/0.6/notes.json', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        },
        body: body.toString(),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as { properties?: { id?: number } };
      setSubmittedNoteId(data.properties?.id ?? -1);
    } catch {
      setErrorMsg(
        lang === 'bn'
          ? 'ওপেনস্ট্রিটম্যাপে পাঠানো যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।'
          : 'Could not send report to OpenStreetMap. Check your connection and try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'bn' ? 'ওপেনস্ট্রিটম্যাপে রিপোর্ট' : 'Report to OpenStreetMap'}
      onClick={onClose}
    >
      <div
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl clean-scroll"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#111827]">
              {lang === 'bn' ? 'ওপেনস্ট্রিটম্যাপে রিপোর্ট করুন' : 'Report to OpenStreetMap'}
            </h2>
            <p className="mt-0.5 text-[11px] text-[#5F6368]">
              {lang === 'bn'
                ? 'তথ্যটি সরাসরি ওপেনস্ট্রিটম্যাপে যাবে — আমাদের অ্যাপে জমা রাখা হয় না।'
                : 'Sent directly to OpenStreetMap — nothing is stored in our app.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F1F3F4] text-[#3C4043] hover:bg-[#E2E6EC]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {submittedNoteId !== null ? (
          <div className="mt-5 space-y-3 rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] p-4 text-center">
            <CheckCircle2 className="mx-auto h-9 w-9 text-[#0D6B53]" />
            <div className="text-sm font-bold text-[#064E3B]">
              {lang === 'bn'
                ? 'রিপোর্ট সফলভাবে ওপেনস্ট্রিটম্যাপে পাঠানো হয়েছে!'
                : 'Report sent directly to OpenStreetMap!'}
            </div>
            {submittedNoteId > 0 && (
              <div className="text-xs text-[#047857]">
                {lang === 'bn' ? `নোট নম্বর: #${submittedNoteId}` : `Note ID: #${submittedNoteId}`}
              </div>
            )}
            {submittedNoteId > 0 && (
              <a
                href={`https://www.openstreetmap.org/note/${submittedNoteId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-[#0D6B53]/30 bg-white px-3 py-1.5 text-xs font-semibold text-[#0D6B53]"
              >
                <span>{lang === 'bn' ? 'ওপেনস্ট্রিটম্যাপে দেখুন' : 'View on OpenStreetMap'}</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="mt-2 min-h-[40px] w-full rounded-xl bg-[#0D6B53] text-xs font-semibold text-white"
            >
              {lang === 'bn' ? 'ঠিক আছে' : 'Done'}
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
            {/* Location preview */}
            <div className="flex items-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#F8F9FA] px-3 py-2 text-[11px] text-[#3C4043]">
              <MapPin className="h-4 w-4 shrink-0 text-[#0D6B53]" />
              <div className="min-w-0">
                <div className="truncate font-semibold text-[#111827]">
                  {initialCoords.label || (lang === 'bn' ? 'নির্বাচিত অবস্থান' : 'Selected location')}
                </div>
                <div className="font-mono text-[10px] text-[#5F6368] tabular-nums">
                  {initialCoords.lat.toFixed(5)}, {initialCoords.lng.toFixed(5)}
                </div>
              </div>
            </div>

            {/* Report type toggle */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setReportType('missing')}
                className={`min-h-[36px] rounded-xl border text-xs font-semibold transition-colors ${
                  reportType === 'missing'
                    ? 'border-[#0D6B53] bg-[#ECFDF5] text-[#0D6B53]'
                    : 'border-[#DADCE0] bg-white text-[#3C4043]'
                }`}
              >
                {lang === 'bn' ? 'বাদ পড়া জায়গা' : 'Missing place'}
              </button>
              <button
                type="button"
                onClick={() => setReportType('wrong')}
                className={`min-h-[36px] rounded-xl border text-xs font-semibold transition-colors ${
                  reportType === 'wrong'
                    ? 'border-[#B45309] bg-[#FFFBEB] text-[#92400E]'
                    : 'border-[#DADCE0] bg-white text-[#3C4043]'
                }`}
              >
                {lang === 'bn' ? 'ভুল তথ্য / সংশোধন' : 'Wrong info'}
              </button>
            </div>

            {/* Place name */}
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#374151]">
                {lang === 'bn' ? 'জায়গা বা প্রতিষ্ঠানের নাম' : 'Place or institution name'}
              </label>
              <input
                type="text"
                value={placeName}
                onChange={(e) => setPlaceName(e.target.value)}
                placeholder={
                  lang === 'bn'
                    ? 'যেমন: মিরপুর আইডিয়াল স্কুল / নতুন বাজার মোড়'
                    : 'e.g., Mirpur Ideal School / Notun Bazar'
                }
                className="min-h-[40px] w-full rounded-xl border border-[#D7DCE3] bg-white px-3 text-xs text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#0D6B53] focus:outline-none"
              />
            </div>

            {/* Category */}
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#374151]">
                {lang === 'bn' ? 'ধরন' : 'Category'}
              </label>
              <div className="flex flex-wrap gap-1.5">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    className={`rounded-full border px-2.5 py-1 text-[10px] font-medium transition-colors ${
                      category === cat.id
                        ? 'border-[#1A73E8] bg-[#E8F0FE] text-[#174EA6]'
                        : 'border-[#DADCE0] bg-white text-[#3C4043]'
                    }`}
                  >
                    {lang === 'bn' ? cat.bn : cat.en}
                  </button>
                ))}
              </div>
            </div>

            {/* Details */}
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#374151]">
                {lang === 'bn' ? 'বিস্তারিত বা সঠিক তথ্য' : 'Details or correction'}
              </label>
              <textarea
                rows={3}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder={
                  lang === 'bn'
                    ? 'কোন রোড/ব্লক বা কী ভুল আছে তা সংক্ষেপে লিখুন...'
                    : 'Briefly describe the road, block, or what needs fixing...'
                }
                className="w-full rounded-xl border border-[#D7DCE3] bg-white px-3 py-2 text-xs text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#0D6B53] focus:outline-none"
              />
            </div>

            {errorMsg && (
              <div className="rounded-lg bg-[#FEF2F2] px-3 py-2 text-[11px] font-medium text-[#991B1B]">
                {errorMsg}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] rounded-xl border border-[#DADCE0] bg-white text-xs font-semibold text-[#374151]"
              >
                {lang === 'bn' ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#0D6B53] text-xs font-semibold text-white hover:bg-[#095340] disabled:opacity-60"
              >
                {isSubmitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                <span>{lang === 'bn' ? 'ওপেনম্যাপে পাঠান' : 'Send to OSM'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
