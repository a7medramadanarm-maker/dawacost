import { insertAdmissionLocationVersion, insertMedicationVersion, insertServiceRateVersion, previewAdmissionLocationChange, previewMedicationVersionChange, previewServiceRateChange, isISODate, validateAdmission, validateServiceRate, type AdmissionRecord, type AdmissionLocationVersion, type MedicationCourse, type MedicationVersion, type PatientRecord, type ServiceRateVersion, type TreatmentEvent, } from "../../lib/domain-v2";
import { appendTreatmentEvent, createAdmission, createMedicationCourse, createPatient, deleteAdmission, dischargeAdmission, getAdmission, getAdmissionTreatment, getPatient, insertAdmissionLocationRow, insertMedicationVersionRow, insertServiceRateRow, listAdmissions, listAllAdmissions, listPatients, softDeletePatient, restorePatient, updateAdmissionLocationEnd, updateMedicationVersionEnd, updatePatient, updateServiceRateEnd, withTransaction, type LocalDatabase, } from "./db-ops";
import { createMonthlyDepartmentReport, type MonthlyReportStatus } from "../../lib/monthly-report-v2";
export interface BackupApi {
    defaultDirectory: string;
    listBackups(): unknown[];
    listPlans(): unknown[];
    readLog(): unknown[];
    createBackup(opts: {
        directory?: string;
        reason: "manual" | "scheduled" | "pre-restore";
        actor: string;
    }): unknown;
    createPlan(input: any): unknown;
    updatePlan(id: string, input: any): unknown;
    verifyBackup(path: string): unknown;
    restoreBackup(path: string, actor: string): unknown;
}
export type RouteContext = {
    actor: string;
    canWrite: boolean;
};
export type RouteResult = {
    status: number;
    json: any;
};
type Req = {
    params: Record<string, string>;
    query: Record<string, any>;
    body: any;
    actor: string;
};
type Res = {
    status(code: number): Res;
    json(value: any): RouteResult;
};
export const newId = (): string => {
    const c: any = (globalThis as any).crypto;
    if (c && typeof c.randomUUID === "function")
        return c.randomUUID();
    const hex = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join("");
    return `${hex(8)}-${hex(4)}-4${hex(3)}-${(8 + Math.floor(Math.random() * 4)).toString(16)}${hex(3)}-${hex(12)}`;
};
const randomUUID = newId;
function audit(db: LocalDatabase, req: Req, entity: "patient" | "admission", entityId: string, action: string, summary: string, before: unknown, after: unknown) {
    db.prepare("INSERT INTO audit_log (id, entity, entity_id, action, recorded_at, recorded_by, summary, before_json, after_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(newId(), entity, entityId, action, new Date().toISOString(), req.actor || "manager", summary, before == null ? null : JSON.stringify(before), after == null ? null : JSON.stringify(after));
}
const isoNow = () => new Date().toISOString();
const actorOf = (req: Req): string => req.actor || "manager";
const text = (value: unknown, max = 200) => typeof value === "string" ? value.trim().slice(0, max) : "";
const numeric = (value: unknown, fallback = NaN) => {
    if (typeof value === "number")
        return value;
    if (typeof value !== "string" || !value.trim())
        return fallback;
    const normalized = value.trim()
        .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 1632))
        .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 1776))
        .replace(/٬/g, "")
        .replace(/[٫,]/g, ".");
    return /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized) ? Number(normalized) : fallback;
};
function errorResult(error: unknown): RouteResult {
    const message = error instanceof Error ? error.message : "internal_error";
    const conflict = /overlap|UNIQUE constraint|already_configured/.test(message);
    const badRequest = /invalid|weak_password|not_found|not_a_database|missing|mismatch|incompatible|unsupported|failed|unavailable|confirmation|closed|open_or_invalid|required|requires|must_|date/.test(message);
    return { status: conflict ? 409 : badRequest ? 400 : 500, json: { error: message } };
}
const sendError = (res: Res, error: unknown) => { const r = errorResult(error); return res.status(r.status).json(r.json); };
export function createRouter(db: LocalDatabase, backups?: BackupApi) {
    type Handler = (req: Req, res: Res) => RouteResult;
    const table: {
        method: string;
        regex: RegExp;
        keys: string[];
        write: boolean;
        handler: Handler;
    }[] = [];
    const route = (method: string, path: string, write: boolean, handler: Handler) => {
        const keys: string[] = [];
        const pattern = path.replace(/:([A-Za-z]+)/g, (_m, key) => { keys.push(key); return "([^/]+)"; });
        table.push({ method, regex: new RegExp(`^${pattern}$`), keys, write, handler });
    };
    route("GET", "/api/settings", false, (req: Req, res: Res) => {
        const row: any = db.prepare("SELECT value FROM app_meta WHERE key = 'default_service_rate'").get();
        const rate = row ? Number(row.value) : 0;
        return res.json({ defaultServiceRate: validateServiceRate(rate) ? rate : 0 });
    });
    route("PATCH", "/api/settings/default-service-rate", true, (req: Req, res: Res) => {
        try {
            const rate = numeric(req.body?.ratePercent);
            if (!validateServiceRate(rate))
                throw new Error("invalid_service_rate");
            const now = isoNow();
            db.prepare(`INSERT INTO app_meta (key, value, updated_at) VALUES ('default_service_rate', ?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`).run(String(rate), now);
            return res.json({ defaultServiceRate: rate, appliesTo: "new_admissions" });
        }
        catch (error) {
            return sendError(res, error);
        }
    });
    route("GET", "/api/reports/monthly", false, (req: Req, res: Res) => {
        try {
            const monthKey = text(req.query.month, 7);
            if (!/^\d{4}-\d{2}$/.test(monthKey))
                throw new Error("invalid_report_month");
            const [year, month] = monthKey.split("-").map(Number);
            const monthEnd = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
            const today = new Date().toISOString().slice(0, 10);
            const defaultAsOf = today.startsWith(monthKey) ? today : monthEnd;
            const asOfDate = text(req.query.asOfDate, 10) || defaultAsOf;
            const rawStatus = text(req.query.status, 16);
            const status: MonthlyReportStatus = rawStatus === "departed" || rawStatus === "all" ? rawStatus : "current";
            const departmentScope = text(req.query.department, 100) || "all";
            const admissions = listAllAdmissions(db);
            const sources = admissions.map((admission) => ({ admission, ...getAdmissionTreatment(db, admission.id) }));
            const report = createMonthlyDepartmentReport(listPatients(db), sources, { monthKey, asOfDate, status, departmentScope });
            return res.json({ report });
        }
        catch (error) {
            return sendError(res, error);
        }
    });
    route("GET", "/api/patients", false, (req: Req, res: Res) => res.json({ patients: listPatients(db) }));
    route("GET", "/api/patients/:patientId/admissions", false, (req: Req, res: Res) => {
        if (!getPatient(db, req.params.patientId))
            return res.status(404).json({ error: "patient_not_found" });
        return res.json({ admissions: listAdmissions(db, req.params.patientId) });
    });
    route("GET", "/api/admissions/:admissionId", false, (req: Req, res: Res) => {
        const admission = getAdmission(db, req.params.admissionId);
        if (!admission)
            return res.status(404).json({ error: "admission_not_found" });
        return res.json({ admission });
    });
    route("GET", "/api/admissions/:admissionId/treatment", false, (req: Req, res: Res) => {
        if (!getAdmission(db, req.params.admissionId))
            return res.status(404).json({ error: "admission_not_found" });
        return res.json(getAdmissionTreatment(db, req.params.admissionId));
    });
    route("POST", "/api/patients", true, (req: Req, res: Res) => {
        try {
            const now = isoNow();
            const patient: PatientRecord = {
                id: randomUUID(), patientCode: text(req.body?.patientCode, 80), fullName: text(req.body?.fullName, 180),
                createdAt: now, updatedAt: now, deletedAt: null,
            };
            if (!patient.patientCode || !patient.fullName)
                throw new Error("patient_code_and_name_required");
            withTransaction(db, () => { createPatient(db, patient); audit(db, req, "patient", patient.id, "patient_created", `إضافة مريض ${patient.fullName}`, null, patient); });
            return res.status(201).json({ patient });
        }
        catch (error) {
            return sendError(res, error);
        }
    });
    route("PATCH", "/api/patients/:patientId", true, (req: Req, res: Res) => {
        try {
            const fullName = text(req.body?.fullName, 180);
            const patientCode = text(req.body?.patientCode, 80);
            if (!fullName || !patientCode)
                throw new Error("patient_code_and_name_required");
            const before = getPatient(db, req.params.patientId);
            withTransaction(db, () => { updatePatient(db, req.params.patientId, fullName, patientCode, isoNow()); audit(db, req, "patient", req.params.patientId, "patient_updated", "تعديل بيانات مريض", before, { fullName, patientCode }); });
            return res.json({ patient: getPatient(db, req.params.patientId) });
        }
        catch (error) {
            return sendError(res, error);
        }
    });
    route("DELETE", "/api/patients/:patientId", true, (req: Req, res: Res) => {
        try {
            withTransaction(db, () => { softDeletePatient(db, req.params.patientId, isoNow()); audit(db, req, "patient", req.params.patientId, "patient_deleted", "حذف مريض (قابل للاسترجاع)", null, null); });
            return res.json({ deleted: true, reversible: true });
        }
        catch (error) {
            return sendError(res, error);
        }
    });
    route("POST", "/api/patients/:patientId/restore", true, (req: Req, res: Res) => {
        try {
            withTransaction(db, () => { restorePatient(db, req.params.patientId, isoNow()); audit(db, req, "patient", req.params.patientId, "patient_restored", "استرجاع مريض", null, null); });
            return res.json({ restored: true });
        }
        catch (error) {
            return sendError(res, error);
        }
    });
    route("POST", "/api/patients/:patientId/admissions", true, (req: Req, res: Res) => {
        try {
            if (!getPatient(db, req.params.patientId))
                throw new Error("patient_not_found");
            const now = isoNow();
            const admission: AdmissionRecord = {
                id: randomUUID(), patientId: req.params.patientId, admittedOn: text(req.body?.admittedOn, 10),
                dischargedOn: null, status: "open", department: text(req.body?.department, 100), ward: text(req.body?.ward, 100),
                createdAt: now, updatedAt: now,
            };
            const errors = validateAdmission(admission);
            if (errors.length)
                throw new Error(errors.join("؛ "));
            const setting: any = db.prepare("SELECT value FROM app_meta WHERE key = 'default_service_rate'").get();
            const initialRate = setting ? Number(setting.value) : 0;
            const rateRow: ServiceRateVersion = {
                id: randomUUID(), admissionId: admission.id, effectiveFrom: admission.admittedOn, effectiveTo: null,
                ratePercent: validateServiceRate(initialRate) ? initialRate : 0, recordedAt: now, recordedBy: actorOf(req),
            };
            const locationRow: AdmissionLocationVersion = {
                id: randomUUID(), admissionId: admission.id, effectiveFrom: admission.admittedOn, effectiveTo: null,
                department: admission.department, ward: admission.ward, recordedAt: now, recordedBy: actorOf(req),
            };
            withTransaction(db, () => {
                createAdmission(db, admission);
                audit(db, req, "admission", admission.id, "admission_created", `إقامة جديدة بتاريخ ${admission.admittedOn}`, null, admission);
                insertServiceRateRow(db, rateRow);
                insertAdmissionLocationRow(db, locationRow);
            });
            return res.status(201).json({ admission, treatment: { courses: [], versions: [], locations: [locationRow], serviceRates: [rateRow], events: [] } });
        }
        catch (error) {
            return sendError(res, error);
        }
    });
    route("PATCH", "/api/admissions/:admissionId/discharge", true, (req: Req, res: Res) => {
        try {
            const date = text(req.body?.dischargedOn, 10);
            if (!isISODate(date))
                throw new Error("invalid_discharge_date");
            const now = isoNow();
            withTransaction(db, () => { dischargeAdmission(db, req.params.admissionId, date, now); audit(db, req, "admission", req.params.admissionId, "admission_discharged", `خروج المريض بتاريخ ${date}`, null, { dischargedOn: date }); });
            return res.json({ discharged: true, dischargedOn: date });
        }
        catch (error) {
            return sendError(res, error);
        }
    });
    route("DELETE", "/api/admissions/:admissionId", true, (req: Req, res: Res) => {
        try {
            const before = getAdmission(db, req.params.admissionId);
            withTransaction(db, () => {
                deleteAdmission(db, req.params.admissionId);
                audit(db, req, "admission", req.params.admissionId, "admission_discharged", "حذف ورقة الإقامة", before, null);
            });
            return res.json({ deleted: true });
        }
        catch (error) {
            return sendError(res, error);
        }
    });
    route("POST", "/api/admissions/:admissionId/courses", true, (req: Req, res: Res) => {
        try {
            const admission: any = db.prepare("SELECT * FROM admissions WHERE id = ?").get(req.params.admissionId);
            if (!admission || admission.status !== "open")
                throw new Error("admission_not_open_or_not_found");
            const now = isoNow();
            const course: MedicationCourse = {
                id: randomUUID(), admissionId: req.params.admissionId, medicineId: null,
                nameAr: text(req.body?.nameAr, 180), nameEn: text(req.body?.nameEn, 180),
                dosageForm: text(req.body?.dosageForm, 100), createdAt: now, createdBy: actorOf(req),
            };
            if (!course.nameAr && !course.nameEn)
                throw new Error("medicine_name_required");
            createMedicationCourse(db, course);
            return res.status(201).json({ course });
        }
        catch (error) {
            return sendError(res, error);
        }
    });
    route("POST", "/api/courses/:courseId/versions/preview", true, (req: Req, res: Res) => {
        try {
            const course: any = db.prepare("SELECT id FROM medication_courses WHERE id = ?").get(req.params.courseId);
            if (!course)
                throw new Error("course_not_found");
            const existing = db.prepare("SELECT * FROM medication_versions WHERE course_id = ? ORDER BY effective_from").all(req.params.courseId).map((row: any) => ({
                id: String(row.id), courseId: String(row.course_id), effectiveFrom: String(row.effective_from), effectiveTo: row.effective_to == null ? null : String(row.effective_to),
                status: row.status, concentration: String(row.concentration), dosePerAdministration: Number(row.dose_per_administration),
                administrationsPerDay: Number(row.administrations_per_day), costPerUnit: Number(row.cost_per_unit),
                referencePricePerPack: row.reference_price_per_pack == null ? null : Number(row.reference_price_per_pack),
                unitsPerPack: row.units_per_pack == null ? null : Number(row.units_per_pack), dosageUnit: String(row.dosage_unit), note: String(row.note),
                recordedAt: String(row.recorded_at), recordedBy: String(row.recorded_by),
            } as MedicationVersion));
            const incoming = { id: "preview", courseId: req.params.courseId, effectiveFrom: text(req.body?.effectiveFrom, 10) };
            return res.json(previewMedicationVersionChange(existing, incoming));
        }
        catch (error) {
            return sendError(res, error);
        }
    });
    route("POST", "/api/courses/:courseId/versions", true, (req: Req, res: Res) => {
        try {
            const course: any = db.prepare("SELECT c.*, a.status AS admission_status, a.admitted_on, a.discharged_on, a.id AS admission_id FROM medication_courses c JOIN admissions a ON a.id = c.admission_id WHERE c.id = ?").get(req.params.courseId);
            if (!course || course.admission_status !== "open")
                throw new Error("course_or_open_admission_not_found");
            const now = isoNow();
            const version: MedicationVersion = {
                id: randomUUID(), courseId: req.params.courseId, effectiveFrom: text(req.body?.effectiveFrom, 10), effectiveTo: null,
                status: ["active", "paused", "stopped"].includes(req.body?.status) ? req.body.status : "active",
                concentration: text(req.body?.concentration, 100), dosePerAdministration: numeric(req.body?.dosePerAdministration),
                administrationsPerDay: numeric(req.body?.administrationsPerDay), costPerUnit: numeric(req.body?.costPerUnit),
                referencePricePerPack: req.body?.referencePricePerPack == null ? null : numeric(req.body.referencePricePerPack),
                unitsPerPack: req.body?.unitsPerPack == null ? null : numeric(req.body.unitsPerPack),
                dosageUnit: text(req.body?.dosageUnit, 40), note: text(req.body?.note, 500), recordedAt: now, recordedBy: actorOf(req),
            };
            if (!version.effectiveFrom || version.effectiveFrom < String(course.admitted_on) || (course.discharged_on && version.effectiveFrom > String(course.discharged_on)))
                throw new Error("effective_date_outside_admission");
            if (![version.dosePerAdministration, version.administrationsPerDay, version.costPerUnit].every((value) => Number.isFinite(value) && value >= 0))
                throw new Error("invalid_dose_frequency_or_cost");
            if (version.referencePricePerPack !== null && (!Number.isFinite(version.referencePricePerPack) || version.referencePricePerPack < 0))
                throw new Error("invalid_reference_pack_price");
            if (version.unitsPerPack !== null && (!Number.isFinite(version.unitsPerPack) || version.unitsPerPack <= 0))
                throw new Error("invalid_units_per_pack");
            const existing = getAdmissionTreatment(db, String(course.admission_id)).versions.filter((item) => item.courseId === req.params.courseId);
            const preview = previewMedicationVersionChange(existing, version);
            if (!preview.accepted)
                return res.status(409).json({ error: "timeline_conflict", preview });
            const timeline = insertMedicationVersion(existing, version);
            const inserted = timeline.find((item) => item.id === version.id)!;
            const predecessor = timeline.find((item) => item.id === preview.predecessorId);
            const predecessorBefore = existing.find((item) => item.id === preview.predecessorId);
            const requestedEvent = req.body?.eventType;
            const eventType = version.status === "paused" ? "paused"
                : version.status === "stopped" ? "stopped"
                    : requestedEvent === "replaced" ? "replaced"
                        : requestedEvent === "date_corrected" ? "date_corrected"
                            : predecessorBefore?.status === "paused" ? "resumed"
                                : existing.length === 0 ? "added" : "modified";
            const event: TreatmentEvent = {
                id: randomUUID(), admissionId: String(course.admission_id), courseId: req.params.courseId, eventType,
                effectiveDate: version.effectiveFrom, recordedAt: now, recordedBy: actorOf(req),
                summary: `تحديث علاج ${course.name_ar_snapshot || course.name_en_snapshot}`,
                beforeJson: predecessorBefore ? JSON.stringify(predecessorBefore) : null, afterJson: JSON.stringify(inserted),
            };
            withTransaction(db, () => {
                if (predecessor?.effectiveTo)
                    updateMedicationVersionEnd(db, predecessor.id, predecessor.effectiveTo);
                insertMedicationVersionRow(db, inserted);
                appendTreatmentEvent(db, event);
            });
            return res.status(201).json({ version: inserted, preview, event });
        }
        catch (error) {
            return sendError(res, error);
        }
    });
    route("POST", "/api/admissions/:admissionId/locations/preview", true, (req: Req, res: Res) => {
        try {
            const admission = getAdmission(db, req.params.admissionId);
            if (!admission || admission.status !== "open")
                throw new Error("admission_not_open_or_not_found");
            const incoming = { id: "preview", admissionId: req.params.admissionId, effectiveFrom: text(req.body?.effectiveFrom, 10) };
            const existing = getAdmissionTreatment(db, req.params.admissionId).locations;
            return res.json(previewAdmissionLocationChange(existing, incoming));
        }
        catch (error) {
            return sendError(res, error);
        }
    });
    route("POST", "/api/admissions/:admissionId/locations", true, (req: Req, res: Res) => {
        try {
            const admission = getAdmission(db, req.params.admissionId);
            if (!admission || admission.status !== "open")
                throw new Error("admission_not_open_or_not_found");
            const now = isoNow();
            const location: AdmissionLocationVersion = {
                id: randomUUID(), admissionId: req.params.admissionId, effectiveFrom: text(req.body?.effectiveFrom, 10), effectiveTo: null,
                department: text(req.body?.department, 100), ward: text(req.body?.ward, 100), recordedAt: now, recordedBy: actorOf(req),
            };
            if (!isISODate(location.effectiveFrom) || location.effectiveFrom < admission.admittedOn)
                throw new Error("effective_date_outside_admission");
            const existing = getAdmissionTreatment(db, req.params.admissionId).locations;
            const preview = previewAdmissionLocationChange(existing, location);
            if (!preview.accepted)
                return res.status(409).json({ error: "timeline_conflict", preview });
            const timeline = insertAdmissionLocationVersion(existing, location);
            const inserted = timeline.find((item) => item.id === location.id)!;
            const predecessor = existing.find((item) => item.id === preview.predecessorId);
            const predecessorAfter = timeline.find((item) => item.id === preview.predecessorId);
            const event: TreatmentEvent = {
                id: randomUUID(), admissionId: req.params.admissionId, courseId: null, eventType: "location_changed",
                effectiveDate: location.effectiveFrom, recordedAt: now, recordedBy: actorOf(req), summary: "تغيير القسم أو الجناح",
                beforeJson: predecessor ? JSON.stringify(predecessor) : null, afterJson: JSON.stringify(inserted),
            };
            withTransaction(db, () => {
                if (predecessorAfter?.effectiveTo)
                    updateAdmissionLocationEnd(db, predecessorAfter.id, predecessorAfter.effectiveTo);
                insertAdmissionLocationRow(db, inserted);
                appendTreatmentEvent(db, event);
            });
            return res.status(201).json({ location: inserted, preview });
        }
        catch (error) {
            return sendError(res, error);
        }
    });
    route("POST", "/api/admissions/:admissionId/service-rates/preview", true, (req: Req, res: Res) => {
        try {
            if (!getAdmission(db, req.params.admissionId))
                throw new Error("admission_not_found");
            const rate = { id: "preview", admissionId: req.params.admissionId, effectiveFrom: text(req.body?.effectiveFrom, 10) };
            const existing = getAdmissionTreatment(db, req.params.admissionId).serviceRates;
            return res.json(previewServiceRateChange(existing, rate));
        }
        catch (error) {
            return sendError(res, error);
        }
    });
    route("POST", "/api/admissions/:admissionId/service-rates", true, (req: Req, res: Res) => {
        try {
            const admission: any = db.prepare("SELECT * FROM admissions WHERE id = ?").get(req.params.admissionId);
            if (!admission || admission.status !== "open")
                throw new Error("admission_not_open_or_not_found");
            const now = isoNow();
            const rate: ServiceRateVersion = {
                id: randomUUID(), admissionId: req.params.admissionId, effectiveFrom: text(req.body?.effectiveFrom, 10), effectiveTo: null,
                ratePercent: numeric(req.body?.ratePercent), recordedAt: now, recordedBy: actorOf(req),
            };
            if (!validateServiceRate(rate.ratePercent))
                throw new Error("invalid_service_rate");
            if (rate.effectiveFrom < String(admission.admitted_on) || (admission.discharged_on && rate.effectiveFrom > String(admission.discharged_on)))
                throw new Error("effective_date_outside_admission");
            const existing = getAdmissionTreatment(db, req.params.admissionId).serviceRates;
            const preview = previewServiceRateChange(existing, rate);
            if (!preview.accepted)
                return res.status(409).json({ error: "timeline_conflict", preview });
            const timeline = insertServiceRateVersion(existing, rate);
            const inserted = timeline.find((item) => item.id === rate.id)!;
            const predecessorBefore = existing.find((item) => item.id === preview.predecessorId);
            withTransaction(db, () => {
                const predecessor = timeline.find((item) => item.id === preview.predecessorId);
                if (predecessor?.effectiveTo)
                    updateServiceRateEnd(db, predecessor.id, predecessor.effectiveTo);
                insertServiceRateRow(db, inserted);
                appendTreatmentEvent(db, {
                    id: randomUUID(), admissionId: req.params.admissionId, courseId: null, eventType: "service_rate_changed",
                    effectiveDate: rate.effectiveFrom, recordedAt: now, recordedBy: actorOf(req), summary: "تعديل نسبة الخدمة",
                    beforeJson: predecessorBefore ? JSON.stringify(predecessorBefore) : null, afterJson: JSON.stringify(inserted),
                });
            });
            return res.status(201).json({ rate: inserted, preview });
        }
        catch (error) {
            return sendError(res, error);
        }
    });
    route("GET", "/api/audit-log", false, (req: Req, res: Res) => {
        try {
            return res.json({ entries: db.prepare("SELECT * FROM audit_log ORDER BY recorded_at DESC LIMIT 500").all() });
        }
        catch (error) {
            return sendError(res, error);
        }
    });
    route("GET", "/api/backups", true, (_req, res) => {
        try {
            if (!backups)
                throw new Error("backups_unavailable");
            return res.json({ backups: backups.listBackups(), plans: backups.listPlans(), defaultDirectory: backups.defaultDirectory, log: backups.readLog().slice(-50) });
        }
        catch (error) {
            return sendError(res, error);
        }
    });
    route("POST", "/api/backups", true, (req, res) => {
        try {
            if (!backups)
                throw new Error("backups_unavailable");
            const directory = text(req.body?.directory, 500) || undefined;
            return res.status(201).json({ backup: backups.createBackup({ directory, reason: "manual", actor: actorOf(req) }) });
        }
        catch (error) {
            return sendError(res, error);
        }
    });
    route("POST", "/api/backups/plans", true, (req, res) => {
        try {
            if (!backups)
                throw new Error("backups_unavailable");
            return res.status(201).json({ plan: backups.createPlan(req.body ?? {}) });
        }
        catch (error) {
            return sendError(res, error);
        }
    });
    route("PATCH", "/api/backups/plans/:planId", true, (req, res) => {
        try {
            if (!backups)
                throw new Error("backups_unavailable");
            return res.json({ plan: backups.updatePlan(req.params.planId, req.body ?? {}) });
        }
        catch (error) {
            return sendError(res, error);
        }
    });
    route("POST", "/api/backups/verify", true, (req, res) => {
        try {
            if (!backups)
                throw new Error("backups_unavailable");
            return res.json(backups.verifyBackup(text(req.body?.path, 1000)) as any);
        }
        catch (error) {
            return sendError(res, error);
        }
    });
    route("POST", "/api/backups/restore", true, (req, res) => {
        try {
            if (!backups)
                throw new Error("backups_unavailable");
            if (req.body?.confirm !== "RESTORE")
                throw new Error("restore_confirmation_required");
            return res.json(backups.restoreBackup(text(req.body?.path, 1000), actorOf(req)) as any);
        }
        catch (error) {
            return sendError(res, error);
        }
    });
    function handle(method: string, path: string, query: Record<string, any>, body: any, ctx: RouteContext): RouteResult {
        for (const entry of table) {
            if (entry.method !== method)
                continue;
            const match = entry.regex.exec(path);
            if (!match)
                continue;
            if (entry.write && !ctx.canWrite)
                return { status: 401, json: { error: "manager_auth_required" } };
            const params: Record<string, string> = {};
            entry.keys.forEach((key, i) => { params[key] = decodeURIComponent(match[i + 1]); });
            let result: RouteResult | undefined;
            const res: Res = { status(code) { (this as any)._s = code; return this; }, json(value) { result = { status: (this as any)._s ?? 200, json: value }; return result; } };
            try {
                entry.handler({ params, query: query ?? {}, body: body ?? {}, actor: ctx.actor }, res);
            }
            catch (error) {
                return errorResult(error);
            }
            return result ?? { status: 500, json: { error: "no_response" } };
        }
        return { status: 404, json: { error: "not_found" } };
    }
    return { handle };
}
