import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { appendTreatmentEvent, createAdmission, createMedicationCourse, createPatient, insertAdmissionLocationRow, insertMedicationVersionRow, insertServiceRateRow, listAdmissions, listPatients, openLocalDatabase, withTransaction, } from '../server/local/database.ts';
const migration = readFileSync(new URL('../database/migrations/0001_dawacost_next.sql', import.meta.url), 'utf8');
function freshDb() {
    const db = new DatabaseSync(':memory:');
    db.exec(migration);
    return db;
}
const stamp = '2026-12-02T06:00:00.000Z';
test('SQLite schema applies and supports the permanent patient / admission split', () => {
    const db = freshDb();
    createPatient(db, { id: 'p1', patientCode: 'P001', fullName: 'مريض اختبار', createdAt: stamp, updatedAt: stamp, deletedAt: null });
    createAdmission(db, { id: 'a1', patientId: 'p1', admittedOn: '2026-12-01', dischargedOn: null, status: 'open', department: 'باطنة', ward: '1', createdAt: stamp, updatedAt: stamp });
    assert.equal(listPatients(db).length, 1);
    assert.equal(listAdmissions(db, 'p1').length, 1);
    assert.equal(listAdmissions(db, 'p1')[0].status, 'open');
    db.close();
});
test('SQLite trigger blocks overlapping admissions and treatment versions', () => {
    const db = freshDb();
    createPatient(db, { id: 'p1', patientCode: 'P001', fullName: 'مريض اختبار', createdAt: stamp, updatedAt: stamp, deletedAt: null });
    createAdmission(db, { id: 'a1', patientId: 'p1', admittedOn: '2026-12-01', dischargedOn: null, status: 'open', department: '', ward: '', createdAt: stamp, updatedAt: stamp });
    assert.throws(() => createAdmission(db, { id: 'a2', patientId: 'p1', admittedOn: '2026-12-02', dischargedOn: null, status: 'open', department: '', ward: '', createdAt: stamp, updatedAt: stamp }), /admission_overlap/);
    createMedicationCourse(db, { id: 'c1', admissionId: 'a1', medicineId: null, nameAr: 'دواء', nameEn: '', dosageForm: 'أقراص', createdAt: stamp, createdBy: 'manager' });
    const version = { id: 'v1', courseId: 'c1', effectiveFrom: '2026-12-01', effectiveTo: null, status: 'active', concentration: '500mg', dosePerAdministration: 1, administrationsPerDay: 2, costPerUnit: 1.5, referencePricePerPack: null, unitsPerPack: null, dosageUnit: 'قرص', note: '', recordedAt: stamp, recordedBy: 'manager' };
    insertMedicationVersionRow(db, version);
    assert.throws(() => insertMedicationVersionRow(db, { ...version, id: 'v2', effectiveFrom: '2026-12-02' }), /medication_version_overlap/);
    db.close();
});
test('transaction rolls back all writes after an error', () => {
    const db = freshDb();
    assert.throws(() => withTransaction(db, () => {
        db.prepare("INSERT INTO app_meta (key, value, updated_at) VALUES ('a', '1', ?)").run(stamp);
        throw new Error('force rollback');
    }), /force rollback/);
    assert.equal(db.prepare("SELECT count(*) AS n FROM app_meta").get().n, 0);
    db.close();
});
test('service rates allow values above 100 percent and retain decimal precision', () => {
    const db = freshDb();
    createPatient(db, { id: 'p1', patientCode: 'P001', fullName: 'مريض اختبار', createdAt: stamp, updatedAt: stamp, deletedAt: null });
    createAdmission(db, { id: 'a1', patientId: 'p1', admittedOn: '2026-12-01', dischargedOn: null, status: 'open', department: '', ward: '', createdAt: stamp, updatedAt: stamp });
    insertServiceRateRow(db, { id: 'r1', admissionId: 'a1', effectiveFrom: '2026-12-01', effectiveTo: null, ratePercent: 125.75, recordedAt: stamp, recordedBy: 'manager' });
    assert.equal(db.prepare('SELECT rate_percent FROM service_rate_versions WHERE id = ?').get('r1').rate_percent, 125.75);
    db.close();
});
test('SQLite prevents overlapping department/ward location intervals', () => {
    const db = freshDb();
    createPatient(db, { id: 'p1', patientCode: 'P001', fullName: 'مريض اختبار', createdAt: stamp, updatedAt: stamp, deletedAt: null });
    createAdmission(db, { id: 'a1', patientId: 'p1', admittedOn: '2026-12-01', dischargedOn: null, status: 'open', department: 'باطنة', ward: '1', createdAt: stamp, updatedAt: stamp });
    const location = { id: 'l1', admissionId: 'a1', effectiveFrom: '2026-12-01', effectiveTo: null, department: 'باطنة', ward: '1', recordedAt: stamp, recordedBy: 'manager' };
    insertAdmissionLocationRow(db, location);
    assert.throws(() => insertAdmissionLocationRow(db, { ...location, id: 'l2', effectiveFrom: '2026-12-02', department: 'عناية' }), /admission_location_overlap/);
    db.close();
});
test('local database applies its schema migration once and reopens the same data file', () => {
    const directory = mkdtempSync(join(tmpdir(), 'dawacost-db-'));
    const migrationFile = new URL('../database/migrations/0001_dawacost_next.sql', import.meta.url).pathname;
    try {
        const first = openLocalDatabase(directory, migrationFile);
        createPatient(first, { id: 'p1', patientCode: 'P001', fullName: 'مريض دائم', createdAt: stamp, updatedAt: stamp, deletedAt: null });
        first.close();
        const second = openLocalDatabase(directory, migrationFile);
        assert.equal(listPatients(second).length, 1);
        assert.equal(second.prepare('SELECT count(*) AS n FROM schema_migrations').get().n, 1);
        second.close();
    }
    finally {
        rmSync(directory, { recursive: true, force: true });
    }
});
