import type { Locale } from "@/api/types"

export const LOCALE_STORAGE_KEY = "dengler_locale_v1"

export function loadSavedLocale(): Locale {
  try {
    const v = localStorage.getItem(LOCALE_STORAGE_KEY)
    return v === "km" ? "km" : "en"
  } catch {
    return "en"
  }
}

export function saveLocale(locale: Locale): void {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale)
  } catch {
    // ignore
  }
}

const dict = {
  en: {
    appSubtitle: "Verified tourism checkpoints, safety zones & emergency contacts",
    badgeRegion: "Cambodia Outdoor Safety Map",
    suggestSpot: "Suggest Spot / Hazard",
    googleSignIn: "Google Sign-In",
    signingIn: "Signing in...",
    adminPortal: "Admin Portal",
    searchPlaceholder: "Search waterfalls, trails, rangers...",
    allProvinces: "All Provinces",
    allSafety: "All Safety",
    safe: "Safe",
    caution: "Caution",
    restricted: "Restricted",
    restrictedExpired: "Restricted / Expired",
    expiredPending: "Expired — Pending Review",
    expiredAdvisoryWarning: "Advisory expired — do not assume this area is safe until re-verified by rangers.",
    saved: "Saved",
    save: "Save",
    checkpoints: "Checkpoints",
    safetyZones: "Safety Zones",
    zones: "zones",
    loading: "Loading...",
    noCheckpoints: "No checkpoints match your current filters.",
    noZones: "No active safety zones in this filter.",
    verified: "Verified",
    unverified: "Unverified",
    communityReported: "Community Reported",
    travelerConfirmations: "traveler confirmations",
    confirmAccurate: "Confirm Accurate",
    signInAndConfirm: "Sign in & Confirm",
    overviewNotes: "Overview & Field Notes",
    mobileSignal: "Cambodia Mobile Signal Coverage",
    access: "Access",
    facilities: "Facilities",
    entryFee: "Entry Fee",
    localFee: "Local",
    foreignerFee: "Foreigner",
    emergencyContacts: "Emergency Contacts",
    call: "Call",
    coords: "Coords",
    getDirections: "Get Directions",
    reportUpdate: "Report Update",
    focusOnMap: "Focus on map",
    radius: "Radius",
    signalGood: "Good",
    signalWeak: "Weak",
    signalNone: "None",
    suggestTitle: "Suggest a Checkpoint or Safety Update",
    suggestDesc: "Click or drag the blue pin on the map (or click Expand for full screen). All requests go to our Approval Queue before publishing.",
    useMyGps: "Use My GPS",
    submitForVerification: "Submit for Verification",
    submitting: "Submitting...",
    cancel: "Cancel",
  },
  km: {
    appSubtitle: "ចំណុចទេសចរណ៍ តំបន់សុវត្ថិភាព និងលេខសង្គ្រោះបន្ទាន់នៅកម្ពុជា",
    badgeRegion: "ផែនទីសុវត្ថិភាពទេសចរណ៍កម្ពុជា",
    suggestSpot: "ស្នើទីតាំង / រាយការណ៍",
    googleSignIn: "ចូលដោយ Google",
    signingIn: "កំពុងចូល...",
    adminPortal: "ផ្ទាំងគ្រប់គ្រង",
    searchPlaceholder: "ស្វែងរកទឹកជ្រោះ ផ្លូវដើរព្រៃ ឧទ្យានុរក្ស...",
    allProvinces: "គ្រប់ខេត្តទាំងអស់",
    allSafety: "គ្រប់កម្រិតសុវត្ថិភាព",
    safe: "សុវត្ថិភាព",
    caution: "ប្រុងប្រយ័ត្ន",
    restricted: "ហាមឃាត់",
    restrictedExpired: "ហាមឃាត់ / ផុតកំណត់",
    expiredPending: "ផុតកំណត់ — រង់ចាំត្រួតពិនិត្យ",
    expiredAdvisoryWarning: "ការជូនដំណឹងបានផុតកំណត់ — កុំសន្មត់ថាសុវត្ថិភាពរហូតដល់ឧទ្យានុរក្សពិនិត្យឡើងវិញ។",
    saved: "បានរក្សាទុក",
    save: "រក្សាទុក",
    checkpoints: "ចំណុចទីតាំង",
    safetyZones: "តំបន់សុវត្ថិភាព",
    zones: "តំបន់",
    loading: "កំពុងផ្ទុក...",
    noCheckpoints: "មិនមានចំណុចទីតាំងត្រូវនឹងការស្វែងរកទេ។",
    noZones: "មិនមានតំបន់សុវត្ថិភាពក្នុងការស្វែងរកនេះទេ។",
    verified: "បានផ្ទៀងផ្ទាត់",
    unverified: "មិនទាន់ផ្ទៀងផ្ទាត់",
    communityReported: "រាយការណ៍ដោយសហគមន៍",
    travelerConfirmations: "ការបញ្ជាក់ពីអ្នកដំណើរ",
    confirmAccurate: "បញ្ជាក់ថាត្រឹមត្រូវ",
    signInAndConfirm: "ចូល និងបញ្ជាក់",
    overviewNotes: "ព័ត៌មានទូទៅ និងកំណត់ចំណាំ",
    mobileSignal: "សេវាទូរស័ព្ទនៅកម្ពុជា",
    access: "មធ្យោបាយធ្វើដំណើរ",
    facilities: "សេវាកម្ម និងបរិក្ខារ",
    entryFee: "តម្លៃសំបុត្រចូល",
    localFee: "ភ្ញៀវជាតិ",
    foreignerFee: "ភ្ញៀវបរទេស",
    emergencyContacts: "លេខទំនាក់ទំនងសង្គ្រោះបន្ទាន់",
    call: "តេ",
    coords: "កូអរដោនេ",
    getDirections: "នាំផ្លូវ",
    reportUpdate: "រាយការណ៍បច្ចុប្បន្នភាព",
    focusOnMap: "មើលលើផែនទី",
    radius: "កាំរង្វង់",
    signalGood: "ខ្លាំង",
    signalWeak: "ខ្សោយ",
    signalNone: "គ្មានសេវា",
    suggestTitle: "ស្នើបន្ថែមចំណុចទីតាំង ឬបច្ចុប្បន្នភាពសុវត្ថិភាព",
    suggestDesc: "ចុច ឬអូសម្ជុលពណ៌ខៀវលើផែនទី (ឬចុច Expand ដើម្បីពង្រីក)។ សំណើទាំងអស់នឹងត្រូវត្រួតពិនិត្យមុនពេលផ្សព្វផ្សាយ។",
    useMyGps: "ប្រើទីតាំង GPS របស់ខ្ញុំ",
    submitForVerification: "ផ្ញើសម្រាប់ផ្ទៀងផ្ទាត់",
    submitting: "កំពុងផ្ញើ...",
    cancel: "បោះបង់",
  },
} as const

export type TranslationKey = keyof typeof dict.en

export function t(locale: Locale, key: TranslationKey): string {
  return dict[locale][key]
}
