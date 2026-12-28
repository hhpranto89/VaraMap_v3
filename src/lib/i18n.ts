import type { Language } from '../types/fares';

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBnDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

export function formatNum(value: number, lang: Language, decimals = 0): string {
  const formatted = value.toFixed(decimals);
  return lang === 'bn' ? toBnDigits(formatted) : formatted;
}

export function formatCurrency(value: number, symbol: string, lang: Language): string {
  const rounded = Math.round(value);
  return `${symbol}${lang === 'bn' ? toBnDigits(rounded) : rounded}`;
}

export function formatDurationClock(totalSec: number, lang: Language): string {
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const str = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return lang === 'bn' ? toBnDigits(str) : str;
}

/**
 * Formats minutes as hours + minutes (e.g., 75 -> "১ ঘণ্টা ১৫ মিনিট" / "1 hr 15 min").
 */
export function formatDuration(totalMinutes: number, lang: Language): string {
  const mins = Math.max(1, Math.round(totalMinutes));
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hrs === 0) {
    return lang === 'bn' ? `${toBnDigits(mins)} মিনিট` : `${mins} min`;
  }
  if (rem === 0) {
    return lang === 'bn' ? `${toBnDigits(hrs)} ঘণ্টা` : `${hrs} hr`;
  }
  return lang === 'bn'
    ? `${toBnDigits(hrs)} ঘণ্টা ${toBnDigits(rem)} মিনিট`
    : `${hrs} hr ${rem} min`;
}

export function formatDhakaDateTime(isoString: string, lang: Language): string {
  try {
    const dt = new Date(isoString);
    return new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-GB', {
      timeZone: 'Asia/Dhaka',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(dt);
  } catch {
    return isoString;
  }
}

export function formatDhakaDate(dateStr: string, lang: Language): string {
  try {
    const dt = new Date(`${dateStr}T00:00:00+06:00`);
    return new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-GB', {
      timeZone: 'Asia/Dhaka',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(dt);
  } catch {
    return dateStr;
  }
}

export const UI_COPY = {
  en: {
    brand: 'VaraMap',
    navCalculator: 'Map & Fares',
    navRoutes: 'Bus Routes',
    navAdmin: 'Admin JSON',
    navFaresGuide: 'Official Fare Chart',
    navAbout: 'About Us',
    langToggle: 'বাংলা',
    menuLabel: 'Menu',
    originLabel: 'Origin',
    originPlaceholder: 'Your location or start...',
    destLabel: 'Destination',
    destPlaceholder: 'Where to in Dhaka?',
    searchSinglePlaceholder: 'Search destination in Dhaka',
    yourLocation: 'Your location',
    directionsBtn: 'Directions',
    useMyLocation: 'My location',
    maxFareLabel: 'Max fare',
    perPersonFare: 'Per person fare',
    fullReserveFare: 'Full vehicle reserve fare',
    maxTotalFare: 'Max total fare',
    actualDistanceLabel: 'Distance',
    metroTitle: 'Dhaka Metro Rail',
    metroRapidPass: 'Rapid Pass',
    metroStationsLabel: 'stations',
    feederLabel: 'First/last mile:',
    feederAuto: 'Auto',
    feederWalk: 'Walk',
    feederRickshaw: 'Rickshaw',
    feederERickshaw: 'E-Rickshaw',
    feederCng: 'CNG',
    feederBike: 'Bike',
    tabSplit: 'Split Trip',
    splitHeading: 'Build custom broken journey',
    splitSub: 'Split your trip distance into legs (Bus → Rickshaw → CNG → Metro) to see exact combined fare.',
    splitAddLeg: 'Add next leg',
    splitRemaining: 'Remaining',
    splitTotal: 'Combined total',
    splitLegLabel: 'Leg',
    splitAutoFill: 'Fill remaining',
    splitReset: 'Reset',
    pinOrigin: 'Pin start',
    pinDest: 'Pin dest',
    pinActiveOrigin: 'Tap anywhere on the map to set start',
    pinActiveDest: 'Tap anywhere on the map to set destination',
    cancelPin: 'Cancel',
    swapLocations: 'Swap origin and destination',
    clearTrip: 'Clear',
    locating: 'Locating...',
    geoDenied: 'Location permission denied or unavailable. Please search or tap the map.',
    outsideDhaka: 'Outside Dhaka bounds. Please pick a location inside Greater Dhaka.',
    calculatingRoutes: 'Finding closest routes...',
    mapEmptyHint: 'Tap anywhere on the map or search a destination to see routes & fares.',
    droppedPinTitle: 'Dropped pin',
    setAsOrigin: 'Start here',
    setAsDest: 'Directions',
    closestRouteBadge: 'Closest route',
    altRouteLabel: 'longer alt shown',
    mapLegendDrive: 'Road / Bus / Car',
    mapLegendTwoWheeler: 'CNG / Bike',
    mapLegendLocal: 'Local / Rickshaw',
    mapLegendTracked: 'Live tracked path',
    resultsHeading: 'Routes & fares',
    resultsSub: 'Sorted by closest route. Tap any option to view path.',
    tabConnected: 'Connected',
    tabAll: 'All modes',
    catBus: 'Bus',
    catLocal: 'Local',
    catTwoWheeler: 'CNG & Bike',
    catCar: 'Car / Taxi',
    connectedHeading: 'Multi-modal & transfer routes',
    connectedEmpty: 'Pick locations farther apart to see connected bus + local transfer options.',
    directHeading: 'Direct vehicles',
    noTripTitle: 'Where in Dhaka are you going?',
    noTripBody:
      'Search a destination, tap any point on the map, or load a corridor from Bus Routes. See closest road routes, connected transfers, and live fares.',
    cachedBadge: 'Cached / Offline Tariff',
    verifyGazette: 'Verify Gazette',
    operatorSet: 'Operator-set',
    estimateRef: 'Estimate',
    chartMatched: 'Stop-to-stop chart',
    distanceFallback: 'Per-km fallback',
    minFareApplied: 'Min fare',
    segmentBreakdown: 'Stop breakdown',
    hideBreakdown: 'Hide stops',
    distanceUnit: 'km',
    minUnit: 'min',
    tariffMetaVersion: 'Tariff',
    tariffMetaEffective: 'Effective',
    tariffMetaSynced: 'Synced',
    tariffMetaCycle: 'Cycle',
    forceRefresh: 'Refresh Tariff',
    refreshing: 'Refreshing...',
    routeFallbackNotice: 'Estimated straight-line distance used (routing unavailable for this mode).',
    // Bottom sheet controls
    sheetShowList: 'Show fares',
    sheetHideList: 'Map view',
    sheetExpand: 'Expand',
    sheetCollapse: 'Collapse',
    // Live tracking
    trackRideBtn: 'Start & Track Ride',
    trackingTitle: 'Live Trip Tracking',
    trackingPaused: 'Paused',
    trackingLive: 'Auto-calculating fare from live GPS',
    plannedFareLabel: 'Planned',
    liveFareLabel: 'Current fare',
    liveDistanceLabel: 'Traveled',
    liveTimeLabel: 'Elapsed',
    pauseBtn: 'Pause',
    resumeBtn: 'Resume',
    endTripBtn: 'Drop off / End',
    gpsWaitHint: 'Waiting for GPS lock… keep location enabled to track your fare.',
    recenterMap: 'Recenter',
    // Trip summary modal
    summaryTitle: 'Trip fare summary',
    summarySub: 'Fare calculated from your real GPS route and actual drop-off point.',
    summaryPlannedHeading: 'Direct shortest route',
    summaryActualHeading: 'Actual route traveled',
    summaryExactMatch: 'Matched planned fare',
    summarySaved: 'Lower than planned by',
    summaryExtra: 'Higher than planned by',
    summaryCompareOther: 'Same actual distance in other vehicles',
    summaryDoneBtn: 'Done',
    summaryNewTripBtn: 'New Trip',
    // Bus routes & Admin
    busRoutesHeading: 'Dhaka bus route fare charts',
    busRoutesSub:
      'Editable reference stop-to-stop charts loaded from the active JSON tariff. Select any route to load its endpoints on the map.',
    useRouteEndpoints: 'Load on map',
    stopsCount: 'stops',
    adminHeading: 'Tariff JSON studio',
    adminSub:
      'Configure your GitHub raw JSON URL, trigger a manual refresh, edit rules locally, and export updated fares.json to commit to GitHub.',
    syncStatusTitle: 'Active tariff sync status',
    sourceUrlLabel: 'GitHub JSON URL',
    sourceUrlHint:
      'Supports raw.githubusercontent.com or jsDelivr CDN URLs. Saved locally for this browser.',
    saveUrlBtn: 'Save URL',
    clearCacheBtn: 'Clear local cache',
    visualEditorTab: 'Vehicle rules',
    jsonEditorTab: 'Raw JSON',
    copyJson: 'Copy JSON',
    copiedJson: 'Copied',
    downloadJson: 'Download fares.json',
    applyLocalPreview: 'Preview locally',
    appliedPreview: 'Local preview applied',
    resetSeed: 'Reload from GitHub',
    validJson: 'Valid schema',
    invalidJson: 'Validation error',
    sourceRemote: 'Remote GitHub JSON',
    sourceSeed: 'Bundled seed file',
    sourceOverride: 'Local admin preview',
    setupHeading: 'GitHub monthly sync rules',
    setupText1:
      'Fares refresh automatically only when the Asia/Dhaka date enters a new month (YYYY-MM) different from the cached cycleKey.',
    setupText2:
      'Google Maps tiles, scripts, and route polylines are never saved to localStorage or IndexedDB; only the active trip stays in memory.',
    backToCalc: 'Back to map',
    baseFare: 'Base fare',
    baseDistance: 'Included km',
    perKm: 'Per extra km',
    perMin: 'Per min',
    minFare: 'Min fare',
    verifyToggle: 'Verify gazette badge',
    fareErrorPrefix: 'Unable to compute route.',
    routeErrorHelp: 'Check network connectivity or retry.',
    retryBtn: 'Retry',
    // Official Fare Rules & Gazette Guide
    fareGuideBtnTitle: 'Official fare rules & chart',
    fareGuideBtnSub: 'Tap to see how every fare is calculated',
    fareGuideHeading: 'Official fare rules & gazette chart',
    fareGuideSub:
      'Transparent breakdown of rates, formulas, and reference notices loaded directly from your active fares.json file.',
    fareGuideFormulaLabel: 'Calculation formula',
    fareGuideIncludedKm: 'Base km',
    fareGuideExtraKm: 'Extra / km',
    fareGuideWaitingMin: 'Time / min',
    fareGuideMaxFareCap: 'Max cap',
    fareGuideRounding: 'Rounding',
    fareGuideGazetteLabel: 'Gazette / Source',
    fareGuideMetroChartHeading: 'Metro Rail (MRT-6) reference chart',
    fareGuideMetroFromUttara: 'Distance & fare from Uttara North',
    fareGuideRapidPassCol: 'Rapid Pass',
    fareGuideSingleCol: 'Single',
    fareGuideStationCol: 'Station',
    fareGuideBusChartHeading: 'Bus route stop-to-stop charts',
    fareGuideBusChartSub: 'Currently loaded in fares.json. Tap below to inspect all stops or load on map.',
    fareGuideViewBusRoutes: 'Open all bus routes',
    fareGuideGithubSyncTitle: 'GitHub JSON auto-sync',
    fareGuideGithubSyncDesc:
      'Commit an updated fares.json to your GitHub repo and connect its raw URL in Admin JSON. The app automatically checks once every new Dhaka month (or immediately via Refresh Tariff) and updates every calculation and chart here.',
    fareGuideOpenAdmin: 'Configure GitHub URL',
    // About Us, Install, Developer Credit & Schedule
    aboutHeading: 'About this app',
    aboutIntro:
      'A mobile-first Dhaka transit and fare helper built to make daily commuting transparent. Find the closest route, compare maximum reference fares across buses, Metro Rail, CNG, bikes, rickshaws, and cars, plan broken journeys, and verify how every fare is calculated.',
    aboutTransparency:
      'Reference fares, formulas, and bus/metro charts are loaded from an editable monthly JSON file so rates remain transparent and easy to update whenever government notices change.',
    aboutFeaturesHeading: 'Key features',
    aboutContactNote:
      'Have a complaint, feedback, route correction, or feature suggestion? Reach out directly via email or visit the website.',
    developedBy: 'Developed by',
    emailBtn: 'Email',
    websiteBtn: 'Website',
    installAppBtn: 'Install App',
    installGuideTitle: 'Install on your device',
    installGuideAndroid:
      'Open browser menu (⋮) and tap "Install app" or "Add to Home screen" to install directly on your phone.',
    installGuideIos:
      'On iPhone/iPad Safari, tap the Share button and choose "Add to Home Screen".',
    offlineBanner: 'Offline mode — showing cached fare tariff',
    tabSchedule: 'Schedule',
    leaveNow: 'Leave now',
    schedNext: 'Next',
    schedArrive: 'Arrive',
    schedNoMatches: 'No direct scheduled bus/metro matches this exact pair — use Connected or Split Trip.',
    googleTransitBadge: 'Google Maps Live',
    googleTransitLoading: 'Checking Google Maps buses & metro…',
    googleTransitStops: 'stops',
    googleTransitWalk: 'Walk',
    googleTransitEvery: 'Every',
    googleTransitDirect: 'Direct',
    googleTransitTransfer: 'transfer',
    googleTransitTransfers: 'transfers',
    googleTransitEmptyNote:
      'Google Maps has no live bus feed for this corridor yet — showing local VMdata.json charts below.',
    googleTransitLocalHeading: 'Local chart schedules (VMdata.json)',
    googleTransitFareEst: 'Est. fare from VMdata.json rules',
  },
  bn: {
    brand: 'VaraMap',
    navCalculator: 'ম্যাপ ও ভাড়া',
    navRoutes: 'বাস রুট',
    navAdmin: 'অ্যাডমিন JSON',
    navFaresGuide: 'সরকারি ভাড়ার চার্ট',
    navAbout: 'আমাদের সম্পর্কে',
    langToggle: 'EN',
    menuLabel: 'মেনু',
    originLabel: 'শুরু',
    originPlaceholder: 'আপনার অবস্থান বা শুরুর স্থান...',
    destLabel: 'গন্তব্য',
    destPlaceholder: 'ঢাকায় কোথায় যাবেন?',
    searchSinglePlaceholder: 'ঢাকায় কোথায় যাবেন খুঁজুন...',
    yourLocation: 'আপনার অবস্থান',
    directionsBtn: 'দিকনির্দেশনা',
    useMyLocation: 'আমার অবস্থান',
    maxFareLabel: 'সর্বোচ্চ ভাড়া',
    perPersonFare: 'জনপ্রতি ভাড়া',
    fullReserveFare: 'ফুল গাড়ির রিজার্ভ ভাড়া',
    maxTotalFare: 'সর্বোচ্চ মোট ভাড়া',
    actualDistanceLabel: 'আসল দূরত্ব',
    metroTitle: 'ঢাকা মেট্রো রেল',
    metroRapidPass: 'র‍্যাপিড পাস',
    metroStationsLabel: 'টি স্টেশন',
    feederLabel: 'সংযোগ যান:',
    feederAuto: 'স্বয়ংক্রিয়',
    feederWalk: 'হাঁটা',
    feederRickshaw: 'রিকশা',
    feederERickshaw: 'ই-রিকশা',
    feederCng: 'সিএনজি',
    feederBike: 'বাইক',
    tabSplit: 'ভেঙ্গে হিসাব',
    splitHeading: 'নিজের মতো ভেঙ্গে ভেঙ্গে যাত্রার হিসাব',
    splitSub: 'বাস, মেট্রো, রিকশা, অটো, সিএনজি বা বাইকে ভাগ করে মোট ভাড়া হিসাব করুন।',
    splitAddLeg: 'পরের ধাপ যোগ করুন',
    splitRemaining: 'বাকি দূরত্ব',
    splitTotal: 'সর্বমোট হিসাব',
    splitLegLabel: 'ধাপ',
    splitAutoFill: 'বাকি দূরত্ব দিন',
    splitReset: 'রিসেট',
    pinOrigin: 'শুরু পিন',
    pinDest: 'গন্তব্য পিন',
    pinActiveOrigin: 'ম্যাপের যেকোনো স্থানে ট্যাপ করে শুরু নির্ধারণ করুন',
    pinActiveDest: 'ম্যাপের যেকোনো স্থানে ট্যাপ করে গন্তব্য নির্ধারণ করুন',
    cancelPin: 'বাতিল',
    swapLocations: 'শুরু ও গন্তব্য বদলান',
    clearTrip: 'মুছুন',
    locating: 'অবস্থান খুঁজছে...',
    geoDenied: 'লোকেশন পারমিশন পাওয়া যায়নি। সার্চ করুন বা ম্যাপে ট্যাপ করুন।',
    outsideDhaka: 'ঢাকার সীমানার বাইরে। বৃহত্তর ঢাকার ভেতরে স্থান দিন।',
    calculatingRoutes: 'সবচেয়ে কাছের রুট খোঁজা হচ্ছে...',
    mapEmptyHint: 'ম্যাপে যেকোনো স্থানে ট্যাপ করুন অথবা গন্তব্য লিখে ভাড়া দেখুন।',
    droppedPinTitle: 'নির্বাচিত পিন',
    setAsOrigin: 'শুরু এখানে',
    setAsDest: 'যাত্রা এখানে',
    closestRouteBadge: 'সবচেয়ে কাছের রুট',
    altRouteLabel: 'বিকল্প রুট দেখানো হচ্ছে',
    mapLegendDrive: 'সড়ক / বাস / কার',
    mapLegendTwoWheeler: 'সিএনজি / বাইক',
    mapLegendLocal: 'স্থানীয় / রিকশা',
    mapLegendTracked: 'ট্র্যাক করা পথ',
    resultsHeading: 'রুট ও ভাড়ার তালিকা',
    resultsSub: 'সবচেয়ে কাছের রুট অনুযায়ী সাজানো। পথে দেখতে ট্যাপ করুন।',
    tabConnected: 'কানেকটেড',
    tabAll: 'সব মাধ্যম',
    catBus: 'বাস',
    catLocal: 'স্থানীয়',
    catTwoWheeler: 'সিএনজি ও বাইক',
    catCar: 'কার / ট্যাক্সি',
    connectedHeading: 'একাধিক / কানেকটেড রুট',
    connectedEmpty: 'কানেকটেড বাস + রিকশা/ই-রিকশা রুট দেখতে একটু দূরের গন্তব্য দিন।',
    directHeading: 'সরাসরি যানবাহন',
    noTripTitle: 'ঢাকার কোথায় যাবেন?',
    noTripBody:
      'গন্তব্য সার্চ করুন, ম্যাপের যেকোনো পয়েন্টে ট্যাপ করুন, অথবা বাস রুট থেকে একটি রুট লোড করুন। সবচেয়ে কাছের রুট, কানেকটেড ট্রান্সফার ও লাইভ ট্র্যাকিং ভাড়া দেখুন।',
    cachedBadge: 'ক্যাশড / অফলাইন ট্যারিফ',
    verifyGazette: 'গেজেট যাচাই',
    operatorSet: 'অপারেটর-নির্ধারিত',
    estimateRef: 'আনুমানিক',
    chartMatched: 'স্টপ-টু-স্টপ চার্ট',
    distanceFallback: 'কিমি-ভিত্তিক আনুমানিক',
    minFareApplied: 'সর্বনিম্ন ভাড়া',
    segmentBreakdown: 'স্টপ বিভাজন',
    hideBreakdown: 'লুকান',
    distanceUnit: 'কিমি',
    minUnit: 'মিনিট',
    tariffMetaVersion: 'ট্যারিফ',
    tariffMetaEffective: 'কার্যকর',
    tariffMetaSynced: 'সিঙ্ক',
    tariffMetaCycle: 'মাসিক চক্র',
    forceRefresh: 'ট্যারিফ রিফ্রেশ',
    refreshing: 'রিফ্রেশ হচ্ছে...',
    routeFallbackNotice: 'এই মোডের রুট পাওয়া যায়নি বলে আনুমানিক দূরত্ব দেখানো হয়েছে।',
    sheetShowList: 'ভাড়া দেখুন',
    sheetHideList: 'ম্যাপ দেখুন',
    sheetExpand: 'বড় করুন',
    sheetCollapse: 'ছোট করুন',
    // Live tracking
    trackRideBtn: 'যাত্রা শুরু ও ট্র্যাক করুন',
    trackingTitle: 'লাইভ যাত্রা ট্র্যাকিং',
    trackingPaused: 'বিরতি',
    trackingLive: 'লাইভ লোকেশন থেকে ভাড়া হিসাব হচ্ছে',
    plannedFareLabel: 'আগের ভাড়া',
    liveFareLabel: 'বর্তমান ভাড়া',
    liveDistanceLabel: 'অতিক্রান্ত',
    liveTimeLabel: 'সময়',
    pauseBtn: 'বিরতি',
    resumeBtn: 'চালু করুন',
    endTripBtn: 'নেমেছি / যাত্রা শেষ',
    gpsWaitHint: 'জিপিএস সিগন্যালের অপেক্ষায়… সঠিক ভাড়ার জন্য লোকেশন চালু রাখুন।',
    recenterMap: 'আবার কেন্দ্রে আনুন',
    // Trip summary modal
    summaryTitle: 'যাত্রা শেষের ভাড়ার হিসাব',
    summarySub: 'আপনি যে রুট দিয়ে গিয়ে যেখানে নেমেছেন তার প্রকৃত দূরত্ব ও সময় অনুযায়ী ভাড়া হিসাব হয়েছে।',
    summaryPlannedHeading: 'ডিরেক্ট সবচেয়ে কম রুট',
    summaryActualHeading: 'প্রকৃত ভ্রমণের রুট',
    summaryExactMatch: 'পরিকল্পিত ভাড়ার সমান',
    summarySaved: 'আগের চেয়ে কম লেগেছে',
    summaryExtra: 'আগের চেয়ে বেশি লেগেছে',
    summaryCompareOther: 'একই প্রকৃত দূরত্বে অন্য যানবাহনের ভাড়া',
    summaryDoneBtn: 'সম্পন্ন',
    summaryNewTripBtn: 'নতুন যাত্রা',
    // Bus routes & Admin
    busRoutesHeading: 'ঢাকার বাস রুট ভাড়ার চার্ট',
    busRoutesSub:
      'সক্রিয় JSON ট্যারিফ থেকে লোড করা সম্পাদনাযোগ্য রেফারেন্স চার্ট। ম্যাপে লোড করতে যেকোনো রুটে ট্যাপ করুন।',
    useRouteEndpoints: 'ম্যাপে লোড করুন',
    stopsCount: 'টি স্টপ',
    adminHeading: 'ট্যারিফ JSON স্টুডিও',
    adminSub:
      'গিটহাব raw JSON লিংক সেট করুন, ম্যানুয়ালি রিফ্রেশ করুন, ভাড়ার নিয়ম সম্পাদনা করুন এবং গিটহাবে কমিটের জন্য fares.json ডাউনলোড করুন।',
    syncStatusTitle: 'সক্রিয় ট্যারিফ সিঙ্ক অবস্থা',
    sourceUrlLabel: 'গিটহাব JSON লিংক',
    sourceUrlHint:
      'raw.githubusercontent.com বা jsDelivr CDN লিংক সমর্থন করে। কেবল এই ব্রাউজারে সংরক্ষিত থাকে।',
    saveUrlBtn: 'লিংক সংরক্ষণ',
    clearCacheBtn: 'ক্যাশ মুছুন',
    visualEditorTab: 'বাহনের নিয়ম',
    jsonEditorTab: 'র JSON',
    copyJson: 'JSON কপি',
    copiedJson: 'কপি হয়েছে',
    downloadJson: 'fares.json ডাউনলোড',
    applyLocalPreview: 'লোকালি প্রিভিউ',
    appliedPreview: 'লোকাল প্রিভিউ সক্রিয়',
    resetSeed: 'গিটহাব থেকে রিলোড',
    validJson: 'সঠিক স্কিমা',
    invalidJson: 'ভ্যালিডেশন ত্রুটি',
    sourceRemote: 'রিমোট গিটহাব JSON',
    sourceSeed: 'বান্ডেলড সিড ফাইল',
    sourceOverride: 'লোকাল অ্যাডমিন প্রিভিউ',
    setupHeading: 'মাসিক গিটহাব সিঙ্ক নিয়ম',
    setupText1:
      'এশিয়া/ঢাকা সময় অনুযায়ী নতুন মাস (YYYY-MM) শুরু হলে এবং ক্যাশড cycleKey ভিন্ন হলেই কেবল JSON স্বয়ংক্রিয়ভাবে আপডেট হয়।',
    setupText2:
      'গুগল ম্যাপস টাইল, স্ক্রিপ্ট বা রুট পলিলাইন কখনো localStorage বা IndexedDB-তে সংরক্ষণ করা হয় না।',
    backToCalc: 'ম্যাপে ফিরে যান',
    baseFare: 'বেস ভাড়া',
    baseDistance: 'অন্তর্ভুক্ত কিমি',
    perKm: 'অতিরিক্ত কিমি',
    perMin: 'প্রতি মিনিট',
    minFare: 'সর্বনিম্ন ভাড়া',
    verifyToggle: 'গেজেট যাচাই ব্যাজ',
    fareErrorPrefix: 'রুট হিসাব করা যায়নি।',
    routeErrorHelp: 'নেটওয়ার্ক সংযোগ পরীক্ষা করুন বা আবার চেষ্টা করুন।',
    retryBtn: 'আবার চেষ্টা',
    // Official Fare Rules & Gazette Guide
    fareGuideBtnTitle: 'সরকারি ভাড়ার হিসাব ও চার্ট দেখুন',
    fareGuideBtnSub: 'কোন গাড়ির ভাড়া কীভাবে হিসাব হয়েছে দেখুন',
    fareGuideHeading: 'সরকারি ভাড়ার নিয়ম ও গেজেট চার্ট',
    fareGuideSub:
      'সক্রিয় fares.json ফাইল থেকে লোড করা প্রতিটি যানবাহনের ভাড়ার সূত্র, হার ও গেজেট রেফারেন্সের পূর্ণাঙ্গ তালিকা।',
    fareGuideFormulaLabel: 'ভাড়া হিসাবের সূত্র',
    fareGuideIncludedKm: 'অন্তর্ভুক্ত কিমি',
    fareGuideExtraKm: 'অতিরিক্ত / কিমি',
    fareGuideWaitingMin: 'সময় / মিনিট',
    fareGuideMaxFareCap: 'সর্বোচ্চ ভাড়া',
    fareGuideRounding: 'রাউন্ডিং',
    fareGuideGazetteLabel: 'গেজেট / উৎস',
    fareGuideMetroChartHeading: 'মেট্রো রেল (MRT-6) ভাড়ার চার্ট',
    fareGuideMetroFromUttara: 'উত্তরা উত্তর থেকে দূরত্ব ও ভাড়া',
    fareGuideRapidPassCol: 'র‍্যাপিড পাস',
    fareGuideSingleCol: 'সিঙ্গেল',
    fareGuideStationCol: 'স্টেশন',
    fareGuideBusChartHeading: 'বাস রুটের স্টপ-টু-স্টপ চার্ট',
    fareGuideBusChartSub: 'বর্তমান fares.json-এ সংরক্ষিত রুটসমূহ। সব স্টপ দেখতে বা ম্যাপে লোড করতে নিচে চাপুন।',
    fareGuideViewBusRoutes: 'সব বাস রুট দেখুন',
    fareGuideGithubSyncTitle: 'গিটহাব JSON থেকে স্বয়ংক্রিয় আপডেট',
    fareGuideGithubSyncDesc:
      'আপনার গিটহাব রিপোতে নতুন fares.json আপলোড করে অ্যাডমিন JSON পেজে raw লিংক বসিয়ে দিন। সরকার ভাড়া বদলালে কেবল ওই JSON ফাইলটি আপডেট করলেই পুরো অ্যাপের হিসাব ও চার্ট আপডেট হয়ে যাবে।',
    fareGuideOpenAdmin: 'গিটহাব লিংক সেট করুন',
    // About Us, Install, Developer Credit & Schedule
    aboutHeading: 'আমাদের সম্পর্কে',
    aboutIntro:
      'ঢাকার প্রতিদিনের যাতায়াতে স্বচ্ছ ভাড়া ও সহজ রুট জানার জন্য তৈরি মোবাইল-বান্ধব অ্যাপ। সবচেয়ে কাছের রুট খুঁজে বাস, মেট্রো রেল, সিএনজি, বাইক, রিকশা, অটো ও ট্যাক্সির সর্বোচ্চ ভাড়া তুলনা করা, ভেঙ্গে ভেঙ্গে যাত্রার হিসাব করা এবং সরকারি ভাড়ার সূত্র দেখা যায় এক জায়গাতেই।',
    aboutTransparency:
      'সকল ভাড়ার হার, সূত্র ও বাস/মেট্রো চার্ট একটি সম্পাদনাযোগ্য মাসিক JSON ফাইল থেকে লোড হয়—সরকার ভাড়া পরিবর্তন করলে নতুন JSON আপডেট করলেই পুরো অ্যাপের হিসাব আপডেট হয়ে যায়।',
    aboutFeaturesHeading: 'অ্যাপের মূল সুবিধাসমূহ',
    aboutContactNote:
      'যেকোনো অভিযোগ, মতামত, ভাড়ার সংশোধনী বা পরামর্শ জানাতে সরাসরি ইমেইল করুন অথবা ওয়েবসাইট ভিজিট করুন।',
    developedBy: 'Developed by',
    emailBtn: 'ইমেইল',
    websiteBtn: 'ওয়েবসাইট',
    installAppBtn: 'অ্যাপ ইনস্টল করুন',
    installGuideTitle: 'ফোনে অ্যাপ ইনস্টল করুন',
    installGuideAndroid:
      'ব্রাউজারের মেনু (⋮) খুলে "Install app" অথবা "Add to Home screen" চাপলে ফোনের হোম-স্ক্রিনে অ্যাপটি ইনস্টল হয়ে যাবে।',
    installGuideIos:
      'iPhone/iPad-এ Safari এর Share বাটনে চাপ দিয়ে "Add to Home Screen" সিলেক্ট করুন।',
    offlineBanner: 'অফলাইন মোড — সংরক্ষিত ভাড়ার তালিকা দেখানো হচ্ছে',
    tabSchedule: 'সময়সূচি',
    leaveNow: 'এখনই ছাড়ুন',
    schedNext: 'পরবর্তী',
    schedArrive: 'পৌঁছাবে',
    schedNoMatches: 'এই রুটে সরাসরি সময়সূচিযুক্ত বাস বা মেট্রো মেলেনি — কানেকটেড বা ভেঙ্গে হিসাব দেখুন।',
    googleTransitBadge: 'গুগল ম্যাপ লাইভ',
    googleTransitLoading: 'গুগল ম্যাপ থেকে বাস ও মেট্রো খোঁজা হচ্ছে…',
    googleTransitStops: 'টি স্টপ',
    googleTransitWalk: 'হাঁটা',
    googleTransitEvery: 'প্রতি',
    googleTransitDirect: 'সরাসরি',
    googleTransitTransfer: 'বার বদল',
    googleTransitTransfers: 'বার বদল',
    googleTransitEmptyNote:
      'এই রাস্তায় গুগল ম্যাপের লাইভ বাস ডেটা নেই — নিচে VMdata.json এর লোকাল চার্ট দেখানো হচ্ছে।',
    googleTransitLocalHeading: 'লোকাল চার্টের সময়সূচি (VMdata.json)',
    googleTransitFareEst: 'VMdata.json সূত্র অনুযায়ী আনুমানিক ভাড়া',
  },
} as const;
