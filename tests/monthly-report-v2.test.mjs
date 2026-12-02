import test from 'node:test';
import assert from 'node:assert/strict';
import { createMonthlyDepartmentReport } from '../lib/monthly-report-v2.ts';
import { createMonthlyDepartmentReportHtml } from '../lib/monthly-report-v2-pdf.ts';
const patient = { id: 'p1', patientCode: 'P001', fullName: 'مريض تجريبي', createdAt: '2026-12-01T08:00:00Z', updatedAt: '2026-12-01T08:00:00Z', deletedAt: null };
const admission = { id: 'a1', patientId: 'p1', admittedOn: '2026-12-01', dischargedOn: null, status: 'open', department: 'رجالي 2', ward: '2', createdAt: '2026-12-01T08:00:00Z', updatedAt: '2026-12-01T08:00:00Z' };
const version = { id: 'v1', courseId: 'c1', effectiveFrom: '2026-12-01', effectiveTo: null, status: 'active', concentration: '500 mg', dosePerAdministration: 1, administrationsPerDay: 1, costPerUnit: 10, referencePricePerPack: null, unitsPerPack: null, dosageUnit: 'قرص', note: '', recordedAt: '2026-12-01T08:00:00Z', recordedBy: 'manager' };
const locations = [
    { id: 'l1', admissionId: 'a1', effectiveFrom: '2026-12-01', effectiveTo: '2026-12-05', department: 'رجالي 2', ward: '2', recordedAt: '2026-12-01T08:00:00Z', recordedBy: 'manager' },
    { id: 'l2', admissionId: 'a1', effectiveFrom: '2026-12-06', effectiveTo: null, department: 'عناية', ward: '1', recordedAt: '2026-12-06T08:00:00Z', recordedBy: 'manager' },
];
const rates = [
    { id: 'r1', admissionId: 'a1', effectiveFrom: '2026-12-01', effectiveTo: '2026-12-05', ratePercent: 10, recordedAt: '2026-12-01T08:00:00Z', recordedBy: 'manager' },
    { id: 'r2', admissionId: 'a1', effectiveFrom: '2026-12-06', effectiveTo: null, ratePercent: 20, recordedAt: '2026-12-06T08:00:00Z', recordedBy: 'manager' },
];
function source(overrides = {}) {
    return { admission, locations, versions: [version], serviceRates: rates, ...overrides };
}
test('department report attributes stay days and cost to the department occupied on each date', () => {
    const report = createMonthlyDepartmentReport([patient], [source()], { monthKey: '2026-12', asOfDate: '2026-12-10', status: 'current', departmentScope: 'all', referenceDate: '2026-12-10' });
    assert.equal(report.rows.length, 2);
    const male = report.rows.find((row) => row.department === 'رجالي 2');
    const icu = report.rows.find((row) => row.department === 'عناية');
    assert.equal(male.days, 5);
    assert.equal(male.medicationTotal, 50);
    assert.equal(male.serviceAmount, 5);
    assert.equal(icu.days, 5);
    assert.equal(icu.medicationTotal, 50);
    assert.equal(icu.serviceAmount, 10);
    assert.equal(report.patientCount, 1);
    assert.equal(report.totalDays, 10);
    assert.equal(report.medicationTotal, 100);
    assert.equal(report.serviceAmount, 15);
    assert.equal(report.serviceRatePercent, 15);
    assert.equal(report.finalTotal, 115);
});
test('departed category counts through discharge date and never includes days after discharge', () => {
    const closed = { ...admission, status: 'closed', dischargedOn: '2026-12-04' };
    const report = createMonthlyDepartmentReport([patient], [source({ admission: closed, locations: [locations[0]], serviceRates: [rates[0]] })], { monthKey: '2026-12', asOfDate: '2026-12-10', status: 'departed', departmentScope: 'all', referenceDate: '2026-12-10' });
    assert.equal(report.rows.length, 1);
    assert.equal(report.totalDays, 4);
    assert.equal(report.medicationTotal, 40);
});
test('report HTML preserves the seven approved columns and adds service only in totals', () => {
    const report = createMonthlyDepartmentReport([patient], [source()], { monthKey: '2026-12', asOfDate: '2026-12-10', status: 'current', departmentScope: 'رجالي 2', referenceDate: '2026-12-10' });
    const html = createMonthlyDepartmentReportHtml(report);
    const header = html.split('<thead><tr>')[1]?.split('</tr></thead>')[0] ?? '';
    assert.equal((header.match(/<th>/g) ?? []).length, 7);
    assert.match(html, /نسبة الخدمة/);
    assert.match(html, /قيمة رسم الخدمة/);
    assert.match(html, /التكلفة الإجمالية للقسم شامل الخدمة/);
    assert.match(html, /عدد الأيام/);
    assert.match(html, /التكلفة اليومية/);
    assert.match(html, /إجمالي التكلفة/);
});
test('monthly report excludes admission days before the selected month', () => {
    const olderAdmission = { ...admission, admittedOn: '2026-11-25', dischargedOn: '2026-12-05', status: 'closed' };
    const olderSource = source({
        admission: olderAdmission,
        locations: [{ ...locations[0], effectiveFrom: '2026-11-25', effectiveTo: null }],
        versions: [{ ...version, effectiveFrom: '2026-11-25' }],
        serviceRates: [{ ...rates[0], effectiveFrom: '2026-11-25', effectiveTo: null }],
    });
    const report = createMonthlyDepartmentReport([patient], [olderSource], {
        monthKey: '2026-12', asOfDate: '2026-12-31', status: 'departed', departmentScope: 'all', referenceDate: '2026-12-31',
    });
    assert.equal(report.totalDays, 5);
    assert.equal(report.medicationTotal, 50);
    assert.equal(report.serviceAmount, 5);
    assert.equal(report.finalTotal, 55);
});
test('future report dates are rejected instead of silently forecasting treatment costs', () => {
    const future = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const month = future.slice(0, 7);
    assert.throws(() => createMonthlyDepartmentReport([patient], [source()], { monthKey: month, asOfDate: future, status: 'current', departmentScope: 'all' }), /المستقبل/);
});
