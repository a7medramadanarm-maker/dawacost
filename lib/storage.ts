import AsyncStorage from "@react-native-async-storage/async-storage";
import type { LocationChange, Medication, SavedDrug, TreatmentDetails, TreatmentSheet } from "@/lib/calculator";
const CATALOG_KEY = "@dawacost/saved-drugs-v1";
const LEGACY_TREATMENT_KEY = "@dawacost/current-treatment-v1";
const TREATMENT_DRAFT_KEY = "@dawacost/current-treatment-draft-v2";
const DEPARTMENTS_KEY = "@dawacost/departments-v1";
const DEPARTMENTS_MIGRATION_KEY = "@dawacost/user-managed-departments-v2";
const TREATMENT_SHEETS_KEY = "@dawacost/saved-treatment-sheets-v1";
const DEFAULT_SERVICE_RATE_KEY = "@dawacost/default-service-rate-v1";
export type TreatmentDraft = TreatmentDetails & {
    activeSheetId: string | null;
    medications: Medication[];
};
async function readList<T>(key: string): Promise<T[]> {
    try {
        const raw = await AsyncStorage.getItem(key);
        if (!raw)
            return [];
        const value: unknown = JSON.parse(raw);
        return Array.isArray(value) ? (value as T[]) : [];
    }
    catch {
        return [];
    }
}
function withoutImages(medications: Medication[]) {
    return medications.map(({ imageUri: _imageUri, ...medication }) => medication);
}
function normalizeLocationChanges(value: unknown): LocationChange[] {
    if (!Array.isArray(value))
        return [];
    return value.flatMap((entry, index) => {
        if (!entry || typeof entry !== "object")
            return [];
        const item = entry as Partial<LocationChange>;
        if (typeof item.effectiveDate !== "string")
            return [];
        return [{
                id: typeof item.id === "string" ? item.id : `location-${index}`,
                effectiveDate: item.effectiveDate,
                department: typeof item.department === "string" ? item.department : "",
                ward: typeof item.ward === "string" ? item.ward : "",
            }];
    });
}
function normalizeDetails(details: Partial<TreatmentDetails>): TreatmentDetails {
    return {
        patientName: typeof details.patientName === "string" ? details.patientName : "",
        patientCode: typeof details.patientCode === "string" ? details.patientCode : "",
        startDate: typeof details.startDate === "string" ? details.startDate : "",
        endDate: typeof details.endDate === "string" ? details.endDate : "",
        totalMode: details.totalMode === "day" ? "day" : "period",
        calculationEndDate: typeof details.calculationEndDate === "string" ? details.calculationEndDate : undefined,
        isOngoing: details.isOngoing === true,
        department: typeof details.department === "string" ? details.department : "",
        ward: typeof details.ward === "string" ? details.ward : "",
        locationChanges: normalizeLocationChanges(details.locationChanges),
        serviceRate: typeof details.serviceRate === "number" && Number.isFinite(details.serviceRate) && details.serviceRate >= 0 ? details.serviceRate : 0,
    };
}
const LEGACY_PRESET_DEPARTMENTS = new Set([
    "الطوارئ", "العناية المركزة", "الباطنة", "الجراحة العامة", "القلب", "الأطفال",
    "النساء والتوليد", "الأورام", "الكلى", "الغسيل الكلوي", "المخ والأعصاب", "العظام",
    "الصدر", "الأنف والأذن والحنجرة", "العيون", "الجلدية", "المسالك البولية",
    "الحضانات", "العمليات", "الإفاقة", "المناظير", "الحروق", "العلاج الطبيعي",
]);
export async function loadDepartments(_sheets: TreatmentSheet[] = []): Promise<string[]> {
    const saved = await readList<string>(DEPARTMENTS_KEY);
    const migrated = await AsyncStorage.getItem(DEPARTMENTS_MIGRATION_KEY);
    const cleaned = migrated === "1"
        ? saved
        : saved.filter((value) => !LEGACY_PRESET_DEPARTMENTS.has(value.trim()));
    const unique = [...new Set(cleaned.map((value) => value.trim()).filter(Boolean))];
    await AsyncStorage.multiSet([
        [DEPARTMENTS_KEY, JSON.stringify(unique)],
        [DEPARTMENTS_MIGRATION_KEY, "1"],
    ]);
    return unique;
}
export async function storeDepartments(departments: string[]) {
    await AsyncStorage.setItem(DEPARTMENTS_KEY, JSON.stringify([...new Set(departments.map((value) => value.trim()).filter(Boolean))]));
}
export async function loadDefaultServiceRate() {
    try {
        const raw = await AsyncStorage.getItem(DEFAULT_SERVICE_RATE_KEY);
        if (raw === null)
            return 0;
        const value = Number(raw);
        return Number.isFinite(value) && value >= 0 ? value : 0;
    }
    catch {
        return 0;
    }
}
export async function storeDefaultServiceRate(rate: number) {
    if (!Number.isFinite(rate) || rate < 0)
        throw new Error("أدخل نسبة خدمة رقمية غير سالبة");
    await AsyncStorage.setItem(DEFAULT_SERVICE_RATE_KEY, String(rate));
}
export const loadSavedDrugs = () => readList<SavedDrug>(CATALOG_KEY);
export async function loadSavedTreatmentSheets(): Promise<TreatmentSheet[]> {
    const stored = await readList<Partial<TreatmentSheet>>(TREATMENT_SHEETS_KEY);
    return stored
        .filter((sheet): sheet is Partial<TreatmentSheet> & Pick<TreatmentSheet, "id" | "medications"> => Boolean(sheet.id) && Array.isArray(sheet.medications))
        .map((sheet) => ({
        ...normalizeDetails(sheet),
        id: sheet.id,
        medications: sheet.medications,
        updatedAt: typeof sheet.updatedAt === "number" ? sheet.updatedAt : Date.now(),
    }));
}
export async function loadTreatmentDraft(): Promise<TreatmentDraft> {
    try {
        const raw = await AsyncStorage.getItem(TREATMENT_DRAFT_KEY);
        if (raw) {
            const value: unknown = JSON.parse(raw);
            if (value && typeof value === "object" && "medications" in value && Array.isArray(value.medications)) {
                const draft = value as Partial<TreatmentDraft>;
                return {
                    ...normalizeDetails(draft),
                    activeSheetId: typeof draft.activeSheetId === "string" ? draft.activeSheetId : null,
                    medications: draft.medications as Medication[],
                };
            }
        }
    }
    catch {
    }
    return {
        patientName: "",
        patientCode: "",
        startDate: "",
        endDate: "",
        totalMode: "period",
        isOngoing: false,
        department: "",
        ward: "",
        locationChanges: [],
        serviceRate: 0,
        activeSheetId: null,
        medications: await readList<Medication>(LEGACY_TREATMENT_KEY),
    };
}
export async function storeSavedDrugs(drugs: SavedDrug[]) {
    await AsyncStorage.setItem(CATALOG_KEY, JSON.stringify(drugs));
}
export async function storeTreatmentDraft(draft: TreatmentDraft) {
    await AsyncStorage.setItem(TREATMENT_DRAFT_KEY, JSON.stringify({ ...draft, medications: withoutImages(draft.medications) }));
}
export async function storeSavedTreatmentSheets(sheets: TreatmentSheet[]) {
    const durableSheets = sheets.map((sheet) => ({ ...sheet, medications: withoutImages(sheet.medications) }));
    await AsyncStorage.setItem(TREATMENT_SHEETS_KEY, JSON.stringify(durableSheets));
}
