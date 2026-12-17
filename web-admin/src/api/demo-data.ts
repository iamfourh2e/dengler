import type { MapBundle } from "./types"

const nowISO = new Date().toISOString()
const expiredISO = new Date(Date.now() - 48 * 3600 * 1000).toISOString()
const nextMonthISO = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString()

// Offline / backend-unavailable demo bundle mirroring backend/cmd/seed/main.go
export const DEMO_MAP_BUNDLE: MapBundle = {
  synced_at: nowISO,
  is_demo: true,
  checkpoints: [
    {
      id: "demo-cp-1",
      slug: "popokvil-waterfall-kampot",
      name: { en: "Popokvil Waterfall", km: "ទឹកជ្រោះពពកវិល" },
      notes: {
        en: "Two-tier waterfall on Bokor Mountain plateau. Cooler mountain climate and mist.",
        km: "ទឹកជ្រោះពីរជាន់លើភ្នំបូកគោ មានអាកាសធាតុត្រជាក់ និងអ័ព្ទ។",
      },
      province: "PROVINCE_KAMPOT",
      category: "CHECKPOINT_CATEGORY_ATTRACTION",
      location: { lng: 104.0512, lat: 10.6598 },
      safety: {
        status: "SAFETY_LEVEL_CAUTION",
        summary: {
          en: "Slippery basalt rocks and dense fog after 3 PM during wet season.",
          km: "ថ្មរអិល និងអ័ព្ទក្រាស់ក្រោយម៉ោង ៣ រសៀលក្នុងរដូវវស្សា។",
        },
        last_verified_at: nowISO,
        is_stale: false,
      },
      access_types: ["ACCESS_TYPE_CAR", "ACCESS_TYPE_MOTORBIKE"],
      facilities: [
        "FACILITY_PARKING",
        "FACILITY_RESTROOM",
        "FACILITY_FOOD_STALL",
      ],
      entry_fee: {
        local_khr: 2000,
        foreigner_usd: 2,
        note: { en: "Bokor National Park entry" },
      },
      signal_coverage: {
        smart: "SIGNAL_STRENGTH_GOOD",
        cellcard: "SIGNAL_STRENGTH_WEAK",
        metfone: "SIGNAL_STRENGTH_GOOD",
      },
      emergency_contacts: [
        {
          label: { en: "Bokor Park Ranger", km: "ឧទ្យានុរក្សបូកគោ" },
          phone: "+855-12-811-117",
          type: "EMERGENCY_CONTACT_TYPE_RANGER",
        },
        {
          label: { en: "Kampot Tourist Police", km: "ប៉ូលិសទេសចរណ៍កំពត" },
          phone: "+855-12-942-484",
          type: "EMERGENCY_CONTACT_TYPE_POLICE_TOURIST",
        },
      ],
      is_published: true,
    },
    {
      id: "demo-cp-2",
      slug: "bousra-waterfall-mondulkiri",
      name: { en: "Bousra Waterfall Eco-Park", km: "ទឹកជ្រោះប៊ូស្រា" },
      notes: {
        en: "Iconic three-tier waterfall in Mondulkiri with zipline and Bunong craft stalls.",
        km: "ទឹកជ្រោះបីជាន់ដ៏ល្បីនៅខេត្តមណ្ឌលគិរី។",
      },
      province: "PROVINCE_MONDULKIRI",
      category: "CHECKPOINT_CATEGORY_ATTRACTION",
      location: { lng: 107.4178, lat: 12.5674 },
      safety: {
        status: "SAFETY_LEVEL_SAFE",
        summary: {
          en: "Reinforced wooden staircases and active park staff on duty.",
          km: "មានជណ្តើរឈើរឹងមាំ និងបុគ្គលិកឧទ្យានប្រចាំការ។",
        },
        last_verified_at: nowISO,
        is_stale: false,
      },
      access_types: ["ACCESS_TYPE_CAR", "ACCESS_TYPE_MOTORBIKE"],
      facilities: [
        "FACILITY_PARKING",
        "FACILITY_RESTROOM",
        "FACILITY_FOOD_STALL",
        "FACILITY_DRINKING_WATER",
      ],
      entry_fee: { local_khr: 5000, foreigner_usd: 3 },
      signal_coverage: {
        smart: "SIGNAL_STRENGTH_GOOD",
        cellcard: "SIGNAL_STRENGTH_WEAK",
        metfone: "SIGNAL_STRENGTH_GOOD",
      },
      emergency_contacts: [
        {
          label: { en: "Mondulkiri Ranger Post", km: "ប៉ុស្តិ៍ឧទ្យានុរក្សមណ្ឌលគិរី" },
          phone: "+855-97-777-8119",
          type: "EMERGENCY_CONTACT_TYPE_RANGER",
        },
      ],
      is_published: true,
    },
    {
      id: "demo-cp-3",
      slug: "chi-phat-cbet-koh-kong",
      name: { en: "Chi Phat CBET Ranger Station", km: "ស្ថានីយអេកូទេសចរណ៍ជីផាត" },
      notes: {
        en: "Main Cardamom Mountains eco-tourism hub. Mandatory trek registration.",
        km: "មជ្ឈមណ្ឌលអេកូទេសចរណ៍សហគមន៍ជីផាត ជួរភ្នំក្រវាញ។",
      },
      province: "PROVINCE_KOH_KONG",
      category: "CHECKPOINT_CATEGORY_RANGER_STATION",
      location: { lng: 103.4886, lat: 11.2981 },
      safety: {
        status: "SAFETY_LEVEL_SAFE",
        summary: {
          en: "Register all multi-day Cardamom treks here and hire certified local guides.",
          km: "ចុះឈ្មោះមុនដើរព្រៃ និងប្រើមគ្គុទ្ទេសក៍សហគមន៍។",
        },
        last_verified_at: nowISO,
        is_stale: false,
      },
      access_types: [
        "ACCESS_TYPE_BOAT",
        "ACCESS_TYPE_FOUR_BY_FOUR",
        "ACCESS_TYPE_MOTORBIKE",
      ],
      facilities: [
        "FACILITY_DRINKING_WATER",
        "FACILITY_FOOD_STALL",
        "FACILITY_GUIDE_REQUIRED",
        "FACILITY_RESTROOM",
      ],
      signal_coverage: {
        smart: "SIGNAL_STRENGTH_WEAK",
        cellcard: "SIGNAL_STRENGTH_NONE",
        metfone: "SIGNAL_STRENGTH_GOOD",
      },
      emergency_contacts: [
        {
          label: { en: "Chi Phat CBET Desk", km: "ការិយាល័យសហគមន៍ជីផាត" },
          phone: "+855-97-888-2311",
          type: "EMERGENCY_CONTACT_TYPE_RANGER",
        },
      ],
      is_published: true,
    },
    {
      id: "demo-cp-4",
      slug: "khnong-phsar-base-camp",
      name: { en: "Khnong Phsar Base Camp Trailhead", km: "ច្រកចូលឡើងភ្នំខ្នងផ្សារ" },
      notes: {
        en: "Gateway to Cambodia's highest savannah ridge hike (1,017 m).",
        km: "ច្រកចូលឡើងភ្នំខ្នងផ្សារ ខេត្តកំពង់ស្ពឺ។",
      },
      province: "PROVINCE_KAMPONG_SPEU",
      category: "CHECKPOINT_CATEGORY_TRAILHEAD",
      location: { lng: 103.9044, lat: 11.7131 },
      safety: {
        status: "SAFETY_LEVEL_CAUTION",
        summary: {
          en: "Local community guide mandatory; carry >= 3L water and rain shell.",
          km: "ត្រូវមានមគ្គុទ្ទេសក៍សហគមន៍ និងត្រៀមទឹកយ៉ាងតិច ៣ លីត្រ។",
        },
        last_verified_at: nowISO,
        is_stale: false,
      },
      access_types: ["ACCESS_TYPE_FOUR_BY_FOUR", "ACCESS_TYPE_HIKE_ONLY"],
      facilities: [
        "FACILITY_GUIDE_REQUIRED",
        "FACILITY_CAMPING_ALLOWED",
        "FACILITY_PARKING",
      ],
      signal_coverage: {
        smart: "SIGNAL_STRENGTH_NONE",
        cellcard: "SIGNAL_STRENGTH_NONE",
        metfone: "SIGNAL_STRENGTH_WEAK",
      },
      emergency_contacts: [
        {
          label: { en: "Taing Bampong Community Ranger", km: "សហគមន៍តាំងបំពង់" },
          phone: "+855-97-612-0044",
          type: "EMERGENCY_CONTACT_TYPE_RANGER",
        },
      ],
      is_published: true,
    },
    {
      id: "demo-cp-5",
      slug: "angkor-tourist-police-hq",
      name: { en: "Angkor Tourist Police HQ", km: "ទីស្នាក់ការប៉ូលិសទេសចរណ៍អង្គរ" },
      notes: {
        en: "24/7 multilingual tourist assistance near Angkor Wat south gate.",
        km: "សេវាជំនួយទេសចរណ៍ ២៤ ម៉ោងជិតអង្គរវត្ត។",
      },
      province: "PROVINCE_SIEM_REAP",
      category: "CHECKPOINT_CATEGORY_POLICE_TOURIST",
      location: { lng: 103.8615, lat: 13.409 },
      safety: {
        status: "SAFETY_LEVEL_SAFE",
        summary: {
          en: "24/7 emergency response and lost-document support.",
          km: "ប្រចាំការ ២៤ ម៉ោង។",
        },
        last_verified_at: nowISO,
        is_stale: false,
      },
      access_types: ["ACCESS_TYPE_CAR", "ACCESS_TYPE_MOTORBIKE"],
      facilities: ["FACILITY_PARKING", "FACILITY_RESTROOM"],
      signal_coverage: {
        smart: "SIGNAL_STRENGTH_GOOD",
        cellcard: "SIGNAL_STRENGTH_GOOD",
        metfone: "SIGNAL_STRENGTH_GOOD",
      },
      emergency_contacts: [
        {
          label: { en: "Angkor Tourist Police", km: "ប៉ូលិសទេសចរណ៍អង្គរ" },
          phone: "+855-12-402-424",
          type: "EMERGENCY_CONTACT_TYPE_POLICE_TOURIST",
        },
      ],
      is_published: true,
    },
    {
      id: "demo-cp-6",
      slug: "koh-rong-long-set-pier",
      name: {
        en: "Koh Rong Long Set (4K) Beach Pier",
        km: "កំពង់ផែឆ្នេរឡុងសិត កោះរ៉ុង",
      },
      notes: {
        en: "Calm turquoise beach pier with ferry transfers from Sihanoukville.",
        km: "កំពង់ផែឆ្នេរខ្សាច់ស កោះរ៉ុង។",
      },
      province: "PROVINCE_PREAH_SIHANOUK",
      category: "CHECKPOINT_CATEGORY_ATTRACTION",
      location: { lng: 103.2856, lat: 10.6788 },
      safety: {
        status: "SAFETY_LEVEL_SAFE",
        summary: {
          en: "Safe swimming in dry season; check ferry weather advisories in monsoon.",
          km: "សុវត្ថិភាពសម្រាប់ហែលទឹករដូវប្រាំង។",
        },
        last_verified_at: nowISO,
        is_stale: false,
      },
      access_types: ["ACCESS_TYPE_BOAT"],
      facilities: [
        "FACILITY_FOOD_STALL",
        "FACILITY_RESTROOM",
        "FACILITY_DRINKING_WATER",
      ],
      signal_coverage: {
        smart: "SIGNAL_STRENGTH_GOOD",
        cellcard: "SIGNAL_STRENGTH_GOOD",
        metfone: "SIGNAL_STRENGTH_GOOD",
      },
      emergency_contacts: [
        {
          label: { en: "Koh Rong Clinic", km: "មណ្ឌលសុខភាពកោះរ៉ុង" },
          phone: "+855-16-555-911",
          type: "EMERGENCY_CONTACT_TYPE_MEDICAL",
        },
      ],
      is_published: true,
    },
  ],
  safety_zones: [
    {
      id: "demo-sz-1",
      name: {
        en: "Cardamom Lower River — Flash Flood Risk",
        km: "តំបន់ទឹកជំនន់រហ័ស ជួរភ្នំក្រវាញ",
      },
      province: "PROVINCE_KOH_KONG",
      level: "SAFETY_LEVEL_RESTRICTED",
      reason: {
        en: "Rapid river rise during monsoon storms. Lower crossing closed without ranger escort.",
        km: "ទឹកហូរឡើងខ្លាំងពេលមានភ្លៀងធ្លាក់។ បិទការឆ្លងកាត់ដោយគ្មានឧទ្យានុរក្ស។",
      },
      geometry_type: "CIRCLE",
      center: { lng: 103.445, lat: 11.335 },
      radius_m: 4500,
      valid_until: expiredISO,
      last_verified_at: expiredISO,
      is_active: true,
      review_state: "REVIEW_STATE_EXPIRED_PENDING_REVIEW",
      is_stale: true,
    },
    {
      id: "demo-sz-2",
      name: { en: "Bokor Cliff Fog & Wind Advisory", km: "តំបន់អ័ព្ទក្រាស់លើភ្នំបូកគោ" },
      province: "PROVINCE_KAMPOT",
      level: "SAFETY_LEVEL_CAUTION",
      reason: {
        en: "Visibility drops below 20m after 3 PM. Ride slowly with headlights on.",
        km: "អ័ព្ទក្រាស់មើលឃើញតិចជាង ២០ ម៉ែត្រក្រោយម៉ោង ៣ រសៀល។",
      },
      geometry_type: "CIRCLE",
      center: { lng: 104.045, lat: 10.642 },
      radius_m: 3500,
      valid_until: nextMonthISO,
      last_verified_at: nowISO,
      is_active: true,
      review_state: "REVIEW_STATE_ACTIVE",
      is_stale: false,
    },
    {
      id: "demo-sz-3",
      name: {
        en: "Angkor Core Temple Safe Tourism Zone",
        km: "តំបន់ទេសចរណ៍សុវត្ថិភាពអង្គរ",
      },
      province: "PROVINCE_SIEM_REAP",
      level: "SAFETY_LEVEL_SAFE",
      reason: {
        en: "Active Tourist Police patrols, paved roads, and full 4G coverage.",
        km: "មានប៉ូលិសទេសចរណ៍ប្រចាំការ និងសេវាទូរស័ព្ទពេញលេញ។",
      },
      geometry_type: "CIRCLE",
      center: { lng: 103.867, lat: 13.4125 },
      radius_m: 5000,
      valid_until: nextMonthISO,
      last_verified_at: nowISO,
      is_active: true,
      review_state: "REVIEW_STATE_ACTIVE",
      is_stale: false,
    },
  ],
}
