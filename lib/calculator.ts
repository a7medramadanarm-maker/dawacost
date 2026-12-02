export type PriceMode = "unit" | "pack";
export type Medication = {
    id: string;
    name: string;
    priceMode: PriceMode;
    priceValue: number;
    unitsPerPack: number;
    dose: number;
    timesPerDay: number;
    startDate?: string;
    endDate?: string;
    imageUri?: string;
};
export type SavedDrug = Pick<Medication, "id" | "name" | "priceMode" | "priceValue" | "unitsPerPack">;
function normalizeDrugSearchText(value: string) {
    return value
        .normalize("NFD")
        .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
}
export function suggestSavedDrugs(query: string, savedDrugs: SavedDrug[], limit = 5) {
    const normalizedQuery = normalizeDrugSearchText(query);
    if (!normalizedQuery || !Number.isFinite(limit) || limit <= 0)
        return [];
    return savedDrugs
        .map((drug, index) => ({ drug, index, normalizedName: normalizeDrugSearchText(drug.name) }))
        .filter(({ normalizedName }) => normalizedName.includes(normalizedQuery))
        .sort((left, right) => {
        const rank = (name: string) => name === normalizedQuery ? 0 : name.startsWith(normalizedQuery) ? 1 : 2;
        return rank(left.normalizedName) - rank(right.normalizedName) || left.index - right.index;
    })
        .slice(0, Math.floor(limit))
        .map(({ drug }) => drug);
}
export type TreatmentTotalMode = "day" | "period";
export type LocationChange = {
    id: string;
    effectiveDate: string;
    department: string;
    ward: string;
};
export type TreatmentDetails = {
    patientName: string;
    patientCode: string;
    startDate: string;
    endDate: string;
    totalMode: TreatmentTotalMode;
    calculationEndDate?: string;
    isOngoing?: boolean;
    department?: string;
    ward?: string;
    locationChanges?: LocationChange[];
    serviceRate?: number;
};
export type TreatmentSheet = TreatmentDetails & {
    id: string;
    medications: Medication[];
    updatedAt: number;
};
export type MedicationCalculation = {
    unitPrice: number;
    quantityPerDay: number;
    dailyCost: number;
    totalCost: number;
};
export type MedicationDateWindow = {
    startDate: string;
    endDate: string;
    days: number;
    custom: boolean;
};
const DAY_MS = 86400000;
const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
export function currentDateInput(date = new Date()) {
    const day = String(date.getDate()).padStart(2, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");
    return `${day}/${month}/${date.getFullYear()}`;
}
export function parseNumericInput(value: string) {
    const normalized = value
        .trim()
        .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 1632))
        .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 1776))
        .replace(/[\u066C]/g, "")
        .replace(/[\u066B,]/g, ".");
    if (!normalized)
        return 0;
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized))
        return Number.NaN;
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : Number.NaN;
}
export function isPositiveInteger(value: number) {
    return Number.isInteger(value) && value > 0;
}
export function dateToUtcDay(value: string) {
    const normalized = value
        .trim()
        .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 1632))
        .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 1776));
    const match = normalized.match(/^(\d{1,2})([./-])(\d{1,2})\2(\d{4})$/);
    if (!match)
        return null;
    const day = Number(match[1]);
    const month = Number(match[3]);
    const year = Number(match[4]);
    const timestamp = Date.UTC(year, month - 1, day);
    const date = new Date(timestamp);
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day)
        return null;
    return timestamp;
}
export function inclusiveDaysBetween(startDate: string, endDate: string) {
    if (!startDate.trim() || !endDate.trim())
        return null;
    const start = dateToUtcDay(startDate);
    const end = dateToUtcDay(endDate);
    if (start === null || end === null || end < start)
        return null;
    return Math.floor((end - start) / DAY_MS) + 1;
}
export function calculationEndDate(endDate: string, isOngoing = false, now = new Date()) {
    return endDate.trim() || (isOngoing ? currentDateInput(now) : "");
}
export function locationChangesAreValid(changes: LocationChange[], startDate: string, endDate: string) {
    if (changes.length === 0)
        return true;
    const start = dateToUtcDay(startDate);
    const end = dateToUtcDay(endDate);
    if (start === null || end === null || end < start)
        return false;
    let previous = start - DAY_MS;
    for (const change of changes) {
        const effective = dateToUtcDay(change.effectiveDate);
        if (effective === null || effective <= previous || effective > end)
            return false;
        previous = effective;
    }
    return true;
}
export function hasCustomMedicationDates(medication: Pick<Medication, "startDate" | "endDate">) {
    return Boolean(medication.startDate?.trim() || medication.endDate?.trim());
}
export function medicationDateWindow(medication: Pick<Medication, "startDate" | "endDate">, stayStartDate: string, stayEndDate: string): MedicationDateWindow | null {
    const stayDays = inclusiveDaysBetween(stayStartDate, stayEndDate);
    if (stayDays === null)
        return null;
    const customStart = medication.startDate?.trim() ?? "";
    const customEnd = medication.endDate?.trim() ?? "";
    if (!customStart && customEnd)
        return null;
    if (!customStart && !customEnd) {
        return { startDate: stayStartDate, endDate: stayEndDate, days: stayDays, custom: false };
    }
    const stayStart = dateToUtcDay(stayStartDate);
    const stayEnd = dateToUtcDay(stayEndDate);
    const medicationStart = customStart ? dateToUtcDay(customStart) : stayStart;
    const medicationEnd = customEnd ? dateToUtcDay(customEnd) : stayEnd;
    if (stayStart === null || stayEnd === null || medicationStart === null || medicationEnd === null ||
        medicationStart < stayStart || medicationEnd > stayEnd || medicationEnd < medicationStart) {
        return null;
    }
    return {
        startDate: customStart || stayStartDate,
        endDate: customEnd || stayEndDate,
        days: Math.floor((medicationEnd - medicationStart) / DAY_MS) + 1,
        custom: true,
    };
}
export type TreatmentSheetTotals = {
    effectiveEndDate: string;
    periodDays: number | null;
    dailyTotal: number;
    periodTotal: number;
    valid: boolean;
};
export function calculateTreatmentSheetTotals(sheet: TreatmentSheet, now = new Date()): TreatmentSheetTotals {
    const startDate = sheet.startDate ?? "";
    const endDate = sheet.endDate ?? "";
    const isOngoing = sheet.isOngoing === true;
    const effectiveEndDate = calculationEndDate(endDate, isOngoing, now);
    const periodDays = inclusiveDaysBetween(startDate, effectiveEndDate);
    const medications = Array.isArray(sheet.medications) ? sheet.medications : [];
    const windows = medications.map((medication) => medicationDateWindow(medication, startDate, effectiveEndDate));
    const visitStatusValid = !isOngoing || !endDate.trim();
    const valid = visitStatusValid && periodDays !== null && windows.every((window, index) => window !== null || !hasCustomMedicationDates(medications[index]));
    const periodMedicationTotal = medications.reduce((sum, medication, index) => sum + calculateMedication(medication, windows[index]?.days ?? 0).totalCost, 0);
    const dailyMedicationTotal = medications.reduce((sum, medication) => sum + calculateMedication(medication).dailyCost, 0);
    return {
        effectiveEndDate,
        periodDays,
        dailyTotal: dailyMedicationTotal + calculateServiceFee(dailyMedicationTotal, sheet.serviceRate ?? 0),
        periodTotal: periodMedicationTotal + calculateServiceFee(periodMedicationTotal, sheet.serviceRate ?? 0),
        valid,
    };
}
export function calculateServiceFee(medicationCost: number, ratePercent = 0) {
    const cost = Number.isFinite(medicationCost) && medicationCost > 0 ? medicationCost : 0;
    const rate = Number.isFinite(ratePercent) && ratePercent > 0 ? ratePercent : 0;
    return roundMoney(cost * rate / 100);
}
export function displayedTotalFor(mode: TreatmentTotalMode, dailyTotal: number, periodTotal: number) {
    return mode === "day" ? dailyTotal : periodTotal;
}
export function unitPriceFor(medication: Pick<Medication, "priceMode" | "priceValue" | "unitsPerPack">) {
    const priceValue = Number.isFinite(medication.priceValue) && medication.priceValue > 0 ? medication.priceValue : 0;
    if (medication.priceMode === "pack") {
        const unitsPerPack = medication.unitsPerPack;
        if (!Number.isInteger(unitsPerPack) || unitsPerPack <= 0)
            return 0;
        return priceValue / unitsPerPack;
    }
    return priceValue;
}
export function calculateMedication(medication: Medication, durationDays = 0): MedicationCalculation {
    const unitPrice = unitPriceFor(medication);
    const dose = Number.isFinite(medication.dose) && medication.dose > 0 ? medication.dose : 0;
    const timesPerDay = Number.isInteger(medication.timesPerDay) && medication.timesPerDay > 0 ? medication.timesPerDay : 0;
    const quantityPerDay = dose * timesPerDay;
    const unroundedDailyCost = quantityPerDay * unitPrice;
    const safeDuration = Number.isFinite(durationDays) && durationDays > 0 ? durationDays : 0;
    return {
        unitPrice,
        quantityPerDay,
        dailyCost: roundMoney(unroundedDailyCost),
        totalCost: roundMoney(unroundedDailyCost * safeDuration),
    };
}
export function formatNumber(value: number) {
    const safeValue = Number.isFinite(value) ? value : 0;
    return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(safeValue);
}
export function formatMoney(value: number) {
    const safeValue = Number.isFinite(value) ? value : 0;
    return `${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(safeValue)} ج.م`;
}
function csvCell(value: string | number) {
    const text = String(value);
    const formulaLike = /^[\u0000-\u0020\u00A0\uFEFF]*[=+@-]/.test(text);
    const safeText = formulaLike ? `'${text}` : text;
    return `"${safeText.replace(/"/g, '""')}"`;
}
function locationText(department?: string, ward?: string) {
    const departmentLabel = department?.trim() || "غير محدد";
    const wardLabel = ward?.trim() || "غير محدد";
    return `${departmentLabel} / ${wardLabel}`;
}
function locationChangesText(changes: LocationChange[] = []) {
    return changes.map((change) => `${change.effectiveDate}: ${locationText(change.department, change.ward)}`).join(" | ") || "لا توجد انتقالات";
}
export function createCostCsv(medications: Medication[], details: TreatmentDetails) {
    const modeLabel = details.totalMode === "day" ? "يوم واحد" : "الفترة كاملة";
    const effectiveEndDate = details.calculationEndDate || calculationEndDate(details.endDate, details.isOngoing);
    const reportEndLabel = details.isOngoing ? `مستمرة حتى ${effectiveEndDate}` : details.endDate;
    const header = [
        "اسم المريض", "كود المريض", "القسم", "الجناح", "تغييرات الموقع", "تاريخ الدخول", "تاريخ الخروج", "نطاق الإجمالي",
        "اسم الدواء", "بداية الاستخدام", "نهاية الاستخدام", "أيام الاستخدام", "سعر الحبة/الوحدة",
        "مرات يوميًا", "الجرعة/مرة", "الكمية اليومية", "التكلفة اليومية", "إجمالي الدواء",
    ];
    const windows = medications.map((medication) => medicationDateWindow(medication, details.startDate, effectiveEndDate));
    const rows = medications.map((medication, index) => {
        const window = windows[index];
        const calculation = calculateMedication(medication, window?.days ?? 0);
        return [
            details.patientName, details.patientCode, details.department?.trim() || "غير محدد", details.ward?.trim() || "غير محدد",
            locationChangesText(details.locationChanges), details.startDate, reportEndLabel, modeLabel,
            medication.name, window?.startDate ?? "راجع التواريخ", window?.endDate ?? "راجع التواريخ",
            window?.days ?? "", calculation.unitPrice.toFixed(4), medication.timesPerDay, medication.dose,
            calculation.quantityPerDay, calculation.dailyCost.toFixed(2), calculation.totalCost.toFixed(2),
        ];
    });
    const periodTotal = rows.reduce((sum, _row, index) => sum + calculateMedication(medications[index], windows[index]?.days ?? 0).totalCost, 0);
    const dailyTotal = medications.reduce((sum, medication) => sum + calculateMedication(medication).dailyCost, 0);
    const serviceFee = calculateServiceFee(periodTotal, details.serviceRate);
    const dailyServiceFee = calculateServiceFee(dailyTotal, details.serviceRate);
    const selectedTotal = displayedTotalFor(details.totalMode, dailyTotal + dailyServiceFee, periodTotal + serviceFee);
    const totalRow = (label: string, value: number) => [
        details.patientName, details.patientCode, details.department?.trim() || "غير محدد", details.ward?.trim() || "غير محدد",
        locationChangesText(details.locationChanges), details.startDate, reportEndLabel, modeLabel,
        label, "", "", "", "", "", "", "", "", value.toFixed(2),
    ];
    rows.push(totalRow("التكلفة اليومية للأدوية", dailyTotal));
    rows.push(totalRow(`رسم الخدمة اليومي (${details.serviceRate || 0}%)`, dailyServiceFee));
    rows.push(totalRow("التكلفة اليومية شامل الخدمة", dailyTotal + dailyServiceFee));
    rows.push(totalRow("إجمالي تكلفة الأدوية", periodTotal));
    rows.push(totalRow(`رسم الخدمة (${details.serviceRate || 0}%)`, serviceFee));
    rows.push(totalRow("الإجمالي النهائي شامل الخدمة", periodTotal + serviceFee));
    rows.push(totalRow("الإجمالي المختار شامل الخدمة", selectedTotal));
    return `\uFEFF${[header, ...rows].map((row) => row.map(csvCell).join(";")).join("\n")}`;
}
export function createShareSummary(medications: Medication[], details: TreatmentDetails) {
    const effectiveEndDate = details.calculationEndDate || calculationEndDate(details.endDate, details.isOngoing);
    const lines = medications.map((medication, index) => {
        const window = medicationDateWindow(medication, details.startDate, effectiveEndDate);
        const calculation = calculateMedication(medication, window?.days ?? 0);
        const usagePeriod = window
            ? `${window.startDate} إلى ${window.endDate} (${formatNumber(window.days)} ${window.days === 1 ? "يوم" : "أيام"})`
            : "راجع تاريخي الاستخدام";
        return `${index + 1}. ${medication.name}\n   فترة الاستخدام: ${usagePeriod}\n   سعر الحبة: ${formatMoney(calculation.unitPrice)}\n   الجرعة: ${formatNumber(medication.dose)} × ${formatNumber(medication.timesPerDay)} مرات يوميًا\n   الكمية اليومية: ${formatNumber(calculation.quantityPerDay)} | يوميًا: ${formatMoney(calculation.dailyCost)} | إجمالي الدواء: ${formatMoney(calculation.totalCost)}`;
    });
    const periodTotal = medications.reduce((sum, medication) => {
        const window = medicationDateWindow(medication, details.startDate, effectiveEndDate);
        return sum + calculateMedication(medication, window?.days ?? 0).totalCost;
    }, 0);
    const dailyTotal = medications.reduce((sum, medication) => sum + calculateMedication(medication).dailyCost, 0);
    const serviceFee = calculateServiceFee(periodTotal, details.serviceRate);
    const dailyServiceFee = calculateServiceFee(dailyTotal, details.serviceRate);
    const selectedTotal = displayedTotalFor(details.totalMode, dailyTotal + dailyServiceFee, periodTotal + serviceFee);
    const selectedLabel = details.totalMode === "day" ? "إجمالي يوم واحد" : "مجموع فترات الاستخدام";
    const stayDays = inclusiveDaysBetween(details.startDate, effectiveEndDate) ?? 0;
    const stayLabel = details.isOngoing ? `مستمرة حتى ${effectiveEndDate}` : `من ${details.startDate} إلى ${details.endDate}`;
    return `ملخص تكلفة العلاج\nاسم المريض: ${details.patientName}\nكود المريض: ${details.patientCode}\nالقسم / الجناح: ${locationText(details.department, details.ward)}\nفترة الإقامة: ${stayLabel} (${formatNumber(stayDays)} يوم شاملة البداية والنهاية)\n${details.locationChanges?.length ? `الانتقالات: ${locationChangesText(details.locationChanges)}\n` : ""}\n${lines.join("\n\n")}\n\nالتكلفة اليومية الكلية: ${formatMoney(dailyTotal)}\nرسم الخدمة اليومي (${details.serviceRate || 0}%): ${formatMoney(dailyServiceFee)}\nالتكلفة اليومية شامل الخدمة: ${formatMoney(dailyTotal + dailyServiceFee)}\nإجمالي تكلفة الأدوية للفترة: ${formatMoney(periodTotal)}\nرسم الخدمة للفترة (${details.serviceRate || 0}%): ${formatMoney(serviceFee)}\nالإجمالي النهائي شامل الخدمة: ${formatMoney(periodTotal + serviceFee)}\n${selectedLabel} شامل الخدمة: ${formatMoney(selectedTotal)}\n\nحُسبت التكلفة من البيانات المدخلة فقط. لا يقدم التطبيق توصية طبية.`;
}
