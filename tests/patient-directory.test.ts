import { describe, expect, it } from "vitest";
import { getPatientDirectory, searchPatientDirectory } from "../lib/patient-directory";
import type { TreatmentSheet } from "../lib/calculator";
const sheet = (id: string, patientName: string, patientCode: string, updatedAt: number): TreatmentSheet => ({
    id,
    patientName,
    patientCode,
    startDate: "01/10/2026",
    endDate: "02/10/2026",
    totalMode: "period",
    medications: [],
    updatedAt,
});
describe("دليل المرضى المحلي", () => {
    const sheets = [
        sheet("old", "سلمى حسن", "P-17", 10),
        sheet("other", "علي حسن", "P-18", 20),
        sheet("new", "سلمى حسن", "p-17", 30),
    ];
    it("يجمع أوراق المريض بحسب كوده ويعرض أحدث ورقة أولًا", () => {
        const patients = getPatientDirectory(sheets);
        expect(patients).toHaveLength(2);
        expect(patients[0]).toMatchObject({ patientName: "سلمى حسن", patientCode: "p-17" });
        expect(patients[0].sheets.map((item) => item.id)).toEqual(["new", "old"]);
        expect(patients[1].patientCode).toBe("P-18");
    });
    it("لا يدمج السجلات القديمة المجهولة التي لا تحتوي اسمًا أو كودًا", () => {
        const anonymous = [
            { ...sheet("anonymous-1", "", "", 1) },
            { ...sheet("anonymous-2", "", "", 2) },
        ];
        const patients = getPatientDirectory(anonymous);
        expect(patients).toHaveLength(2);
        expect(patients.map((patient) => patient.key).sort()).toEqual(["sheet:anonymous-1", "sheet:anonymous-2"]);
    });
    it("يبحث بالاسم أو الكود دون إظهار مرضى آخرين", () => {
        const patients = getPatientDirectory(sheets);
        expect(searchPatientDirectory(patients, "سلمى").map((item) => item.patientCode)).toEqual(["p-17"]);
        expect(searchPatientDirectory(patients, " P-18 ").map((item) => item.patientName)).toEqual(["علي حسن"]);
        expect(searchPatientDirectory(patients, "غير موجود")).toEqual([]);
        expect(searchPatientDirectory(patients, "")).toHaveLength(2);
    });
});
