import { addDays, calculateAdmissionDay, isISODate, type AdmissionLocationVersion, type AdmissionRecord, type MedicationVersion, type PatientRecord, type ServiceRateVersion, } from "./domain-v2.ts";
export type MonthlyReportStatus = "current" | "departed" | "all";
export type AdmissionReportSource = {
    admission: AdmissionRecord;
    locations: AdmissionLocationVersion[];
    versions: MedicationVersion[];
    serviceRates: ServiceRateVersion[];
};
export type MonthlyDepartmentPatientRow = {
    key: string;
    patientId: string;
    admissionId: string;
    patientCode: string;
    patientName: string;
    department: string;
    ward: string;
    days: number;
    dailyCost: number;
    medicationTotal: number;
    serviceRatePercent: number;
    serviceAmount: number;
    finalTotal: number;
    admissionDate: string;
    dischargeDate: string | null;
    isCurrent: boolean;
};
export type MonthlyDepartmentSummary = {
    department: string;
    patientCount: number;
    admissionCount: number;
    totalDays: number;
    dailyCost: number;
    medicationTotal: number;
    serviceRatePercent: number;
    serviceAmount: number;
    finalTotal: number;
};
export type MonthlyDepartmentReport = {
    monthKey: string;
    monthLabel: string;
    asOfDate: string;
    status: MonthlyReportStatus;
    statusLabel: string;
    departmentScope: string;
    reportTitle: string;
    patientCount: number;
    admissionCount: number;
    totalDays: number;
    totalDailyCost: number;
    medicationTotal: number;
    serviceRatePercent: number;
    serviceAmount: number;
    finalTotal: number;
    rows: MonthlyDepartmentPatientRow[];
    departments: MonthlyDepartmentSummary[];
};
const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
function parseMonth(monthKey: string) {
    const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
    if (!match)
        throw new Error("اختر شهرًا صحيحًا للتقرير");
    const year = Number(match[1]);
    const month = Number(match[2]);
    if (year < 1900 || year > 9999 || month < 1 || month > 12)
        throw new Error("الشهر المحدد غير صالح");
    const start = `${year}-${String(month).padStart(2, "0")}-01`;
    const end = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
    return {
        start,
        end,
        label: new Intl.DateTimeFormat("ar-EG", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${start}T00:00:00.000Z`)),
    };
}
function locationAtDay(admission: AdmissionRecord, locations: AdmissionLocationVersion[], date: string) {
    const active = locations
        .filter((location) => location.admissionId === admission.id && location.effectiveFrom <= date && (!location.effectiveTo || location.effectiveTo >= date))
        .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0];
    return {
        department: active?.department.trim() || admission.department.trim() || "غير محدد",
        ward: active?.ward.trim() || admission.ward.trim() || "غير محدد",
    };
}
function admissionStatusAt(admission: AdmissionRecord, asOfDate: string, monthStart: string) {
    const current = admission.admittedOn <= asOfDate && (admission.dischargedOn === null || admission.dischargedOn > asOfDate);
    const departed = Boolean(admission.dischargedOn && admission.dischargedOn >= monthStart && admission.dischargedOn <= asOfDate);
    return { current, departed };
}
export function createMonthlyDepartmentReport(patients: PatientRecord[], sources: AdmissionReportSource[], options: {
    monthKey: string;
    asOfDate: string;
    status?: MonthlyReportStatus;
    departmentScope?: string;
    referenceDate?: string;
}): MonthlyDepartmentReport {
    const month = parseMonth(options.monthKey);
    if (!isISODate(options.asOfDate) || options.asOfDate < month.start)
        throw new Error("تاريخ التقرير يجب أن يكون داخل الشهر المحدد أو بعد بدايته");
    const today = options.referenceDate ?? new Date().toISOString().slice(0, 10);
    if (!isISODate(today))
        throw new Error("تاريخ مرجعي غير صالح");
    if (options.asOfDate > today)
        throw new Error("تاريخ التقرير لا يمكن أن يكون في المستقبل");
    const requestedAsOfDate = options.asOfDate > month.end ? month.end : options.asOfDate;
    const asOfDate = options.monthKey === today.slice(0, 7) ? requestedAsOfDate : month.end;
    const status = options.status ?? "current";
    const departmentScope = options.departmentScope?.trim() || "all";
    const patientMap = new Map(patients.filter((patient) => !patient.deletedAt).map((patient) => [patient.id, patient]));
    const rows: MonthlyDepartmentPatientRow[] = [];
    for (const source of sources) {
        const admission = source.admission;
        const patient = patientMap.get(admission.patientId);
        if (!patient || admission.admittedOn > asOfDate)
            continue;
        const state = admissionStatusAt(admission, asOfDate, month.start);
        if (status === "current" && !state.current)
            continue;
        if (status === "departed" && !state.departed)
            continue;
        if (status === "all" && !state.current && !state.departed)
            continue;
        const targetEnd = state.current ? asOfDate : admission.dischargedOn && admission.dischargedOn <= asOfDate ? admission.dischargedOn : asOfDate;
        const targetStart = admission.admittedOn > month.start ? admission.admittedOn : month.start;
        if (!targetEnd || targetEnd < targetStart)
            continue;
        const byLocation = new Map<string, {
            department: string;
            ward: string;
            days: number;
            dailyCost: number;
            medicationTotal: number;
            serviceAmount: number;
        }>();
        for (let day = targetStart; day <= targetEnd; day = addDays(day, 1)) {
            const location = locationAtDay(admission, source.locations, day);
            if (departmentScope !== "all" && location.department !== departmentScope)
                continue;
            const key = `${location.department}\u0000${location.ward}`;
            let bucket = byLocation.get(key);
            if (!bucket) {
                bucket = { department: location.department, ward: location.ward, days: 0, dailyCost: 0, medicationTotal: 0, serviceAmount: 0 };
                byLocation.set(key, bucket);
            }
            const cost = calculateAdmissionDay(day, admission, source.versions, source.serviceRates);
            bucket.days += 1;
            bucket.dailyCost = cost.medicationSubtotal;
            bucket.medicationTotal += cost.medicationSubtotal;
            bucket.serviceAmount += cost.serviceAmount;
        }
        for (const [, bucket] of byLocation) {
            if (bucket.days === 0)
                continue;
            const medicationTotal = roundMoney(bucket.medicationTotal);
            const serviceAmount = roundMoney(bucket.serviceAmount);
            const serviceRatePercent = medicationTotal > 0 ? roundMoney(serviceAmount / medicationTotal * 100) : 0;
            rows.push({
                key: `${admission.id}::${bucket.department}::${bucket.ward}`,
                patientId: patient.id,
                admissionId: admission.id,
                patientCode: patient.patientCode,
                patientName: patient.fullName,
                department: bucket.department,
                ward: bucket.ward,
                days: bucket.days,
                dailyCost: roundMoney(bucket.dailyCost),
                medicationTotal,
                serviceRatePercent,
                serviceAmount,
                finalTotal: roundMoney(medicationTotal + serviceAmount),
                admissionDate: admission.admittedOn,
                dischargeDate: admission.dischargedOn,
                isCurrent: state.current,
            });
        }
    }
    rows.sort((a, b) => a.department.localeCompare(b.department, "ar") || a.ward.localeCompare(b.ward, "ar") || a.patientName.localeCompare(b.patientName, "ar") || a.admissionDate.localeCompare(b.admissionDate));
    const totalDays = rows.reduce((sum, row) => sum + row.days, 0);
    const totalDailyCost = roundMoney(rows.reduce((sum, row) => sum + row.dailyCost, 0));
    const medicationTotal = roundMoney(rows.reduce((sum, row) => sum + row.medicationTotal, 0));
    const serviceAmount = roundMoney(rows.reduce((sum, row) => sum + row.serviceAmount, 0));
    const departments = [...new Set(rows.map((row) => row.department))].map((department) => {
        const subset = rows.filter((row) => row.department === department);
        const deptMedication = roundMoney(subset.reduce((sum, row) => sum + row.medicationTotal, 0));
        const deptService = roundMoney(subset.reduce((sum, row) => sum + row.serviceAmount, 0));
        return {
            department,
            patientCount: new Set(subset.map((row) => row.patientId)).size,
            admissionCount: new Set(subset.map((row) => row.admissionId)).size,
            totalDays: subset.reduce((sum, row) => sum + row.days, 0),
            dailyCost: roundMoney(subset.reduce((sum, row) => sum + row.dailyCost, 0)),
            medicationTotal: deptMedication,
            serviceRatePercent: deptMedication > 0 ? roundMoney(deptService / deptMedication * 100) : 0,
            serviceAmount: deptService,
            finalTotal: roundMoney(deptMedication + deptService),
        };
    });
    const patientCount = new Set(rows.map((row) => row.patientId)).size;
    const admissionCount = new Set(rows.map((row) => row.admissionId)).size;
    const serviceRatePercent = medicationTotal > 0 ? roundMoney(serviceAmount / medicationTotal * 100) : 0;
    const scopeLabel = departmentScope === "all" ? "المستشفى بالكامل" : `قسم ${departmentScope}`;
    const statusLabel = status === "current" ? "المقيمون" : status === "departed" ? "المغادرون" : "كل الإقامات";
    return {
        monthKey: options.monthKey,
        monthLabel: month.label,
        asOfDate,
        status,
        statusLabel,
        departmentScope,
        reportTitle: `ملخص تكلفة العلاج — ${scopeLabel}`,
        patientCount,
        admissionCount,
        totalDays,
        totalDailyCost,
        medicationTotal,
        serviceRatePercent,
        serviceAmount,
        finalTotal: roundMoney(medicationTotal + serviceAmount),
        rows,
        departments,
    };
}
