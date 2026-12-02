import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, calculateAdmissionDay, calculateAdmissionRange, findAdmissionOverlap, insertAdmissionLocationVersion, insertMedicationVersion, insertServiceRateVersion, isISODate, previewAdmissionLocationChange, previewMedicationVersionChange, previewServiceRateChange, validateAdmission, validateServiceRate, } from '../lib/domain-v2.ts';
const admission = {
    id: 'adm-1', patientId: 'p-1', admittedOn: '2026-12-01', dischargedOn: null,
    status: 'open', department: 'باطنة', ward: '1', createdAt: '2026-12-01T08:00:00Z', updatedAt: '2026-12-01T08:00:00Z',
};
const version = (id, from, to, extra = {}) => ({
    id, courseId: 'course-1', effectiveFrom: from, effectiveTo: to, status: 'active',
    concentration: '500 mg', dosePerAdministration: 1, administrationsPerDay: 2,
    costPerUnit: 3, referencePricePerPack: 30, unitsPerPack: 10, dosageUnit: 'قرص',
    note: '', recordedAt: `${from}T08:00:00Z`, recordedBy: 'manager', ...extra,
});
test('validates strict ISO calendar dates and day arithmetic', () => {
    assert.equal(isISODate('2026-12-02'), true);
    assert.equal(isISODate('2026-02-30'), false);
    assert.equal(addDays('2026-12-10', -1), '2026-12-09');
});
test('admission dates are consistent and overlapping admissions are blocked', () => {
    assert.deepEqual(validateAdmission(admission), []);
    const next = { ...admission, id: 'adm-2', admittedOn: '2026-12-10' };
    assert.equal(findAdmissionOverlap(next, [admission]).length, 1);
    const nonOverlap = { ...admission, dischargedOn: '2026-12-09', status: 'closed' };
    assert.equal(findAdmissionOverlap(next, [nonOverlap]).length, 0);
});
test('a medication change closes the old version the day before the new version', () => {
    const original = version('v1', '2026-12-01', null);
    const changed = version('v2', '2026-12-10', null, { concentration: '250 mg', dosePerAdministration: 2, costPerUnit: 1.5 });
    const preview = previewMedicationVersionChange([original], changed);
    assert.equal(preview.accepted, true);
    const result = insertMedicationVersion([original], changed);
    assert.equal(result[0].effectiveTo, '2026-12-09');
    assert.equal(result[1].effectiveFrom, '2026-12-10');
});
test('same-day duplicate versions and corrupt overlapping history are rejected', () => {
    const existing = version('v1', '2026-12-01', null);
    const duplicate = version('v2', '2026-12-01', null);
    assert.equal(previewMedicationVersionChange([existing], duplicate).accepted, false);
    const overlap = [version('v1', '2026-12-01', '2026-12-12'), version('v2', '2026-12-10', null)];
    assert.equal(previewMedicationVersionChange(overlap, version('v3', '2026-12-13', null)).accepted, false);
});
test('paused or stopped treatment contributes zero cost; other medication courses remain independent', () => {
    const active = version('v1', '2026-12-01', null);
    const paused = version('v2', '2026-12-01', null, { id: 'v2', courseId: 'course-2', status: 'paused' });
    const rate = [{ id: 'r1', admissionId: 'adm-1', effectiveFrom: '2026-12-01', effectiveTo: null, ratePercent: 10, recordedAt: '2026-12-01T08:00:00Z', recordedBy: 'manager' }];
    const cost = calculateAdmissionDay('2026-12-02', admission, [active, paused], rate);
    assert.equal(cost.medicationSubtotal, 6);
    assert.equal(cost.serviceAmount, 0.6);
    assert.equal(cost.finalTotal, 6.6);
});
test('discharged admission has no cost after discharge and service rate has no artificial upper bound', () => {
    const closed = { ...admission, status: 'closed', dischargedOn: '2026-12-05' };
    const active = version('v1', '2026-12-01', null);
    const rate = [{ id: 'r1', admissionId: 'adm-1', effectiveFrom: '2026-12-01', effectiveTo: null, ratePercent: 150, recordedAt: '2026-12-01T08:00:00Z', recordedBy: 'manager' }];
    assert.equal(calculateAdmissionDay('2026-12-06', closed, [active], rate).finalTotal, 0);
    assert.equal(calculateAdmissionDay('2026-12-05', closed, [active], rate).finalTotal, 15);
    assert.equal(validateServiceRate(150), true);
    assert.equal(validateServiceRate(-1), false);
});
test('range calculation includes admission and discharge dates', () => {
    const closed = { ...admission, status: 'closed', dischargedOn: '2026-12-03' };
    const rows = calculateAdmissionRange('2026-12-01', '2026-12-04', closed, [version('v1', '2026-12-01', null)], []);
    assert.equal(rows.length, 4);
    assert.deepEqual(rows.map((row) => row.medicationSubtotal), [6, 6, 6, 0]);
});
test('service rate changes are versioned per admission and never rewrite prior periods', () => {
    const first = { id: 'r1', admissionId: 'adm-1', effectiveFrom: '2026-12-01', effectiveTo: null, ratePercent: 5, recordedAt: '2026-12-01T08:00:00Z', recordedBy: 'manager' };
    const second = { id: 'r2', admissionId: 'adm-1', effectiveFrom: '2026-12-10', effectiveTo: null, ratePercent: 12.5, recordedAt: '2026-12-10T08:00:00Z', recordedBy: 'manager' };
    assert.equal(previewServiceRateChange([first], second).accepted, true);
    const result = insertServiceRateVersion([first], second);
    assert.equal(result[0].effectiveTo, '2026-12-09');
    assert.equal(result[1].ratePercent, 12.5);
    const duplicate = { ...second, id: 'r3' };
    assert.equal(previewServiceRateChange(result, duplicate).accepted, false);
});
test('service rate snapshots are scoped to the current admission', () => {
    const active = version('v1', '2026-12-01', null);
    const foreignRate = [{ id: 'r-other', admissionId: 'another-admission', effectiveFrom: '2026-12-01', effectiveTo: null, ratePercent: 90, recordedAt: '2026-12-01T08:00:00Z', recordedBy: 'manager' }];
    const cost = calculateAdmissionDay('2026-12-02', admission, [active], foreignRate);
    assert.equal(cost.serviceRatePercent, 0);
    assert.equal(cost.finalTotal, 6);
});
test('a permanently stopped medication course cannot be silently resumed', () => {
    const stopped = version('v-stop', '2026-12-01', null, { status: 'stopped' });
    const resumed = version('v-again', '2026-12-05', null, { status: 'active' });
    const preview = previewMedicationVersionChange([stopped], resumed);
    assert.equal(preview.accepted, false);
    assert.match(preview.conflicts.join(' '), /دورة دواء جديدة/);
});
test('department and ward transfers are independently date-versioned', () => {
    const first = { id: 'l1', admissionId: 'adm-1', effectiveFrom: '2026-12-01', effectiveTo: null, department: 'باطنة', ward: '1', recordedAt: '2026-12-01T08:00:00Z', recordedBy: 'manager' };
    const second = { id: 'l2', admissionId: 'adm-1', effectiveFrom: '2026-12-12', effectiveTo: null, department: 'عناية', ward: '2', recordedAt: '2026-12-12T08:00:00Z', recordedBy: 'manager' };
    assert.equal(previewAdmissionLocationChange([first], second).accepted, true);
    const result = insertAdmissionLocationVersion([first], second);
    assert.equal(result[0].effectiveTo, '2026-12-11');
    assert.equal(result[1].department, 'عناية');
    assert.equal(previewAdmissionLocationChange(result, { ...second, id: 'l3' }).accepted, false);
});
