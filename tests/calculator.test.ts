import { describe, expect, it } from "vitest";
import { calculateMedication, calculateServiceFee, calculateTreatmentSheetTotals, createCostCsv, createShareSummary, displayedTotalFor, hasCustomMedicationDates, inclusiveDaysBetween, isPositiveInteger, locationChangesAreValid, medicationDateWindow, parseNumericInput, suggestSavedDrugs, unitPriceFor, type Medication, type SavedDrug, } from "../lib/calculator";
const fromPack: Medication = {
    id: "a",
    name: "دواء تجريبي",
    priceMode: "pack",
    priceValue: 120,
    unitsPerPack: 12,
    dose: 1,
    timesPerDay: 2,
};
const treatmentDetails = {
    patientName: "سلمى حسن",
    patientCode: "P-17",
    startDate: "01/10/2026",
    endDate: "04/10/2026",
    totalMode: "period" as const,
};
describe("حساب تكلفة العلاج", () => {
    it("يحسب رسم الخدمة من تكلفة الأدوية وحدها ويتعامل مع النسبة غير الصالحة كصفر", () => {
        expect(calculateServiceFee(100, 12.5)).toBe(12.5);
        expect(calculateServiceFee(100, 0)).toBe(0);
        expect(calculateServiceFee(100, -5)).toBe(0);
        expect(calculateServiceFee(100, Number.NaN)).toBe(0);
        expect(calculateServiceFee(Number.NaN, 10)).toBe(0);
        expect(calculateServiceFee(0.01, 10)).toBe(0);
    });
    it("يحوّل سعر الشريط إلى سعر الحبة ويضرب تكلفة اليوم في مدة الإقامة", () => {
        expect(unitPriceFor(fromPack)).toBe(10);
        expect(calculateMedication(fromPack, 4)).toEqual({
            unitPrice: 10,
            quantityPerDay: 2,
            dailyCost: 20,
            totalCost: 80,
        });
        expect(calculateMedication(fromPack).totalCost).toBe(0);
    });
    it("يستخدم سعر الحبة المدخل مباشرة ويدعم جرعة كسرية", () => {
        const directPrice: Medication = {
            ...fromPack,
            priceMode: "unit",
            priceValue: 3.5,
            dose: 0.5,
            timesPerDay: 3,
        };
        expect(calculateMedication(directPrice, 4)).toEqual({
            unitPrice: 3.5,
            quantityPerDay: 1.5,
            dailyCost: 5.25,
            totalCost: 21,
        });
    });
    it("يحسب إجمالي المدة من السعر غير المقرب لتجنب تراكم فرق الكسور", () => {
        const thirds: Medication = {
            ...fromPack,
            priceValue: 1,
            unitsPerPack: 3,
            timesPerDay: 1,
        };
        expect(calculateMedication(thirds, 3).dailyCost).toBe(0.33);
        expect(calculateMedication(thirds, 3).totalCost).toBe(1);
    });
    it("يرفض النص الرقمي المختلط ويقبل الأرقام العربية", () => {
        expect(parseNumericInput("12abc")).toBeNaN();
        expect(parseNumericInput("١٢٫٥")).toBe(12.5);
        expect(parseNumericInput("١٬٢٥٠")).toBe(1250);
    });
    it("يشترط عددًا صحيحًا موجبًا لوحدات الشريط", () => {
        expect(isPositiveInteger(10)).toBe(true);
        expect(isPositiveInteger(10.5)).toBe(false);
        expect(isPositiveInteger(0)).toBe(false);
    });
    it("يقترح الأدوية المحفوظة بحسب تطابق الاسم والبادئة مع تجاهل حالة الأحرف والمسافات", () => {
        const savedDrugs: SavedDrug[] = [
            { id: "partial", name: "علاج للبرد", priceMode: "unit", priceValue: 2, unitsPerPack: 1 },
            { id: "exact", name: "باراسيتامول", priceMode: "unit", priceValue: 3, unitsPerPack: 1 },
            { id: "prefix", name: "باراسيتامول شراب", priceMode: "pack", priceValue: 30, unitsPerPack: 10 },
        ];
        expect(suggestSavedDrugs(" بارا ", savedDrugs).map((drug) => drug.id)).toEqual(["exact", "prefix"]);
        expect(suggestSavedDrugs("", savedDrugs)).toEqual([]);
        expect(suggestSavedDrugs("para", [{ ...savedDrugs[1], name: "Paracetamol" }])).toHaveLength(1);
    });
    it("يحسب ملخص الورقة المحفوظة للمريض المستمر ويضيف رسم الخدمة", () => {
        const sheet = {
            id: "ongoing",
            patientName: "مريض مستمر",
            patientCode: "O-1",
            startDate: "01/10/2026",
            endDate: "",
            isOngoing: true,
            totalMode: "period" as const,
            serviceRate: 10,
            medications: [{ ...fromPack, priceMode: "unit" as const, priceValue: 5, unitsPerPack: 1, timesPerDay: 1 }],
            updatedAt: 1,
        };
        const totals = calculateTreatmentSheetTotals(sheet, new Date(2026, 9, 4, 12));
        expect(totals.effectiveEndDate).toBe("04/10/2026");
        expect(totals.periodDays).toBe(4);
        expect(totals.dailyTotal).toBe(5.5);
        expect(totals.periodTotal).toBe(22);
        expect(totals.valid).toBe(true);
        expect(calculateTreatmentSheetTotals({ ...sheet, endDate: "04/10/2026" }, new Date(2026, 9, 4, 12)).valid).toBe(false);
    });
    it("يحمي الحساب من القيم القديمة أو التالفة غير الرقمية", () => {
        const invalid = { ...fromPack, priceValue: Number.NaN, dose: -1, timesPerDay: 0 };
        expect(calculateMedication(invalid, 10)).toEqual({ unitPrice: 0, quantityPerDay: 0, dailyCost: 0, totalCost: 0 });
        expect(calculateMedication({ ...fromPack, priceValue: -10 }, 5).totalCost).toBe(0);
    });
    it("يسمح بانتقال موقع في يوم الدخول ويرفض التاريخ المكرر أو الخارج عن الإقامة", () => {
        const atAdmission = [{ id: "first", effectiveDate: "01/10/2026", department: "باطنة", ward: "1" }];
        expect(locationChangesAreValid(atAdmission, "01/10/2026", "04/10/2026")).toBe(true);
        expect(locationChangesAreValid([...atAdmission, { ...atAdmission[0], id: "duplicate" }], "01/10/2026", "04/10/2026")).toBe(false);
        expect(locationChangesAreValid([{ ...atAdmission[0], effectiveDate: "30/09/2026" }], "01/10/2026", "04/10/2026")).toBe(false);
    });
    it("يحسب مدة العلاج شاملًا يومي البداية والنهاية ويتحقق من التواريخ", () => {
        expect(inclusiveDaysBetween("01/10/2026", "04/10/2026")).toBe(4);
        expect(inclusiveDaysBetween("١٥/٠٢/٢٠٢٤", "١٥/٠٢/٢٠٢٤")).toBe(1);
        expect(inclusiveDaysBetween("31/02/2026", "01/03/2026")).toBeNull();
        expect(inclusiveDaysBetween("05/10/2026", "04/10/2026")).toBeNull();
        expect(inclusiveDaysBetween("", "04/10/2026")).toBeNull();
    });
    it("يستخدم كامل الإقامة افتراضيًا ويحسب الفترة المخصصة للدواء شاملًا اليومين", () => {
        expect(medicationDateWindow(fromPack, "01/10/2026", "04/10/2026")).toEqual({
            startDate: "01/10/2026",
            endDate: "04/10/2026",
            days: 4,
            custom: false,
        });
        const custom = { ...fromPack, startDate: "02/10/2026", endDate: "03/10/2026" };
        const window = medicationDateWindow(custom, "01/10/2026", "04/10/2026");
        expect(hasCustomMedicationDates(custom)).toBe(true);
        expect(window?.days).toBe(2);
        expect(window?.custom).toBe(true);
        expect(calculateMedication(custom, window?.days ?? 0).totalCost).toBe(40);
    });
    it("يقبل بداية مفتوحة النهاية ويحسبها مستمرة حتى نهاية الإقامة", () => {
        expect(medicationDateWindow({ startDate: "02/10/2026" }, "01/10/2026", "04/10/2026")).toEqual({
            startDate: "02/10/2026",
            endDate: "04/10/2026",
            days: 3,
            custom: true,
        });
        expect(medicationDateWindow({ endDate: "03/10/2026" }, "01/10/2026", "04/10/2026")).toBeNull();
    });
    it("يرفض فترة دواء غير صحيحة أو خارج إقامة المريض", () => {
        expect(medicationDateWindow({ startDate: "30/09/2026", endDate: "02/10/2026" }, "01/10/2026", "04/10/2026")).toBeNull();
        expect(medicationDateWindow({ startDate: "02/10/2026", endDate: "05/10/2026" }, "01/10/2026", "04/10/2026")).toBeNull();
        expect(medicationDateWindow({ startDate: "04/10/2026", endDate: "02/10/2026" }, "01/10/2026", "04/10/2026")).toBeNull();
        expect(medicationDateWindow({ startDate: "31/02/2026", endDate: "01/03/2026" }, "01/10/2026", "04/10/2026")).toBeNull();
    });
    it("يختار تكلفة يوم واحد أو المدة حسب الاختيار", () => {
        expect(displayedTotalFor("day", 20, 160)).toBe(20);
        expect(displayedTotalFor("period", 20, 160)).toBe(160);
    });
    it("يصدر ورقة CSV عربية تتضمن صف المجموع الكلي", () => {
        const csv = createCostCsv([fromPack], treatmentDetails);
        expect(csv.charCodeAt(0)).toBe(0xfeff);
        expect(csv).toContain("اسم المريض");
        expect(csv).toContain("سلمى حسن");
        expect(csv).toContain("P-17");
        expect(csv).toContain("01/10/2026");
        expect(csv).toContain("نطاق الإجمالي");
        expect(csv).toContain("الفترة كاملة");
        expect(csv).toContain("اسم الدواء");
        expect(csv).toContain("دواء تجريبي");
        expect(csv).toContain("بداية الاستخدام");
        expect(csv).toContain("أيام الاستخدام");
        expect(csv).toContain("01/10/2026");
        expect(csv).toContain("الإجمالي المختار");
        expect(csv).toContain("إجمالي تكلفة الأدوية");
        expect(csv).toContain("الإجمالي النهائي شامل الخدمة");
        expect(csv).toContain("التكلفة اليومية شامل الخدمة");
        expect(csv).toContain('"80.00"');
        const oneDayCsv = createCostCsv([fromPack], { ...treatmentDetails, totalMode: "day" });
        expect(oneDayCsv).toContain("الإجمالي المختار");
        expect(oneDayCsv).toContain('"يوم واحد"');
        expect(oneDayCsv).toContain('"20.00"');
    });
    it("يحمي خلايا CSV من حقن الصيغ حتى مع المسافات أو محارف التحكم السابقة", () => {
        const unsafe = { ...fromPack, name: " \t=HYPERLINK(\"https://example.test\")" };
        const csv = createCostCsv([unsafe], treatmentDetails);
        expect(csv).toContain("' \t=HYPERLINK");
    });
    it("يشارك كل قيم التكلفة بما فيها سعر الحبة", () => {
        const summary = createShareSummary([fromPack], treatmentDetails);
        expect(summary).toContain("اسم المريض: سلمى حسن");
        expect(summary).toContain("كود المريض: P-17");
        expect(summary).toContain("من 01/10/2026 إلى 04/10/2026");
        expect(summary).toContain("سعر الحبة: 10.00 ج.م");
        expect(summary).toContain("2 مرات يوميًا");
        expect(summary).toContain("فترة الاستخدام: 01/10/2026 إلى 04/10/2026 (4 أيام)");
        expect(summary).toContain("التكلفة اليومية الكلية: 20.00 ج.م");
        expect(summary).toContain("إجمالي تكلفة الأدوية للفترة: 80.00 ج.م");
        expect(summary).toContain("الإجمالي النهائي شامل الخدمة: 80.00 ج.م");
    });
    it("يعرض تكلفة الخدمة اليومية والفترية غير المركبة على خدمة سابقة", () => {
        const summary = createShareSummary([fromPack], { ...treatmentDetails, serviceRate: 10 });
        expect(summary).toContain("رسم الخدمة اليومي (10%): 2.00 ج.م");
        expect(summary).toContain("رسم الخدمة للفترة (10%): 8.00 ج.م");
        expect(summary).toContain("الإجمالي النهائي شامل الخدمة: 88.00 ج.م");
    });
    it("يجمع إجمالي العلاج من فترات استخدام الأدوية المختلفة", () => {
        const custom = { ...fromPack, startDate: "02/10/2026", endDate: "03/10/2026" };
        const second: Medication = { ...fromPack, id: "b", priceMode: "unit", priceValue: 5, unitsPerPack: 1, dose: 1, timesPerDay: 1 };
        const summary = createShareSummary([custom, second], treatmentDetails);
        expect(summary).toContain("إجمالي الدواء: 40.00 ج.م");
        expect(summary).toContain("إجمالي تكلفة الأدوية للفترة: 60.00 ج.م");
    });
});
