import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  Download,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import {
  clearTariffCache,
  DEFAULT_REMOTE_FARES_URL,
  getConfiguredFaresUrl,
  getDhakaCycleKey,
  normalizeGithubJsonUrl,
  saveConfiguredFaresUrl,
  saveLocalOverrideTariff,
  validateFaresConfig,
} from '../lib/fareSync';
import { formatDhakaDateTime, UI_COPY } from '../lib/i18n';
import type { CachedTariffRecord, FaresConfig, Language, VehicleRule } from '../types/fares';

interface AdminStudioViewProps {
  tariffRecord: CachedTariffRecord;
  isOfflineFallback: boolean;
  syncError: string | null;
  isSyncing: boolean;
  lang: Language;
  onForceRefresh: (overrideUrl?: string) => Promise<void>;
  onTariffUpdated: (record: CachedTariffRecord) => void;
  onBack: () => void;
}

export function AdminStudioView({
  tariffRecord,
  isOfflineFallback,
  syncError,
  isSyncing,
  lang,
  onForceRefresh,
  onTariffUpdated,
  onBack,
}: AdminStudioViewProps) {
  const copy = UI_COPY[lang];

  const [githubUrl, setGithubUrl] = useState(getConfiguredFaresUrl());
  const [urlSaved, setUrlSaved] = useState(false);
  const [activeTab, setActiveTab] = useState<'visual' | 'json'>('visual');

  const [draftConfig, setDraftConfig] = useState<FaresConfig>(tariffRecord.data);
  const [rawJson, setRawJson] = useState(() => JSON.stringify(tariffRecord.data, null, 2));
  const [validationError, setValidationError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [previewApplied, setPreviewApplied] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    setDraftConfig(tariffRecord.data);
    setRawJson(JSON.stringify(tariffRecord.data, null, 2));
    setValidationError(null);
  }, [tariffRecord.data]);

  const handleSaveUrl = () => {
    const normalized = saveConfiguredFaresUrl(githubUrl);
    const wasConverted = Boolean(githubUrl.trim()) && normalized !== githubUrl.trim();
    setGithubUrl(normalized);
    setUrlSaved(true);
    setStatusMessage(
      normalized
        ? wasConverted
          ? `Converted GitHub blob link to raw JSON URL: ${normalized}. Click "Refresh Tariff" to fetch it.`
          : 'Saved GitHub JSON URL. Click "Refresh Tariff" to fetch it.'
        : `Cleared custom URL. App will use default: ${DEFAULT_REMOTE_FARES_URL}`
    );
    window.setTimeout(() => setUrlSaved(false), 2000);
  };

  const handleForceRefresh = async () => {
    const normalized = saveConfiguredFaresUrl(githubUrl);
    if (normalized !== githubUrl) {
      setGithubUrl(normalized);
    }
    await onForceRefresh(normalized || DEFAULT_REMOTE_FARES_URL);
  };

  const handleClearCache = async () => {
    await clearTariffCache();
    setStatusMessage('Cleared local IndexedDB / localStorage tariff cache.');
    const normalized = normalizeGithubJsonUrl(githubUrl) || DEFAULT_REMOTE_FARES_URL;
    await onForceRefresh(normalized);
  };

  const updateVehicleField = <K extends keyof VehicleRule>(
    index: number,
    field: K,
    value: VehicleRule[K]
  ) => {
    const nextVehicles = draftConfig.vehicles.map((v, i) =>
      i === index ? { ...v, [field]: value } : v
    );
    const nextConfig: FaresConfig = { ...draftConfig, vehicles: nextVehicles };
    setDraftConfig(nextConfig);
    setRawJson(JSON.stringify(nextConfig, null, 2));
    setValidationError(null);
    setPreviewApplied(false);
  };

  const handleRawJsonChange = (text: string) => {
    setRawJson(text);
    setPreviewApplied(false);
    try {
      const parsed = JSON.parse(text);
      const check = validateFaresConfig(parsed);
      if (!check.valid || !check.data) {
        setValidationError(check.error ?? 'Invalid schema');
      } else {
        setValidationError(null);
        setDraftConfig(check.data);
      }
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Invalid JSON syntax');
    }
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(rawJson);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setStatusMessage('Clipboard unavailable. Please select and copy the JSON manually.');
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([rawJson], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'fares.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleApplyLocalPreview = async () => {
    try {
      const parsed = JSON.parse(rawJson);
      const check = validateFaresConfig(parsed);
      if (!check.valid || !check.data) {
        setValidationError(check.error ?? 'Invalid schema');
        return;
      }
      const saved = await saveLocalOverrideTariff(check.data);
      onTariffUpdated(saved);
      setPreviewApplied(true);
      setStatusMessage('Local admin preview applied. Export fares.json to commit updates to GitHub.');
      window.setTimeout(() => setPreviewApplied(false), 2500);
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Invalid JSON syntax');
    }
  };

  const handleResetToSeed = async () => {
    try {
      await clearTariffCache();
      await onForceRefresh();
      setValidationError(null);
      setStatusMessage('Cleared local cache and reloaded latest VMdata.json from GitHub.');
    } catch {
      setStatusMessage('Could not reload VMdata.json from GitHub. Check your internet connection.');
    }
  };

  const sourceLabel =
    tariffRecord.sourceType === 'remote'
      ? copy.sourceRemote
      : tariffRecord.sourceType === 'local-override'
        ? copy.sourceOverride
        : copy.sourceSeed;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="mb-2 inline-flex min-h-[36px] items-center gap-1.5 text-xs font-medium text-[#0D6B53] hover:text-[#095340]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            {copy.backToCalc}
          </button>
          <h1 className="text-2xl font-bold tracking-tight text-[#111827]">
            {copy.adminHeading}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[#525B6B]">{copy.adminSub}</p>
        </div>
      </div>

      {/* Sync status & GitHub URL config */}
      <section className="rounded-2xl border border-[#E2E6EC] bg-white p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-[#111827]">{copy.syncStatusTitle}</h2>
          {isOfflineFallback && (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-[#F59E0B]/40 bg-[#FFFBEB] px-2.5 py-1 text-xs font-medium text-[#92400E]">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              {copy.cachedBadge}
            </span>
          )}
        </div>

        <dl className="grid grid-cols-2 gap-4 text-xs sm:grid-cols-4">
          <div>
            <dt className="text-[#6B7280]">{copy.tariffMetaVersion}</dt>
            <dd className="mt-1 font-mono font-semibold text-[#111827]">
              {tariffRecord.data.version}
            </dd>
          </div>
          <div>
            <dt className="text-[#6B7280]">{copy.tariffMetaEffective}</dt>
            <dd className="mt-1 font-mono font-semibold text-[#111827]">
              {tariffRecord.data.effectiveDate}
            </dd>
          </div>
          <div>
            <dt className="text-[#6B7280]">{copy.tariffMetaCycle} (Asia/Dhaka)</dt>
            <dd className="mt-1 font-mono font-semibold text-[#111827]">
              {tariffRecord.cycleKey} (now {getDhakaCycleKey()})
            </dd>
          </div>
          <div>
            <dt className="text-[#6B7280]">{copy.tariffMetaSynced}</dt>
            <dd className="mt-1 font-mono font-medium text-[#111827]">
              {formatDhakaDateTime(tariffRecord.fetchedAt, lang)}
            </dd>
          </div>
        </dl>

        <div className="border-t border-[#ECEFF3] pt-4 text-xs text-[#525B6B]">
          <span className="font-medium text-[#111827]">Active source:</span> {sourceLabel}{' '}
          <span aria-hidden="true">·</span>{' '}
          <span className="break-all font-mono">{tariffRecord.sourceUrl}</span>
        </div>

        {syncError && (
          <div className="rounded-xl border border-[#F59E0B]/40 bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E]">
            Last remote sync error: {syncError}
          </div>
        )}

        <div className="border-t border-[#ECEFF3] pt-4">
          <label
            htmlFor="github-json-url"
            className="block text-xs font-medium text-[#374151]"
          >
            {copy.sourceUrlLabel}
          </label>
          <p className="mt-0.5 text-xs text-[#6B7280]">{copy.sourceUrlHint}</p>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <input
              id="github-json-url"
              type="url"
              value={githubUrl}
              onChange={(e) => setGithubUrl(e.target.value)}
              placeholder={DEFAULT_REMOTE_FARES_URL}
              className="min-h-[44px] flex-1 rounded-xl border border-[#D7DCE3] bg-white px-3 font-mono text-xs text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#0D6B53] focus:outline-none focus:ring-2 focus:ring-[#0D6B53]/15"
            />
            <button
              type="button"
              onClick={handleSaveUrl}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl border border-[#D7DCE3] bg-white px-4 text-xs font-medium text-[#111827] hover:bg-[#F3F4F6]"
            >
              {urlSaved ? <Check className="h-4 w-4 text-[#0D6B53]" /> : <Save className="h-4 w-4" />}
              {urlSaved ? 'Saved' : copy.saveUrlBtn}
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleForceRefresh()}
              disabled={isSyncing}
              className="inline-flex min-h-[42px] items-center gap-2 whitespace-nowrap shrink-0 rounded-xl bg-[#0D6B53] px-4 text-xs font-medium text-white transition-colors hover:bg-[#095340] disabled:opacity-60"
            >
              <RefreshCw
                className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {isSyncing ? copy.refreshing : copy.forceRefresh}
            </button>

            <button
              type="button"
              onClick={() => void handleClearCache()}
              className="inline-flex min-h-[42px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl border border-[#D7DCE3] bg-white px-3.5 text-xs font-medium text-[#374151] hover:bg-[#F3F4F6]"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {copy.clearCacheBtn}
            </button>
          </div>

          {statusMessage && (
            <p className="mt-3 text-xs font-medium text-[#0D6B53]">{statusMessage}</p>
          )}
        </div>
      </section>

      {/* Local JSON editor & preview */}
      <section className="rounded-2xl border border-[#E2E6EC] bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 rounded-xl bg-[#ECEFF3] p-1">
            <button
              type="button"
              onClick={() => setActiveTab('visual')}
              className={`min-h-[38px] whitespace-nowrap shrink-0 rounded-lg px-3.5 text-xs font-medium transition-colors ${
                activeTab === 'visual'
                  ? 'bg-white text-[#111827] shadow-sm'
                  : 'text-[#525B6B] hover:text-[#111827]'
              }`}
            >
              {copy.visualEditorTab}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('json')}
              className={`min-h-[38px] whitespace-nowrap shrink-0 rounded-lg px-3.5 text-xs font-medium transition-colors ${
                activeTab === 'json'
                  ? 'bg-white text-[#111827] shadow-sm'
                  : 'text-[#525B6B] hover:text-[#111827]'
              }`}
            >
              {copy.jsonEditorTab}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`text-xs font-medium ${
                validationError ? 'text-[#B91C1C]' : 'text-[#0D6B53]'
              }`}
            >
              {validationError ? copy.invalidJson : copy.validJson}
            </span>
          </div>
        </div>

        {validationError && (
          <div className="rounded-xl border border-[#EF4444]/40 bg-[#FEF2F2] px-3 py-2 font-mono text-xs text-[#991B1B]">
            {validationError}
          </div>
        )}

        {activeTab === 'visual' ? (
          <div className="space-y-3">
            {draftConfig.vehicles.map((vehicle, index) => (
              <div
                key={vehicle.id}
                className="rounded-xl border border-[#E5E7EB] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-[#111827]">
                      {vehicle.name} / {vehicle.nameBn}
                    </div>
                    <div className="font-mono text-[11px] text-[#6B7280]">
                      id: {vehicle.id} · mode: {vehicle.routingGroup} · model: {vehicle.pricingModel}
                    </div>
                  </div>
                  <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 text-xs text-[#374151]">
                    <input
                      type="checkbox"
                      checked={vehicle.verifyGazette}
                      onChange={(e) =>
                        updateVehicleField(index, 'verifyGazette', e.target.checked)
                      }
                      className="h-4 w-4 rounded accent-[#0D6B53]"
                    />
                    {copy.verifyToggle}
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  <label className="block text-[11px] text-[#525B6B]">
                    {copy.baseFare} (৳)
                    <input
                      type="number"
                      step="1"
                      value={vehicle.baseFare}
                      onChange={(e) =>
                        updateVehicleField(index, 'baseFare', Number(e.target.value) || 0)
                      }
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-[#D7DCE3] px-2.5 font-mono text-xs text-[#111827] tabular-nums"
                    />
                  </label>
                  <label className="block text-[11px] text-[#525B6B]">
                    {copy.baseDistance}
                    <input
                      type="number"
                      step="0.1"
                      value={vehicle.baseDistanceKm}
                      onChange={(e) =>
                        updateVehicleField(index, 'baseDistanceKm', Number(e.target.value) || 0)
                      }
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-[#D7DCE3] px-2.5 font-mono text-xs text-[#111827] tabular-nums"
                    />
                  </label>
                  <label className="block text-[11px] text-[#525B6B]">
                    {copy.perKm} (৳)
                    <input
                      type="number"
                      step="0.05"
                      value={vehicle.perKm}
                      onChange={(e) =>
                        updateVehicleField(index, 'perKm', Number(e.target.value) || 0)
                      }
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-[#D7DCE3] px-2.5 font-mono text-xs text-[#111827] tabular-nums"
                    />
                  </label>
                  <label className="block text-[11px] text-[#525B6B]">
                    {copy.perMin} (৳)
                    <input
                      type="number"
                      step="0.5"
                      value={vehicle.perMin}
                      onChange={(e) =>
                        updateVehicleField(index, 'perMin', Number(e.target.value) || 0)
                      }
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-[#D7DCE3] px-2.5 font-mono text-xs text-[#111827] tabular-nums"
                    />
                  </label>
                  <label className="block text-[11px] text-[#525B6B]">
                    {copy.minFare} (৳)
                    <input
                      type="number"
                      step="1"
                      value={vehicle.minFare}
                      onChange={(e) =>
                        updateVehicleField(index, 'minFare', Number(e.target.value) || 0)
                      }
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-[#D7DCE3] px-2.5 font-mono text-xs text-[#111827] tabular-nums"
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <textarea
            value={rawJson}
            onChange={(e) => handleRawJsonChange(e.target.value)}
            spellCheck={false}
            aria-label="Raw fares.json editor"
            className="h-[460px] w-full rounded-xl border border-[#D7DCE3] bg-[#F8FAFC] p-4 font-mono text-xs leading-relaxed text-[#111827] focus:border-[#0D6B53] focus:outline-none focus:ring-2 focus:ring-[#0D6B53]/15 clean-scroll"
          />
        )}

        {/* Export / apply actions */}
        <div className="flex flex-wrap items-center gap-2 border-t border-[#ECEFF3] pt-4">
          <button
            type="button"
            disabled={Boolean(validationError)}
            onClick={() => void handleApplyLocalPreview()}
            className="inline-flex min-h-[42px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl bg-[#0D6B53] px-4 text-xs font-medium text-white hover:bg-[#095340] disabled:opacity-50"
          >
            <Check className="h-4 w-4" aria-hidden="true" />
            {previewApplied ? copy.appliedPreview : copy.applyLocalPreview}
          </button>

          <button
            type="button"
            onClick={() => void handleCopyJson()}
            className="inline-flex min-h-[42px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl border border-[#D7DCE3] bg-white px-3.5 text-xs font-medium text-[#111827] hover:bg-[#F3F4F6]"
          >
            {copied ? <Check className="h-4 w-4 text-[#0D6B53]" /> : <Copy className="h-4 w-4" />}
            {copied ? copy.copiedJson : copy.copyJson}
          </button>

          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex min-h-[42px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl border border-[#D7DCE3] bg-white px-3.5 text-xs font-medium text-[#111827] hover:bg-[#F3F4F6]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {copy.downloadJson}
          </button>

          <button
            type="button"
            onClick={() => void handleResetToSeed()}
            className="inline-flex min-h-[42px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl border border-[#D7DCE3] bg-white px-3.5 text-xs font-medium text-[#525B6B] hover:bg-[#F3F4F6]"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            {copy.resetSeed}
          </button>
        </div>
      </section>

      {/* Brief setup instructions */}
      <section className="rounded-2xl border border-[#E2E6EC] bg-white p-5 space-y-2 text-sm text-[#4B5563]">
        <h2 className="text-base font-semibold text-[#111827]">{copy.setupHeading}</h2>
        <p>{copy.setupText1}</p>
        <p>{copy.setupText2}</p>
        <ol className="list-decimal space-y-1 pl-5 pt-1 text-xs leading-relaxed text-[#525B6B]">
          <li>Commit your edited <code className="font-mono text-[#111827]">VMdata.json</code> to GitHub.</li>
          <li>
            Set <code className="font-mono text-[#111827]">VITE_GITHUB_FARES_JSON_URL</code> to the{' '}
            <code className="font-mono text-[#111827]">raw.githubusercontent.com</code> or jsDelivr URL (or paste it above).
          </li>
          <li>
            Bump <code className="font-mono text-[#111827]">version</code> and{' '}
            <code className="font-mono text-[#111827]">effectiveDate</code> when fares change; clients cache data for 30 days and check GitHub once per month.
          </li>
        </ol>
      </section>
    </div>
  );
}
