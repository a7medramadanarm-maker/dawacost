import type { DatabaseSync } from "node:sqlite";
import type { AdmissionRecord, AdmissionLocationVersion, MedicationCourse, MedicationVersion, PatientRecord, ServiceRateVersion, TreatmentEvent, } from "../../lib/domain-v2";
export type LocalDatabase = DatabaseSync;
export function withTransaction<T>(db: LocalDatabase, action: () => T): T {
    db.exec("BEGIN IMMEDIATE");
    try {
        const result = action();
        db.exec("COMMIT");
        return result;
    }
    catch (error) {
        try {
            db.exec("ROLLBACK");
        }
        catch { }
        throw error;
    }
}
export function listPatients(db: LocalDatabase, includeDeleted = false): PatientRecord[] {
    const sql = includeDeleted
        ? "SELECT * FROM patients ORDER BY full_name COLLATE NOCASE"
        : "SELECT * FROM patients WHERE deleted_at IS NULL ORDER BY full_name COLLATE NOCASE";
    return db.prepare(sql).all().map((row: any) => ({
        id: String(row.id), patientCode: String(row.patient_code), fullName: String(row.full_name),
        createdAt: String(row.created_at), updatedAt: String(row.updated_at), deletedAt: row.deleted_at == null ? null : String(row.deleted_at),
    }));
}
export function getPatient(db: LocalDatabase, patientId: string): PatientRecord | null {
    const row: any = db.prepare("SELECT * FROM patients WHERE id = ? AND deleted_at IS NULL").get(patientId);
    return row ? {
        id: String(row.id), patientCode: String(row.patient_code), fullName: String(row.full_name),
        createdAt: String(row.created_at), updatedAt: String(row.updated_at), deletedAt: row.deleted_at == null ? null : String(row.deleted_at),
    } : null;
}
export function createPatient(db: LocalDatabase, patient: PatientRecord): void {
    db.prepare("INSERT INTO patients (id, patient_code, full_name, created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?, NULL)")
        .run(patient.id, patient.patientCode.trim(), patient.fullName.trim(), patient.createdAt, patient.updatedAt);
}
export function updatePatient(db: LocalDatabase, patientId: string, fullName: string, patientCode: string, updatedAt: string): void {
    const result = db.prepare("UPDATE patients SET full_name = ?, patient_code = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL")
        .run(fullName.trim(), patientCode.trim(), updatedAt, patientId);
    if (Number(result.changes) !== 1)
        throw new Error("patient_not_found");
}
export function softDeletePatient(db: LocalDatabase, patientId: string, deletedAt: string): void {
    const result = db.prepare("UPDATE patients SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL")
        .run(deletedAt, deletedAt, patientId);
    if (Number(result.changes) !== 1)
        throw new Error("patient_not_found");
}
export function restorePatient(db: LocalDatabase, patientId: string, updatedAt: string): void {
    const result = db.prepare("UPDATE patients SET deleted_at = NULL, updated_at = ? WHERE id = ? AND deleted_at IS NOT NULL")
        .run(updatedAt, patientId);
    if (Number(result.changes) !== 1)
        throw new Error("deleted_patient_not_found");
}
export function getAdmission(db: LocalDatabase, admissionId: string): AdmissionRecord | null {
    const row: any = db.prepare("SELECT * FROM admissions WHERE id = ?").get(admissionId);
    return row ? {
        id: String(row.id), patientId: String(row.patient_id), admittedOn: String(row.admitted_on),
        dischargedOn: row.discharged_on == null ? null : String(row.discharged_on), status: row.status,
        department: String(row.department), ward: String(row.ward), createdAt: String(row.created_at), updatedAt: String(row.updated_at),
    } : null;
}
export function listAllAdmissions(db: LocalDatabase): AdmissionRecord[] {
    return db.prepare("SELECT * FROM admissions ORDER BY admitted_on DESC").all().map((row: any) => ({
        id: String(row.id), patientId: String(row.patient_id), admittedOn: String(row.admitted_on),
        dischargedOn: row.discharged_on == null ? null : String(row.discharged_on), status: row.status,
        department: String(row.department), ward: String(row.ward), createdAt: String(row.created_at), updatedAt: String(row.updated_at),
    }));
}
export function listAdmissions(db: LocalDatabase, patientId: string): AdmissionRecord[] {
    return db.prepare("SELECT * FROM admissions WHERE patient_id = ? ORDER BY admitted_on DESC").all(patientId).map((row: any) => ({
        id: String(row.id), patientId: String(row.patient_id), admittedOn: String(row.admitted_on),
        dischargedOn: row.discharged_on == null ? null : String(row.discharged_on), status: row.status,
        department: String(row.department), ward: String(row.ward), createdAt: String(row.created_at), updatedAt: String(row.updated_at),
    }));
}
export function createAdmission(db: LocalDatabase, admission: AdmissionRecord): void {
    db.prepare(`INSERT INTO admissions
    (id, patient_id, admitted_on, discharged_on, status, department, ward, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(admission.id, admission.patientId, admission.admittedOn, admission.dischargedOn, admission.status, admission.department, admission.ward, admission.createdAt, admission.updatedAt);
}
export function dischargeAdmission(db: LocalDatabase, admissionId: string, dischargedOn: string, updatedAt: string): void {
    const result = db.prepare(`UPDATE admissions SET discharged_on = ?, status = 'closed', updated_at = ?
    WHERE id = ? AND status = 'open' AND admitted_on <= ?`).run(dischargedOn, updatedAt, admissionId, dischargedOn);
    if (Number(result.changes) !== 1)
        throw new Error("admission_not_open_or_invalid_discharge_date");
}
export function deleteAdmission(db: LocalDatabase, admissionId: string): void {
    if (!getAdmission(db, admissionId))
        throw new Error("admission_not_found");
    const courses = db.prepare("SELECT id FROM medication_courses WHERE admission_id = ?").all(admissionId) as Array<{
        id: string;
    }>;
    for (const course of courses) {
        db.prepare("DELETE FROM medication_versions WHERE course_id = ?").run(course.id);
    }
    db.prepare("DELETE FROM treatment_events WHERE admission_id = ?").run(admissionId);
    db.prepare("DELETE FROM admission_location_versions WHERE admission_id = ?").run(admissionId);
    db.prepare("DELETE FROM service_rate_versions WHERE admission_id = ?").run(admissionId);
    db.prepare("DELETE FROM medication_courses WHERE admission_id = ?").run(admissionId);
    const result = db.prepare("DELETE FROM admissions WHERE id = ?").run(admissionId);
    if (Number(result.changes) !== 1)
        throw new Error("admission_not_found");
}
export function getAdmissionTreatment(db: LocalDatabase, admissionId: string) {
    const courses = db.prepare("SELECT * FROM medication_courses WHERE admission_id = ? ORDER BY created_at").all(admissionId) as any[];
    const courseIds = courses.map((course) => String(course.id));
    const versions: MedicationVersion[] = courseIds.length
        ? db.prepare(`SELECT * FROM medication_versions WHERE course_id IN (${courseIds.map(() => "?").join(",")}) ORDER BY effective_from`).all(...courseIds).map((row: any) => ({
            id: String(row.id), courseId: String(row.course_id), effectiveFrom: String(row.effective_from), effectiveTo: row.effective_to == null ? null : String(row.effective_to),
            status: row.status, concentration: String(row.concentration), dosePerAdministration: Number(row.dose_per_administration),
            administrationsPerDay: Number(row.administrations_per_day), costPerUnit: Number(row.cost_per_unit),
            referencePricePerPack: row.reference_price_per_pack == null ? null : Number(row.reference_price_per_pack),
            unitsPerPack: row.units_per_pack == null ? null : Number(row.units_per_pack), dosageUnit: String(row.dosage_unit), note: String(row.note),
            recordedAt: String(row.recorded_at), recordedBy: String(row.recorded_by),
        })) : [];
    const locations: AdmissionLocationVersion[] = db.prepare("SELECT * FROM admission_location_versions WHERE admission_id = ? ORDER BY effective_from").all(admissionId).map((row: any) => ({
        id: String(row.id), admissionId: String(row.admission_id), effectiveFrom: String(row.effective_from),
        effectiveTo: row.effective_to == null ? null : String(row.effective_to), department: String(row.department), ward: String(row.ward),
        recordedAt: String(row.recorded_at), recordedBy: String(row.recorded_by),
    }));
    const serviceRates: ServiceRateVersion[] = db.prepare("SELECT * FROM service_rate_versions WHERE admission_id = ? ORDER BY effective_from").all(admissionId).map((row: any) => ({
        id: String(row.id), admissionId: String(row.admission_id), effectiveFrom: String(row.effective_from),
        effectiveTo: row.effective_to == null ? null : String(row.effective_to), ratePercent: Number(row.rate_percent),
        recordedAt: String(row.recorded_at), recordedBy: String(row.recorded_by),
    }));
    const events: TreatmentEvent[] = db.prepare("SELECT * FROM treatment_events WHERE admission_id = ? ORDER BY effective_date, recorded_at").all(admissionId).map((row: any) => ({
        id: String(row.id), admissionId: String(row.admission_id), courseId: row.course_id == null ? null : String(row.course_id),
        eventType: row.event_type, effectiveDate: String(row.effective_date), recordedAt: String(row.recorded_at),
        recordedBy: String(row.recorded_by), summary: String(row.summary), beforeJson: row.before_json == null ? null : String(row.before_json),
        afterJson: row.after_json == null ? null : String(row.after_json),
    }));
    const typedCourses: MedicationCourse[] = courses.map((row) => ({
        id: String(row.id), admissionId: String(row.admission_id), medicineId: row.medicine_id == null ? null : String(row.medicine_id),
        nameAr: String(row.name_ar_snapshot), nameEn: String(row.name_en_snapshot), dosageForm: String(row.dosage_form_snapshot),
        createdAt: String(row.created_at), createdBy: String(row.created_by),
    }));
    return { courses: typedCourses, versions, locations, serviceRates, events };
}
export function createMedicationCourse(db: LocalDatabase, course: MedicationCourse): void {
    db.prepare(`INSERT INTO medication_courses
    (id, admission_id, medicine_id, name_ar_snapshot, name_en_snapshot, dosage_form_snapshot, created_at, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(course.id, course.admissionId, course.medicineId, course.nameAr, course.nameEn, course.dosageForm, course.createdAt, course.createdBy);
}
export function insertMedicationVersionRow(db: LocalDatabase, version: MedicationVersion): void {
    db.prepare(`INSERT INTO medication_versions
    (id, course_id, effective_from, effective_to, status, concentration, dose_per_administration,
     administrations_per_day, cost_per_unit, reference_price_per_pack, units_per_pack, dosage_unit,
     note, recorded_at, recorded_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(version.id, version.courseId, version.effectiveFrom, version.effectiveTo, version.status, version.concentration, version.dosePerAdministration, version.administrationsPerDay, version.costPerUnit, version.referencePricePerPack, version.unitsPerPack, version.dosageUnit, version.note, version.recordedAt, version.recordedBy);
}
export function updateMedicationVersionEnd(db: LocalDatabase, versionId: string, effectiveTo: string): void {
    const result = db.prepare("UPDATE medication_versions SET effective_to = ? WHERE id = ?").run(effectiveTo, versionId);
    if (Number(result.changes) !== 1)
        throw new Error("medication_version_not_found");
}
export function insertAdmissionLocationRow(db: LocalDatabase, location: AdmissionLocationVersion): void {
    db.prepare(`INSERT INTO admission_location_versions (id, admission_id, effective_from, effective_to, department, ward, recorded_at, recorded_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(location.id, location.admissionId, location.effectiveFrom, location.effectiveTo, location.department, location.ward, location.recordedAt, location.recordedBy);
}
export function updateAdmissionLocationEnd(db: LocalDatabase, locationId: string, effectiveTo: string): void {
    const result = db.prepare("UPDATE admission_location_versions SET effective_to = ? WHERE id = ?").run(effectiveTo, locationId);
    if (Number(result.changes) !== 1)
        throw new Error("admission_location_not_found");
}
export function insertServiceRateRow(db: LocalDatabase, rate: ServiceRateVersion): void {
    db.prepare(`INSERT INTO service_rate_versions (id, admission_id, effective_from, effective_to, rate_percent, recorded_at, recorded_by)
    VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .run(rate.id, rate.admissionId, rate.effectiveFrom, rate.effectiveTo, rate.ratePercent, rate.recordedAt, rate.recordedBy);
}
export function updateServiceRateEnd(db: LocalDatabase, rateId: string, effectiveTo: string): void {
    const result = db.prepare("UPDATE service_rate_versions SET effective_to = ? WHERE id = ?").run(effectiveTo, rateId);
    if (Number(result.changes) !== 1)
        throw new Error("service_rate_not_found");
}
export function appendTreatmentEvent(db: LocalDatabase, event: TreatmentEvent): void {
    db.prepare(`INSERT INTO treatment_events
    (id, admission_id, course_id, event_type, effective_date, recorded_at, recorded_by, summary, before_json, after_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(event.id, event.admissionId, event.courseId, event.eventType, event.effectiveDate, event.recordedAt, event.recordedBy, event.summary, event.beforeJson, event.afterJson);
}
export function ensureMigrated(db: LocalDatabase, sql: string): void {
    db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL
  )`);
    const migrationVersion = "0001_dawacost_next";
    const applied = db.prepare("SELECT version FROM schema_migrations WHERE version = ?").get(migrationVersion);
    if (applied)
        return;
    db.exec("BEGIN IMMEDIATE");
    try {
        db.exec(sql);
        db.prepare("INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)").run(migrationVersion, new Date().toISOString());
        db.exec("COMMIT");
    }
    catch (error) {
        try {
            db.exec("ROLLBACK");
        }
        catch { }
        throw error;
    }
}
