export type ISODate = string;
export type AdmissionStatus = "open" | "closed";
export type MedicationVersionStatus = "active" | "paused" | "stopped";
export type TreatmentEventType = "added" | "modified" | "paused" | "resumed" | "stopped" | "replaced" | "date_corrected" | "service_rate_changed" | "location_changed";
export interface PatientRecord {
    id: string;
    patientCode: string;
    fullName: string;
    createdAt: string;
    updatedAt: string;
    deletedAt: string | null;
}
export interface AdmissionRecord {
    id: string;
    patientId: string;
    admittedOn: ISODate;
    dischargedOn: ISODate | null;
    status: AdmissionStatus;
    department: string;
    ward: string;
    createdAt: string;
    updatedAt: string;
}
export interface MedicationCourse {
    id: string;
    admissionId: string;
    medicineId: string | null;
    nameAr: string;
    nameEn: string;
    dosageForm: string;
    createdAt: string;
    createdBy: string;
}
export interface MedicationVersion {
    id: string;
    courseId: string;
    effectiveFrom: ISODate;
    effectiveTo: ISODate | null;
    status: MedicationVersionStatus;
    concentration: string;
    dosePerAdministration: number;
    administrationsPerDay: number;
    costPerUnit: number;
    referencePricePerPack: number | null;
    unitsPerPack: number | null;
    dosageUnit: string;
    note: string;
    recordedAt: string;
    recordedBy: string;
}
export interface AdmissionLocationVersion {
    id: string;
    admissionId: string;
    effectiveFrom: ISODate;
    effectiveTo: ISODate | null;
    department: string;
    ward: string;
    recordedAt: string;
    recordedBy: string;
}
export interface ServiceRateVersion {
    id: string;
    admissionId: string;
    effectiveFrom: ISODate;
    effectiveTo: ISODate | null;
    ratePercent: number;
    recordedAt: string;
    recordedBy: string;
}
export interface TreatmentEvent {
    id: string;
    admissionId: string;
    courseId: string | null;
    eventType: TreatmentEventType;
    effectiveDate: ISODate;
    recordedAt: string;
    recordedBy: string;
    summary: string;
    beforeJson: string | null;
    afterJson: string | null;
}
export interface VersionChangePreview {
    accepted: boolean;
    predecessorId: string | null;
    successorId: string | null;
    affectedVersionIds: string[];
    proposedEffectiveTo: ISODate | null;
    conflicts: string[];
}
const DAY_MS = 86400000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export function isISODate(value: string): boolean {
    if (!DATE_RE.test(value))
        return false;
    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
export function addDays(value: ISODate, days: number): ISODate {
    if (!isISODate(value) || !Number.isInteger(days))
        throw new Error("Invalid date or day offset");
    return new Date(Date.parse(`${value}T00:00:00.000Z`) + days * DAY_MS).toISOString().slice(0, 10);
}
export function compareDates(left: ISODate, right: ISODate): number {
    if (!isISODate(left) || !isISODate(right))
        throw new Error("Invalid ISO date");
    return left < right ? -1 : left > right ? 1 : 0;
}
export function validateAdmission(admission: AdmissionRecord): string[] {
    const errors: string[] = [];
    if (!admission.id || !admission.patientId)
        errors.push("Admission and patient identifiers are required");
    if (!isISODate(admission.admittedOn))
        errors.push("Admission date is invalid");
    if (admission.status === "open" && admission.dischargedOn !== null)
        errors.push("An open admission cannot have a discharge date");
    if (admission.status === "closed" && (!admission.dischargedOn || !isISODate(admission.dischargedOn)))
        errors.push("A closed admission requires a valid discharge date");
    if (admission.dischargedOn && isISODate(admission.admittedOn) && compareDates(admission.dischargedOn, admission.admittedOn) < 0)
        errors.push("Discharge cannot precede admission");
    return errors;
}
export function findAdmissionOverlap(candidate: AdmissionRecord, existing: AdmissionRecord[]): AdmissionRecord[] {
    if (!isISODate(candidate.admittedOn))
        return [];
    const candidateEnd = candidate.dischargedOn && isISODate(candidate.dischargedOn) ? candidate.dischargedOn : "9999-12-31";
    return existing.filter((row) => {
        if (row.id === candidate.id || row.patientId !== candidate.patientId || !isISODate(row.admittedOn))
            return false;
        const rowEnd = row.dischargedOn && isISODate(row.dischargedOn) ? row.dischargedOn : "9999-12-31";
        return candidate.admittedOn <= rowEnd && row.admittedOn <= candidateEnd;
    });
}
function intervalEnd(version: MedicationVersion): ISODate {
    return version.effectiveTo ?? "9999-12-31";
}
export function previewMedicationVersionChange(versions: MedicationVersion[], incoming: Pick<MedicationVersion, "id" | "courseId" | "effectiveFrom">): VersionChangePreview {
    const conflicts: string[] = [];
    if (!isISODate(incoming.effectiveFrom))
        conflicts.push("تاريخ سريان التغيير غير صالح");
    const courseVersions = versions.filter((version) => version.courseId === incoming.courseId);
    const duplicate = courseVersions.find((version) => version.effectiveFrom === incoming.effectiveFrom && version.id !== incoming.id);
    if (duplicate)
        conflicts.push("يوجد إصدار علاج مسجل بالفعل بتاريخ السريان نفسه");
    const sorted = [...courseVersions].filter((version) => version.id !== incoming.id).sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
    for (let index = 0; index < sorted.length; index += 1) {
        const current = sorted[index];
        if (!isISODate(current.effectiveFrom) || (current.effectiveTo !== null && !isISODate(current.effectiveTo))) {
            conflicts.push(`الإصدار ${current.id} يحتوي على فترة تاريخية غير صالحة`);
            continue;
        }
        if (current.effectiveTo && current.effectiveTo < current.effectiveFrom)
            conflicts.push(`نهاية الإصدار ${current.id} تسبق بدايته`);
        if (index > 0 && sorted[index - 1].effectiveTo && sorted[index - 1].effectiveTo! >= current.effectiveFrom) {
            conflicts.push(`يوجد تداخل تاريخي بين الإصدارين ${sorted[index - 1].id} و${current.id}`);
        }
    }
    const predecessor = sorted.filter((v) => v.effectiveFrom < incoming.effectiveFrom).at(-1) ?? null;
    const successor = sorted.find((v) => v.effectiveFrom > incoming.effectiveFrom) ?? null;
    if (predecessor?.status === "stopped")
        conflicts.push("تم إيقاف دورة العلاج نهائيًا؛ أضف دورة دواء جديدة بدل استئناف الدورة المتوقفة");
    const containing = sorted.filter((v) => v.effectiveFrom <= incoming.effectiveFrom && intervalEnd(v) >= incoming.effectiveFrom);
    if (containing.length > 1)
        conflicts.push("تاريخ التغيير يقع داخل أكثر من إصدار علاج؛ يجب إصلاح التداخل أولًا");
    const affected = new Set<string>();
    if (predecessor && (!predecessor.effectiveTo || predecessor.effectiveTo >= incoming.effectiveFrom))
        affected.add(predecessor.id);
    if (successor && successor.effectiveFrom <= incoming.effectiveFrom)
        affected.add(successor.id);
    return {
        accepted: conflicts.length === 0,
        predecessorId: predecessor?.id ?? null,
        successorId: successor?.id ?? null,
        affectedVersionIds: [...affected],
        proposedEffectiveTo: successor ? addDays(successor.effectiveFrom, -1) : null,
        conflicts,
    };
}
export function insertMedicationVersion(versions: MedicationVersion[], incoming: MedicationVersion): MedicationVersion[] {
    const preview = previewMedicationVersionChange(versions, incoming);
    if (!preview.accepted)
        throw new Error(preview.conflicts.join("؛ "));
    const next = versions.map((version) => {
        if (version.id === preview.predecessorId) {
            return { ...version, effectiveTo: addDays(incoming.effectiveFrom, -1) };
        }
        return version;
    });
    const inserted: MedicationVersion = {
        ...incoming,
        effectiveTo: preview.proposedEffectiveTo,
    };
    return [...next, inserted].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
}
export function previewAdmissionLocationChange(locations: AdmissionLocationVersion[], incoming: Pick<AdmissionLocationVersion, "id" | "admissionId" | "effectiveFrom">): VersionChangePreview {
    const conflicts: string[] = [];
    if (!isISODate(incoming.effectiveFrom))
        conflicts.push("تاريخ سريان تغيير القسم غير صالح");
    const timeline = locations.filter((location) => location.admissionId === incoming.admissionId && location.id !== incoming.id)
        .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
    if (timeline.some((location) => location.effectiveFrom === incoming.effectiveFrom))
        conflicts.push("يوجد تغيير قسم مسجل بالفعل بتاريخ السريان نفسه");
    for (let index = 0; index < timeline.length; index += 1) {
        const current = timeline[index];
        if (!isISODate(current.effectiveFrom) || (current.effectiveTo !== null && !isISODate(current.effectiveTo))) {
            conflicts.push(`سجل الموقع ${current.id} يحتوي على تاريخ غير صالح`);
            continue;
        }
        if (current.effectiveTo && current.effectiveTo < current.effectiveFrom)
            conflicts.push(`نهاية سجل الموقع ${current.id} تسبق بدايته`);
        if (index > 0 && timeline[index - 1].effectiveTo && timeline[index - 1].effectiveTo! >= current.effectiveFrom) {
            conflicts.push(`يوجد تداخل بين سجلي الموقع ${timeline[index - 1].id} و${current.id}`);
        }
    }
    const predecessor = timeline.filter((location) => location.effectiveFrom < incoming.effectiveFrom).at(-1) ?? null;
    const successor = timeline.find((location) => location.effectiveFrom > incoming.effectiveFrom) ?? null;
    const containing = timeline.filter((location) => location.effectiveFrom <= incoming.effectiveFrom && (location.effectiveTo === null || location.effectiveTo >= incoming.effectiveFrom));
    if (containing.length > 1)
        conflicts.push("تاريخ التغيير يقع داخل أكثر من فترة للموقع");
    return {
        accepted: conflicts.length === 0,
        predecessorId: predecessor?.id ?? null,
        successorId: successor?.id ?? null,
        affectedVersionIds: predecessor && (!predecessor.effectiveTo || predecessor.effectiveTo >= incoming.effectiveFrom) ? [predecessor.id] : [],
        proposedEffectiveTo: successor ? addDays(successor.effectiveFrom, -1) : null,
        conflicts,
    };
}
export function insertAdmissionLocationVersion(locations: AdmissionLocationVersion[], incoming: AdmissionLocationVersion): AdmissionLocationVersion[] {
    const preview = previewAdmissionLocationChange(locations, incoming);
    if (!preview.accepted)
        throw new Error(preview.conflicts.join("؛ "));
    const next = locations.map((location) => location.id === preview.predecessorId
        ? { ...location, effectiveTo: addDays(incoming.effectiveFrom, -1) }
        : location);
    return [...next, { ...incoming, effectiveTo: preview.proposedEffectiveTo }]
        .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
}
export function validateServiceRate(rate: number): boolean {
    return Number.isFinite(rate) && rate >= 0;
}
export function previewServiceRateChange(rates: ServiceRateVersion[], incoming: Pick<ServiceRateVersion, "id" | "admissionId" | "effectiveFrom">): VersionChangePreview {
    const conflicts: string[] = [];
    if (!isISODate(incoming.effectiveFrom))
        conflicts.push("تاريخ سريان نسبة الخدمة غير صالح");
    const timeline = rates.filter((rate) => rate.admissionId === incoming.admissionId && rate.id !== incoming.id)
        .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
    if (timeline.some((rate) => rate.effectiveFrom === incoming.effectiveFrom))
        conflicts.push("توجد نسبة خدمة مسجلة بالفعل بتاريخ السريان نفسه");
    for (let index = 0; index < timeline.length; index += 1) {
        const current = timeline[index];
        if (!isISODate(current.effectiveFrom) || (current.effectiveTo !== null && !isISODate(current.effectiveTo))) {
            conflicts.push(`سجل نسبة الخدمة ${current.id} يحتوي على تاريخ غير صالح`);
            continue;
        }
        if (!validateServiceRate(current.ratePercent))
            conflicts.push(`قيمة نسبة الخدمة في السجل ${current.id} غير صالحة`);
        if (current.effectiveTo && current.effectiveTo < current.effectiveFrom)
            conflicts.push(`نهاية سجل نسبة الخدمة ${current.id} تسبق بدايته`);
        if (index > 0 && timeline[index - 1].effectiveTo && timeline[index - 1].effectiveTo! >= current.effectiveFrom) {
            conflicts.push(`يوجد تداخل بين سجلي نسبة الخدمة ${timeline[index - 1].id} و${current.id}`);
        }
    }
    const predecessor = timeline.filter((rate) => rate.effectiveFrom < incoming.effectiveFrom).at(-1) ?? null;
    const successor = timeline.find((rate) => rate.effectiveFrom > incoming.effectiveFrom) ?? null;
    const containing = timeline.filter((rate) => rate.effectiveFrom <= incoming.effectiveFrom && (rate.effectiveTo === null || rate.effectiveTo >= incoming.effectiveFrom));
    if (containing.length > 1)
        conflicts.push("تاريخ التغيير يقع داخل أكثر من فترة لنسبة الخدمة");
    return {
        accepted: conflicts.length === 0,
        predecessorId: predecessor?.id ?? null,
        successorId: successor?.id ?? null,
        affectedVersionIds: predecessor && (!predecessor.effectiveTo || predecessor.effectiveTo >= incoming.effectiveFrom) ? [predecessor.id] : [],
        proposedEffectiveTo: successor ? addDays(successor.effectiveFrom, -1) : null,
        conflicts,
    };
}
export function insertServiceRateVersion(rates: ServiceRateVersion[], incoming: ServiceRateVersion): ServiceRateVersion[] {
    if (!validateServiceRate(incoming.ratePercent))
        throw new Error("أدخل نسبة خدمة رقمية غير سالبة");
    const preview = previewServiceRateChange(rates, incoming);
    if (!preview.accepted)
        throw new Error(preview.conflicts.join("؛ "));
    const next = rates.map((rate) => rate.id === preview.predecessorId
        ? { ...rate, effectiveTo: addDays(incoming.effectiveFrom, -1) }
        : rate);
    return [...next, { ...incoming, effectiveTo: preview.proposedEffectiveTo }]
        .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
}
export interface DailyCostLine {
    date: ISODate;
    medicationSubtotal: number;
    serviceRatePercent: number;
    serviceAmount: number;
    finalTotal: number;
}
const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
export function calculateAdmissionDay(date: ISODate, admission: AdmissionRecord, versions: MedicationVersion[], serviceRates: ServiceRateVersion[]): DailyCostLine {
    if (!isISODate(date))
        throw new Error("Invalid calculation date");
    const admitted = date >= admission.admittedOn;
    const notDischarged = admission.dischargedOn === null || date <= admission.dischargedOn;
    if (!admitted || !notDischarged)
        return { date, medicationSubtotal: 0, serviceRatePercent: 0, serviceAmount: 0, finalTotal: 0 };
    const activeVersions = versions.filter((version) => version.status === "active" && version.effectiveFrom <= date && (version.effectiveTo === null || version.effectiveTo >= date));
    const medicationSubtotal = money(activeVersions.reduce((sum, version) => {
        const dose = Number.isFinite(version.dosePerAdministration) && version.dosePerAdministration > 0 ? version.dosePerAdministration : 0;
        const times = Number.isFinite(version.administrationsPerDay) && version.administrationsPerDay > 0 ? version.administrationsPerDay : 0;
        const unitCost = Number.isFinite(version.costPerUnit) && version.costPerUnit >= 0 ? version.costPerUnit : 0;
        return sum + dose * times * unitCost;
    }, 0));
    const activeRates = serviceRates
        .filter((rate) => rate.admissionId === admission.id && rate.effectiveFrom <= date && (rate.effectiveTo === null || rate.effectiveTo >= date))
        .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
    const rate = activeRates[0]?.ratePercent ?? 0;
    if (!validateServiceRate(rate))
        throw new Error("Invalid service rate in history");
    const serviceAmount = money(medicationSubtotal * rate / 100);
    return { date, medicationSubtotal, serviceRatePercent: rate, serviceAmount, finalTotal: money(medicationSubtotal + serviceAmount) };
}
export function calculateAdmissionRange(startDate: ISODate, endDate: ISODate, admission: AdmissionRecord, versions: MedicationVersion[], serviceRates: ServiceRateVersion[]): DailyCostLine[] {
    if (!isISODate(startDate) || !isISODate(endDate) || endDate < startDate)
        throw new Error("Invalid calculation range");
    const result: DailyCostLine[] = [];
    for (let date = startDate; date <= endDate; date = addDays(date, 1)) {
        result.push(calculateAdmissionDay(date, admission, versions, serviceRates));
    }
    return result;
}
