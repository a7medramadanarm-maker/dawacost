import { describe, expect, it } from "vitest";
import type { Medication, TreatmentSheet } from "../lib/calculator";
import { createMonthlyReport, currentMonthKey, scopeMonthlyReport, shiftMonthKey } from "../lib/monthly-report";
import { createMonthlyReportHtml } from "../lib/pdf-report";
import { createMonthlyDepartmentReportHtml, legacyMonthlyReportToDepartmentReport } from "../lib/monthly-report-v2-pdf";
const medicine = (id: string, name: string, price: number, timesPerDay = 1, startDate?: string, endDate?: string): Medication => ({
    id,
    name,
    priceMode: "unit",
    priceValue: price,
    unitsPerPack: 1,
    dose: 1,
    timesPerDay,
    startDate,
    endDate,
});
const visit = (overrides: Partial<TreatmentSheet> & Pick<TreatmentSheet, "id" | "patientName" | "patientCode" | "startDate" | "endDate" | "medications" | "updatedAt">): TreatmentSheet => ({
    id: overrides.id,
    patientName: overrides.patientName,
    patientCode: overrides.patientCode,
    startDate: overrides.startDate,
    endDate: overrides.endDate,
    medications: overrides.medications,
    updatedAt: overrides.updatedAt,
    totalMode: overrides.totalMode ?? "period",
    isOngoing: overrides.isOngoing ?? false,
    department: overrides.department ?? "",
    ward: overrides.ward ?? "",
    serviceRate: overrides.serviceRate ?? 0,
    locationChanges: overrides.locationChanges ?? [],
});
describe("التقرير المالي الشهري", () => {
    it("يحسب تداخل أيام الإقامة ونوافذ الأدوية ويجمع الزيارات تحت المريض", () => {
        const sheets = [
            visit({
                id: "visit-early",
                patientName: "منى علي",
                patientCode: "M-10",
                startDate: "30/12/2025",
                endDate: "02/01/2026",
                medications: [medicine("a", "دواء مستمر", 10, 2), medicine("b", "دواء محدود", 8, 1, "31/12/2025", "01/01/2026")],
                updatedAt: 10,
            }),
            visit({
                id: "visit-late",
                patientName: "منى علي",
                patientCode: "m-10",
                startDate: "20/01/2026",
                endDate: "21/01/2026",
                medications: [medicine("c", "دواء لاحق", 5)],
                updatedAt: 30,
            }),
            visit({
                id: "outside-month",
                patientName: "أحمد سالم",
                patientCode: "A-20",
                startDate: "01/02/2026",
                endDate: "03/02/2026",
                medications: [medicine("d", "دواء فبراير", 3)],
                updatedAt: 20,
            }),
        ];
        const report = createMonthlyReport(sheets, "2026-01");
        const patient = report.patients.find((item) => item.patientCode.toLowerCase() === "m-10");
        const outsidePatient = report.patients.find((item) => item.patientCode === "A-20");
        expect(report.monthLabel).toContain("يناير");
        expect(report.patients).toHaveLength(1);
        expect(report.currentPatients).toHaveLength(0);
        expect(report.departedPatients).toHaveLength(1);
        expect(report.departedPatients[0].status).toBe("departed");
        expect(patient?.visits).toHaveLength(2);
        expect(patient?.visits[0].stayDaysInMonth).toBe(2);
        expect(patient?.visits[0].medications.map((item) => item.daysInMonth)).toEqual([2, 1]);
        expect(patient?.latestDailyCost).toBe(5);
        expect(patient?.monthCost).toBe(58);
        expect(outsidePatient).toBeUndefined();
        expect(report.totalDailyCost).toBe(5);
        expect(report.totalMonthCost).toBe(58);
        expect(report.totalVisitDays).toBe(4);
        expect(report.visitCount).toBe(2);
    });
    it("يفصل الفعلي عن توقع نهاية الشهر للزيارة المفتوحة ويجمعهما حسب القسم والجناح", () => {
        const report = createMonthlyReport([
            visit({
                id: "ongoing-visit",
                patientName: "مريض مستمر",
                patientCode: "O-1",
                startDate: "08/01/2026",
                endDate: "",
                isOngoing: true,
                department: "باطنة",
                ward: "جناح 1",
                locationChanges: [{ id: "move-1", effectiveDate: "09/01/2026", department: "جراحة", ward: "جناح 2" }],
                medications: [medicine("open-med", "دواء مستمر", 10)],
                updatedAt: 5,
            }),
        ], "2026-01", new Date(2026, 0, 10, 12));
        const patient = report.patients.find((item) => item.patientCode === "O-1");
        const movedDepartment = report.departments.find((item) => item.name === "جراحة");
        const movedWard = movedDepartment?.wards.find((item) => item.name === "جناح 2");
        expect(report.isCurrentMonth).toBe(true);
        expect(patient?.monthCost).toBe(30);
        expect(patient?.forecastMonthCost).toBe(240);
        expect(patient?.visits[0].isOngoing).toBe(true);
        expect(patient?.visits[0].locationBreakdown).toEqual([
            { department: "باطنة", ward: "جناح 1", actualStayDays: 1, forecastStayDays: 1, actualCost: 10, forecastCost: 10, actualServiceFee: 0, forecastServiceFee: 0 },
            { department: "جراحة", ward: "جناح 2", actualStayDays: 2, forecastStayDays: 23, actualCost: 20, forecastCost: 230, actualServiceFee: 0, forecastServiceFee: 0 },
        ]);
        expect(report.totalMonthCost).toBe(30);
        expect(report.totalForecastMonthCost).toBe(240);
        expect(movedDepartment?.actualCost).toBe(20);
        expect(movedDepartment?.forecastCost).toBe(230);
        expect(movedWard?.actualStayDays).toBe(2);
        expect(movedWard?.forecastStayDays).toBe(23);
    });
    it("يفصل المقيمين حتى تاريخ اليوم عن من غادروا خلال الشهر الجاري", () => {
        const report = createMonthlyReport([
            visit({ id: "still-here", patientName: "مقيم", patientCode: "R-1", startDate: "01/01/2026", endDate: "", isOngoing: true, medications: [medicine("r", "دواء", 1)], updatedAt: 1 }),
            visit({ id: "left-this-month", patientName: "مغادر", patientCode: "D-1", startDate: "01/01/2026", endDate: "08/01/2026", medications: [medicine("d", "دواء", 1)], updatedAt: 2 }),
            visit({ id: "left-before-month", patientName: "خارج النطاق", patientCode: "X-1", startDate: "01/12/2025", endDate: "31/12/2025", medications: [medicine("x", "دواء", 1)], updatedAt: 3 }),
        ], "2026-01", new Date(2026, 0, 10, 12));
        expect(report.currentPatients.map((patient) => patient.patientCode)).toEqual(["R-1"]);
        expect(report.departedPatients.map((patient) => patient.patientCode)).toEqual(["D-1"]);
        expect(report.patients.map((patient) => patient.patientCode)).toEqual(["R-1", "D-1"]);
    });
    it("يضيف رسوم الخدمة إلى إجمالي الشهر ويوزعها حسب القسم في التقرير وPDF", () => {
        const report = createMonthlyReport([
            visit({
                id: "service-moved",
                patientName: "مريض برسوم خدمة",
                patientCode: "S-1",
                startDate: "08/01/2026",
                endDate: "",
                isOngoing: true,
                department: "باطنة",
                ward: "جناح 1",
                locationChanges: [{ id: "move-service", effectiveDate: "09/01/2026", department: "جراحة", ward: "جناح 2" }],
                serviceRate: 10,
                medications: [medicine("service-med", "دواء", 10)],
                updatedAt: 1,
            }),
        ], "2026-01", new Date(2026, 0, 10, 12));
        const patient = report.currentPatients[0];
        const scoped = scopeMonthlyReport(report, report.currentPatients, "جراحة");
        const visitReport = patient.visits[0];
        const surgery = report.departments.find((department) => department.name === "جراحة");
        expect(patient.monthCost).toBe(33);
        expect(patient.forecastMonthCost).toBe(264);
        expect(visitReport.serviceRatePercent).toBe(10);
        expect(visitReport.serviceFeeInMonth).toBe(3);
        expect(visitReport.forecastServiceFeeInMonth).toBe(24);
        expect(surgery?.dailyCost).toBe(11);
        expect(surgery?.wards[0].dailyCost).toBe(11);
        expect(scoped.totalDailyCost).toBe(11);
        expect(visitReport.locationBreakdown.map((location) => [location.actualCost, location.forecastCost, location.actualServiceFee, location.forecastServiceFee])).toEqual([
            [11, 11, 1, 1],
            [22, 253, 2, 23],
        ]);
        expect(scoped.totalMonthCost).toBe(22);
        expect(scoped.totalForecastMonthCost).toBe(253);
        expect(scoped.patients[0].visits[0].serviceFeeInMonth).toBe(2);
        expect(createMonthlyReportHtml(scoped)).toContain("رسم الخدمة");
        const approvedPdf = createMonthlyDepartmentReportHtml(legacyMonthlyReportToDepartmentReport(scoped));
        expect(approvedPdf).toContain("بيان تكلفة العلاج لمرضى القسم");
        expect(approvedPdf).toContain("A4 portrait");
        expect(approvedPdf).not.toContain("التوقع الإجمالي");
    });
    it("يعيد تجميع كشف المقيمين لتكلفة القسم المختار ويستبعد المغادرين من إجمالياته", () => {
        const report = createMonthlyReport([
            visit({
                id: "current-moved",
                patientName: "مقيم منتقل",
                patientCode: "R-2",
                startDate: "01/01/2026",
                endDate: "",
                isOngoing: true,
                department: "باطنة",
                ward: "جناح أ",
                locationChanges: [{ id: "move", effectiveDate: "04/01/2026", department: "جراحة", ward: "جناح ب" }],
                medications: [medicine("r-med", "دواء", 10)],
                updatedAt: 1,
            }),
            visit({
                id: "departed-same-department",
                patientName: "مغادر",
                patientCode: "D-2",
                startDate: "01/01/2026",
                endDate: "05/01/2026",
                department: "جراحة",
                ward: "جناح ب",
                medications: [medicine("d-med", "دواء", 10)],
                updatedAt: 2,
            }),
        ], "2026-01", new Date(2026, 0, 10, 12));
        const scoped = scopeMonthlyReport(report, report.currentPatients, "جراحة");
        expect(scoped.patients.map((patient) => patient.patientCode)).toEqual(["R-2"]);
        expect(scoped.totalMonthCost).toBe(70);
        expect(scoped.totalForecastMonthCost).toBe(280);
        expect(scoped.totalVisitDays).toBe(7);
        expect(scoped.departments.map((department) => department.name)).toEqual(["جراحة"]);
        expect(scoped.departments[0].actualCost).toBe(70);
        expect(scoped.departments[0].forecastCost).toBe(280);
        expect(scoped.departments[0].monthlyPatientCount).toBe(1);
    });
    it("يقبل دواءً يبدأ دون نهاية وصفّي تركيز بفترتين متتابعتين", () => {
        const report = createMonthlyReport([
            visit({
                id: "concentrations",
                patientName: "مريض مستمر",
                patientCode: "C-1",
                startDate: "01/01/2026",
                endDate: "",
                isOngoing: true,
                medications: [
                    medicine("low", "تركيز منخفض", 2, 1, "01/01/2026", "05/01/2026"),
                    medicine("high", "تركيز مرتفع", 5, 1, "06/01/2026", undefined),
                ],
                updatedAt: 1,
            }),
        ], "2026-01", new Date(2026, 0, 10, 12));
        const patient = report.currentPatients[0];
        expect(patient.visits[0].medications.map((med) => [med.name, med.daysInMonth, med.forecastDaysInMonth])).toEqual([
            ["تركيز منخفض", 5, 5],
            ["تركيز مرتفع", 5, 26],
        ]);
        expect(patient.monthCost).toBe(35);
        expect(patient.forecastMonthCost).toBe(140);
    });
    it("ينبه عن تواريخ الدواء غير المكتملة حتى للزيارات خارج الشهر", () => {
        const report = createMonthlyReport([
            visit({
                id: "invalid-med",
                patientName: "مريض",
                patientCode: "X-1",
                startDate: "01/01/2026",
                endDate: "03/01/2026",
                medications: [medicine("bad", "دواء", 10, 1, undefined, "03/01/2026")],
                updatedAt: 1,
            }),
            visit({
                id: "invalid-med-outside-month",
                patientName: "مريض آخر",
                patientCode: "X-2",
                startDate: "01/02/2026",
                endDate: "03/02/2026",
                medications: [medicine("bad-outside", "دواء", 12, 1, undefined, "03/02/2026")],
                updatedAt: 2,
            }),
        ], "2026-01");
        expect(report.invalidVisitCount).toBe(2);
        expect(report.patients.every((patient) => patient.visits.length === 0)).toBe(true);
        expect(report.totalMonthCost).toBe(0);
    });
    it("يتعامل مع فبراير الكبيس ومع تغيير الشهر", () => {
        const report = createMonthlyReport([
            visit({
                id: "leap",
                patientName: "مريض كبيس",
                patientCode: "L-1",
                startDate: "28/02/2024",
                endDate: "01/03/2024",
                medications: [medicine("leap-med", "دواء", 7)],
                updatedAt: 1,
            }),
        ], "2024-02");
        expect(report.patients[0].monthDays).toBe(2);
        expect(report.totalMonthCost).toBe(14);
        expect(shiftMonthKey("2026-01", -1)).toBe("2025-12");
        expect(shiftMonthKey("2026-12", 1)).toBe("2027-01");
        expect(currentMonthKey(new Date(2026, 0, 15))).toBe("2026-01");
    });
    it("ينشئ نسخة PDF تتضمن الإجماليات الشهرية وتهرّب القيم المدخلة", () => {
        const report = createMonthlyReport([
            visit({
                id: "safe-html",
                patientName: '<script>alert("x")</script>',
                patientCode: "X-2",
                startDate: "01/01/2026",
                endDate: "02/01/2026",
                medications: [medicine("html-med", "<img src=x onerror=alert(1)>", 4)],
                updatedAt: 1,
            }),
        ], "2026-01");
        const html = createMonthlyReportHtml(report);
        expect(html).toContain("كشف التكلفة الشهرية — كشف المغادرين");
        expect(html).toContain("المصروف الفعلي للشهر");
        expect(html).toContain("ملخص التكلفة حسب القسم والجناح");
        expect(html).toContain("الإجمالي النهائي للشهر");
        expect(html).toContain("الإجمالي المحدد — كشف المغادرين");
        expect(html).toContain("كل المستشفى");
        expect(html).toContain("@page { size: A4 landscape;");
        expect(html).toContain("Prepared By Eng Ahmad Ramadan");
        expect(html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
        expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
        expect(html).not.toContain("<script>");
        expect(html).not.toContain("<img src=x");
    });
});
