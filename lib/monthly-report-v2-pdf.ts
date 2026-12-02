import type { MonthlyDepartmentReport, MonthlyDepartmentSummary } from "./monthly-report-v2.ts";
import type { MonthlyReport } from "./monthly-report.ts";
const escapeHtml = (value: string | number) => String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]!));
const number = (value: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
const money = (value: number) => `${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)} ج.م`;
const percent = (value: number) => `${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)}%`;
const date = (value: string) => {
    const [year, month, day] = value.split("-");
    return `${day}/${month}/${year}`;
};
const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const legacyDateToIso = (value: string) => {
    const [day, month, year] = value.split("/");
    return day && month && year ? `${year}-${month}-${day}` : value;
};
export function legacyMonthlyReportToDepartmentReport(report: MonthlyReport): MonthlyDepartmentReport {
    const departmentScope = report.selectedDepartmentScope?.trim() || "all";
    const status = report.selectedStatus ?? "all";
    const rows = report.patients.flatMap((patient) => patient.visits.flatMap((visit) => {
        const locations = visit.locationBreakdown.length > 0
            ? visit.locationBreakdown
            : [{
                    department: visit.department || "غير محدد",
                    ward: visit.ward || "غير محدد",
                    actualStayDays: visit.stayDaysInMonth,
                    actualCost: visit.monthCost,
                    actualServiceFee: visit.serviceFeeInMonth,
                }];
        return locations.filter((location) => location.actualStayDays > 0).map((location, index) => {
            const medicationTotal = roundMoney(Math.max(0, location.actualCost - location.actualServiceFee));
            const serviceAmount = roundMoney(location.actualServiceFee);
            return {
                key: `${patient.key}::${visit.sheetId}::${location.department}::${index}`,
                patientId: patient.key,
                admissionId: visit.sheetId,
                patientCode: patient.patientCode,
                patientName: patient.patientName,
                department: location.department || "غير محدد",
                ward: location.ward || "غير محدد",
                days: location.actualStayDays,
                dailyCost: roundMoney(location.actualCost / location.actualStayDays),
                medicationTotal,
                serviceRatePercent: medicationTotal > 0 ? roundMoney(serviceAmount / medicationTotal * 100) : 0,
                serviceAmount,
                finalTotal: roundMoney(location.actualCost),
                admissionDate: legacyDateToIso(visit.startDate),
                dischargeDate: visit.isOngoing || !visit.endDate ? null : legacyDateToIso(visit.endDate),
                isCurrent: patient.status === "current",
            };
        });
    }));
    const totalDays = rows.reduce((sum, row) => sum + row.days, 0);
    const totalDailyCost = roundMoney(rows.reduce((sum, row) => sum + row.dailyCost, 0));
    const medicationTotal = roundMoney(rows.reduce((sum, row) => sum + row.medicationTotal, 0));
    const serviceAmount = roundMoney(rows.reduce((sum, row) => sum + row.serviceAmount, 0));
    const departments = [...new Set(rows.map((row) => row.department))].sort((left, right) => left.localeCompare(right, "ar")).map((department) => {
        const subset = rows.filter((row) => row.department === department);
        const departmentMedicationTotal = roundMoney(subset.reduce((sum, row) => sum + row.medicationTotal, 0));
        const departmentServiceAmount = roundMoney(subset.reduce((sum, row) => sum + row.serviceAmount, 0));
        return {
            department,
            patientCount: new Set(subset.map((row) => row.patientId)).size,
            admissionCount: new Set(subset.map((row) => row.admissionId)).size,
            totalDays: subset.reduce((sum, row) => sum + row.days, 0),
            dailyCost: roundMoney(subset.reduce((sum, row) => sum + row.dailyCost, 0)),
            medicationTotal: departmentMedicationTotal,
            serviceRatePercent: departmentMedicationTotal > 0 ? roundMoney(departmentServiceAmount / departmentMedicationTotal * 100) : 0,
            serviceAmount: departmentServiceAmount,
            finalTotal: roundMoney(departmentMedicationTotal + departmentServiceAmount),
        };
    });
    const scopeLabel = departmentScope === "all" ? "المستشفى بالكامل" : `قسم ${departmentScope}`;
    return {
        monthKey: report.monthKey,
        monthLabel: report.monthLabel,
        asOfDate: legacyDateToIso(report.asOfDate),
        status,
        statusLabel: status === "current" ? "المقيمون" : status === "departed" ? "المغادرون" : "كل الإقامات",
        departmentScope,
        reportTitle: `ملخص تكلفة العلاج — ${scopeLabel}`,
        patientCount: new Set(rows.map((row) => row.patientId)).size,
        admissionCount: new Set(rows.map((row) => row.admissionId)).size,
        totalDays,
        totalDailyCost,
        medicationTotal,
        serviceRatePercent: medicationTotal > 0 ? roundMoney(serviceAmount / medicationTotal * 100) : 0,
        serviceAmount,
        finalTotal: roundMoney(medicationTotal + serviceAmount),
        rows,
        departments,
    };
}
function summaryRows(summary: MonthlyDepartmentSummary) {
    return [
        ["إجمالي عدد أيام الإقامة (شاملة البداية والنهاية)", `${number(summary.totalDays)} يوم`],
        ["التكلفة اليومية الكلية للقسم", money(summary.dailyCost)],
        ["التكلفة الإجمالية للقسم قبل الخدمة", money(summary.medicationTotal)],
        ["نسبة الخدمة", percent(summary.serviceRatePercent)],
        ["قيمة رسم الخدمة", money(summary.serviceAmount)],
        ["التكلفة الإجمالية للقسم شامل الخدمة", money(summary.finalTotal)],
    ].map(([label, value], index) => `<tr class="${index === 5 ? "grand-final" : index === 3 || index === 4 ? "service-row" : ""}"><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`).join("");
}
export function createMonthlyDepartmentReportHtml(report: MonthlyDepartmentReport) {
    const departmentLabel = report.departmentScope === "all" ? "المستشفى بالكامل" : report.departmentScope;
    const locationLabel = report.departmentScope === "all"
        ? departmentLabel
        : `${departmentLabel}${report.rows.length === 1 && report.rows[0].ward !== "غير محدد" ? ` / ${report.rows[0].ward}` : ""}`;
    const rows = report.rows.map((row, index) => `<tr>
    <td class="number-cell">${index + 1}</td>
    <td class="patient-code">${escapeHtml(row.patientCode)}</td>
    <td class="patient-name">${escapeHtml(row.patientName)}</td>
    <td>${escapeHtml(row.department)}</td>
    <td class="number-cell">${number(row.days)}</td>
    <td class="money-cell">${money(row.dailyCost)}</td>
    <td class="money-cell total-medicine">${money(row.medicationTotal)}</td>
  </tr>`).join("");
    const totalRow = `<tr class="table-total">
    <td></td><td></td><th colspan="2">الإجمالي الكلي (${number(report.patientCount)} مرضى)</th>
    <td class="number-cell">${number(report.totalDays)}</td>
    <td class="money-cell">${money(report.totalDailyCost)}</td>
    <td class="money-cell">${money(report.medicationTotal)}</td>
  </tr>`;
    const summaries = report.departments.map((summary) => `<section class="department-summary">
    <h2>ملخص إجماليات ${report.departmentScope === "all" ? `قسم ${escapeHtml(summary.department)}` : "القسم"}</h2>
    <table class="summary-table"><tbody>${summaryRows(summary)}</tbody></table>
  </section>`).join("");
    return `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(report.reportTitle)}</title>
<style>
@page { size: A4 portrait; margin: 11mm 13mm 14mm; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; color: #193B4D; background: #fff; direction: rtl; font-family: Tahoma, Arial, sans-serif; }
body { font-size: 10pt; line-height: 1.4; }
.report { width: 100%; max-width: 190mm; margin: 0 auto; }
.topline { display: flex; flex-direction: row-reverse; justify-content: space-between; align-items: end; gap: 10px; color: #216A69; font-size: 9pt; font-weight: 700; padding-bottom: 4px; border-bottom: 2px solid #17445D; }
.date-range { color: #405766; font-weight: 700; text-align: left; white-space: nowrap; }
h1 { margin: 3px 0 0; text-align: center; color: #17445D; font-size: 21pt; font-weight: 900; line-height: 1.15; }
.subtitle { margin: 1px 0 9px; text-align: center; color: #6E7F87; font-size: 8.5pt; }
.section-title { margin: 7px 0 5px; color: #17445D; font-size: 12pt; font-weight: 900; border-right: 3px solid #1B7775; padding-right: 7px; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; }
.main-table { font-size: 8.4pt; }
.main-table th, .main-table td { border: 1px solid #CBD4D8; padding: 5px 3px; text-align: center; vertical-align: middle; overflow-wrap: anywhere; }
.main-table thead th { background: #17445D; color: #fff; font-weight: 900; padding: 7px 3px; }
.main-table th:nth-child(1) { width: 5%; }.main-table th:nth-child(2) { width: 13%; }.main-table th:nth-child(3) { width: 23%; }.main-table th:nth-child(4) { width: 15%; }.main-table th:nth-child(5) { width: 10%; }.main-table th:nth-child(6) { width: 17%; }.main-table th:nth-child(7) { width: 17%; }
.patient-name { font-weight: 800; }.patient-code, .number-cell { font-weight: 800; }
.money-cell { direction: ltr; unicode-bidi: isolate; white-space: nowrap; font-size: 8pt; }
.total-medicine { font-weight: 900; color: #17445D; }
.table-total th, .table-total td { background: #EDF4F7; border-top: 2px solid #17445D; font-weight: 900; color: #17445D; }
.table-total th { text-align: right; }
.department-summary { margin-top: 7px; break-inside: avoid; page-break-inside: avoid; }
.department-summary h2 { color: #17445D; font-size: 12pt; margin: 7px 0 5px; border-right: 3px solid #1B7775; padding-right: 7px; }
.summary-table { font-size: 9pt; }.summary-table th, .summary-table td { border: 1px solid #CFD8DC; padding: 6px 9px; }
.summary-table th { width: 70%; text-align: right; background: #FAFCFD; font-weight: 800; }.summary-table td { width: 30%; text-align: left; direction: ltr; unicode-bidi: isolate; white-space: nowrap; font-weight: 800; }
.summary-table .service-row th, .summary-table .service-row td { background: #F4F8F7; }.summary-table .grand-final th { background: #17445D; color: #fff; }.summary-table .grand-final td { background: #E6F0F3; color: #17445D; border-color: #17445D; font-size: 10pt; }
.empty-row td { padding: 20px; color: #6E7F87; }.footer { margin-top: 8px; padding-top: 5px; border-top: 1px solid #DDE3E6; color: #7B878B; font-size: 7.5pt; text-align: center; }
thead { display: table-header-group; } tr { break-inside: avoid; page-break-inside: avoid; }
@media screen { body { background: #e9eeef; padding: 18px; } .report { background: #fff; padding: 11mm 13mm 14mm; box-shadow: 0 2px 15px #0001; } }
@media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
</style></head><body><main class="report">
  <div class="topline"><span>القسم / الجناح: ${escapeHtml(locationLabel)}</span><span class="date-range">فترة الإقامة حتى: ${escapeHtml(date(report.asOfDate))}</span></div>
  <h1>${escapeHtml(report.reportTitle)}</h1>
  <p class="subtitle">كشف شامل ببيانات المرضى وعدد أيام الإقامة والتكلفة اليومية والإجمالية</p>
  <h2 class="section-title">بيان تكلفة العلاج لمرضى ${escapeHtml(departmentLabel === "المستشفى بالكامل" ? "المستشفى" : "القسم")}</h2>
  <table class="main-table"><thead><tr><th>#</th><th>كود المريض</th><th>اسم المريض</th><th>القسم</th><th>عدد الأيام</th><th>التكلفة اليومية</th><th>إجمالي التكلفة</th></tr></thead>
  <tbody>${rows || `<tr class="empty-row"><td colspan="7">لا توجد بيانات في نطاق التقرير المحدد</td></tr>`}${rows ? totalRow : ""}</tbody></table>
  ${summaries}
  <div class="footer">حُسبت التكلفة من البيانات المدخلة فقط. لا تمثل وصفة أو توصية طبية.<br><strong>Prepared By Eng Ahmad Ramadan</strong></div>
</main></body></html>`;
}
