import { describe, expect, it } from "vitest";
import { createPatientPdfHtml, patientPdfFileName } from "../lib/pdf-report";
import type { Medication, TreatmentDetails } from "../lib/calculator";
const medication: Medication = {
    id: "med-1",
    name: "دواء تجريبي",
    priceMode: "pack",
    priceValue: 120,
    unitsPerPack: 12,
    dose: 1,
    timesPerDay: 2,
};
const details: TreatmentDetails = {
    patientName: "سلمى حسن",
    patientCode: "P-17",
    startDate: "01/10/2026",
    endDate: "04/10/2026",
    totalMode: "period",
};
describe("تقرير PDF القابل للطباعة", () => {
    it("يعرض بيانات المريض والفترة وكل أرقام التكلفة في ورقة عربية A4 طولية", () => {
        const html = createPatientPdfHtml([medication], details, 4);
        expect(html).toContain('<html lang="ar" dir="rtl">');
        expect(html).toContain("@page { size: A4 portrait;");
        expect(html).toContain("<title>سلمى حسن</title>");
        expect(html).toContain("سلمى حسن");
        expect(html).toContain("P-17");
        expect(html).toContain("تاريخ الدخول");
        expect(html).toContain("تاريخ الخروج");
        expect(html).toContain("مدة الإقامة");
        expect(html).toContain("01/10/2026");
        expect(html).toContain("04/10/2026");
        expect(html).toContain("دواء تجريبي");
        expect(html).toContain("تفاصيل الأدوية والتكلفة");
        expect(html).toContain("فترة الاستخدام");
        expect(html).toContain("01/10/2026 إلى 04/10/2026");
        expect(html).toContain("(4 يوم)");
        expect(html).toContain("10.00 ج.م");
        expect(html).toContain("20.00 ج.م");
        expect(html).toContain("80.00 ج.م");
        expect(html).toContain("إجمالي تكلفة الأدوية للفترة");
        expect(html).toContain("الإجمالي النهائي شامل الخدمة");
        expect(html).toContain("font-size: 22pt");
        expect(html).toContain("font-size: 11pt");
        expect(html).toContain("Prepared By Eng Ahmad Ramadan");
        expect(html).toContain("لا تمثل وصفة أو توصية طبية");
        const patientName = html.indexOf("<th>اسم المريض</th>");
        const patientCode = html.indexOf("<th>كود المريض</th>");
        const admissionDate = html.indexOf("<th>تاريخ الدخول</th>");
        const dischargeDate = html.indexOf("<th>تاريخ الخروج</th>");
        const stayDuration = html.indexOf("<th>مدة الإقامة</th>");
        const dailyCost = html.indexOf('class="info-card daily-total"');
        const treatmentDetails = html.indexOf("تفاصيل الأدوية والتكلفة</h2>");
        const medicationCosts = html.indexOf("ملخص التكلفة</h2>");
        const fullStayCost = html.indexOf("إجمالي تكلفة العلاج بالكامل");
        expect(patientName).toBeLessThan(patientCode);
        expect(patientCode).toBeLessThan(admissionDate);
        expect(admissionDate).toBeLessThan(dischargeDate);
        expect(dischargeDate).toBeLessThan(stayDuration);
        expect(stayDuration).toBeLessThan(dailyCost);
        expect(dailyCost).toBeLessThan(treatmentDetails);
        expect(treatmentDetails).toBeLessThan(medicationCosts);
        expect(medicationCosts).toBeLessThan(fullStayCost);
    });
    it("يعرض التكلفة اليومية والتكلفة الإجمالية للمدة بصرف النظر عن الاختيار", () => {
        const html = createPatientPdfHtml([medication], { ...details, totalMode: "day" }, 4);
        expect(html).toContain('class="info-card daily-total"><strong class="info-value">20.00 ج.م</strong><small>تشمل رسم الخدمة اليومي 0.00 ج.م</small></td>');
        expect(html).toContain("إجمالي يوم واحد");
        expect(html).toContain("إجمالي تكلفة العلاج بالكامل");
        expect(html).not.toContain("الإجمالي المحدد");
    });
    it("يهرب اسم المريض وكود الدواء لمنع إدخال HTML غير موثوق في التقرير", () => {
        const untrustedMedication = { ...medication, name: '<img src=x onerror="alert(1)">' };
        const untrustedDetails = { ...details, patientName: "<script>alert(1)</script>" };
        const html = createPatientPdfHtml([untrustedMedication], untrustedDetails, 4);
        expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
        expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
        expect(html).not.toContain('<script>alert(1)</script>');
        expect(html).not.toContain('<img src=x onerror="alert(1)">');
    });
    it("يعرض مدة الدواء الاستثنائية والإجمالي الكلي وفق تواريخ الاستخدام", () => {
        const custom = { ...medication, startDate: "02/10/2026", endDate: "03/10/2026" };
        const html = createPatientPdfHtml([custom], details, 4);
        expect(html).toContain("02/10/2026 إلى 03/10/2026");
        expect(html).toContain("(2 يوم)");
        expect(html).toContain("40.00 ج.م");
        expect(html).toContain("إجمالي تكلفة الأدوية للفترة");
        expect(html).toContain("الإجمالي النهائي شامل الخدمة");
    });
    it("يعرض نهاية الإقامة المستمرة حتى تاريخ الحساب مع موقع الإقامة", () => {
        const html = createPatientPdfHtml([medication], {
            ...details,
            endDate: "",
            calculationEndDate: "09/10/2026",
            isOngoing: true,
            department: "الباطنة",
            ward: "جناح 3",
        }, 9);
        expect(html).toContain("مستمرة حتى 09/10/2026");
        expect(html).toContain("الباطنة");
        expect(html).toContain("جناح 3");
        expect(html).toContain("180.00 ج.م");
    });
    it("يظهر نسبة رسم الخدمة وقيمته والإجمالي النهائي دون تركيب", () => {
        const html = createPatientPdfHtml([medication], { ...details, serviceRate: 10 }, 4);
        expect(html).toContain("رسم الخدمة اليومي (10%)");
        expect(html).toContain("رسم الخدمة للفترة (10%)");
        expect(html).toContain("2.00 ج.م");
        expect(html).toContain("8.00 ج.م");
        expect(html).toContain("88.00 ج.م");
    });
    it("ينشئ اسم ملف آمنًا من اسم المريض", () => {
        expect(patientPdfFileName(" سلمى حسن ")).toBe("سلمى حسن.pdf");
        expect(patientPdfFileName("علي/محمد: ١")).toBe("علي-محمد- ١.pdf");
        expect(patientPdfFileName("  ")).toBe("تقرير المريض.pdf");
    });
});
