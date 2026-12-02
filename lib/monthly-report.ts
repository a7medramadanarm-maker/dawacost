import { calculateMedication, calculateServiceFee, calculationEndDate, currentDateInput, dateToUtcDay, hasCustomMedicationDates, inclusiveDaysBetween, locationChangesAreValid, medicationDateWindow, type LocationChange, type Medication, type TreatmentSheet, } from "./calculator";
import { getPatientDirectory } from "./patient-directory";
const DAY_MS = 86400000;
type ParsedMonth = {
    year: number;
    month: number;
    startDay: number;
    endDay: number;
    label: string;
};
type DateRange = {
    start: number;
    end: number;
};
export type MonthlyReportMedication = {
    name: string;
    startDate: string;
    endDate: string;
    daysInMonth: number;
    forecastDaysInMonth: number;
    dailyCost: number;
    monthCost: number;
    forecastMonthCost: number;
};
export type MonthlyReportVisitLocation = {
    department: string;
    ward: string;
    actualStayDays: number;
    forecastStayDays: number;
    actualCost: number;
    forecastCost: number;
    actualServiceFee: number;
    forecastServiceFee: number;
};
export type MonthlyReportVisit = {
    sheetId: string;
    startDate: string;
    endDate: string;
    isOngoing: boolean;
    department: string;
    ward: string;
    locationChanges: LocationChange[];
    stayDaysInMonth: number;
    forecastStayDaysInMonth: number;
    dailyCost: number;
    monthCost: number;
    forecastMonthCost: number;
    serviceRatePercent: number;
    serviceFeeInMonth: number;
    forecastServiceFeeInMonth: number;
    locationBreakdown: MonthlyReportVisitLocation[];
    medications: MonthlyReportMedication[];
};
export type MonthlyReportPatient = {
    key: string;
    patientName: string;
    patientCode: string;
    status: "current" | "departed" | "inactive";
    latestDailyCost: number;
    latestDepartment: string;
    latestWard: string;
    monthDays: number;
    forecastMonthDays: number;
    monthCost: number;
    forecastMonthCost: number;
    visits: MonthlyReportVisit[];
    invalidVisitCount: number;
};
export type MonthlyReportWard = {
    key: string;
    name: string;
    dailyCost: number;
    dailyPatientCount: number;
    monthlyPatientCount: number;
    visitCount: number;
    actualStayDays: number;
    forecastStayDays: number;
    actualCost: number;
    forecastCost: number;
};
export type MonthlyReportDepartment = Omit<MonthlyReportWard, "key" | "name"> & {
    key: string;
    name: string;
    wards: MonthlyReportWard[];
};
export type MonthlyReport = {
    monthKey: string;
    monthLabel: string;
    asOfDate: string;
    isCurrentMonth: boolean;
    patients: MonthlyReportPatient[];
    currentPatients: MonthlyReportPatient[];
    departedPatients: MonthlyReportPatient[];
    departments: MonthlyReportDepartment[];
    totalDailyCost: number;
    totalMonthCost: number;
    totalForecastMonthCost: number;
    totalVisitDays: number;
    totalForecastVisitDays: number;
    visitCount: number;
    invalidVisitCount: number;
    selectedStatus?: "current" | "departed";
    selectedDepartmentScope?: string;
};
type ValidVisit = {
    sheet: TreatmentSheet;
    patientKey: string;
    admissionDay: number;
    dischargeDay: number | null;
    validationEnd: string;
    locationChanges: LocationChange[];
    medicationWindows: Array<{
        start: number;
        end: number;
        startDate: string;
        endDate: string;
        custom: boolean;
        openEnded: boolean;
    } | null>;
};
type LocationAccumulator = {
    department: string;
    ward: string;
    dailyCost: number;
    dailyPatients: Set<string>;
    monthlyPatients: Set<string>;
    visits: Set<string>;
    actualDays: number;
    forecastDays: number;
    actualCostRaw: number;
    forecastCostRaw: number;
};
type LocationRangeTotal = {
    department: string;
    ward: string;
    stayDays: number;
    costRaw: number;
    serviceFeeRaw: number;
};
function parseMonth(monthKey: string): ParsedMonth | null {
    const match = monthKey.match(/^(\d{4})-(\d{2})$/);
    if (!match)
        return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    if (year < 1900 || year > 9999 || month < 1 || month > 12)
        return null;
    const startDay = Date.UTC(year, month - 1, 1);
    const endDay = Date.UTC(year, month, 0);
    const date = new Date(startDay);
    return {
        year,
        month,
        startDay,
        endDay,
        label: new Intl.DateTimeFormat("ar-EG", { month: "long", year: "numeric", timeZone: "UTC" }).format(date),
    };
}
export function currentMonthKey(date = new Date()) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}
export function shiftMonthKey(monthKey: string, amount: number) {
    const parsed = parseMonth(monthKey);
    if (!parsed || !Number.isInteger(amount))
        return monthKey;
    const date = new Date(Date.UTC(parsed.year, parsed.month - 1 + amount, 1));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}
function dayCount(range: DateRange | null) {
    return range ? Math.floor((range.end - range.start) / DAY_MS) + 1 : 0;
}
function makeRange(start: number, end: number, monthStart: number, monthEnd: number): DateRange | null {
    const clippedStart = Math.max(start, monthStart);
    const clippedEnd = Math.min(end, monthEnd);
    return clippedEnd < clippedStart ? null : { start: clippedStart, end: clippedEnd };
}
function validLocationChanges(changes: LocationChange[] | undefined, startDate: string, endDate: string) {
    const normalized = [...(changes ?? [])].sort((left, right) => (dateToUtcDay(left.effectiveDate) ?? 0) - (dateToUtcDay(right.effectiveDate) ?? 0));
    return locationChangesAreValid(normalized, startDate, endDate) ? normalized : null;
}
function validatedMedicationWindow(medication: Medication, stayStartDate: string, validationEnd: string): ValidVisit["medicationWindows"][number] {
    if (!medication.startDate?.trim() && medication.endDate?.trim())
        return null;
    const window = medicationDateWindow(medication, stayStartDate, validationEnd);
    if (!window)
        return null;
    const start = dateToUtcDay(window.startDate);
    const end = dateToUtcDay(window.endDate);
    return start === null || end === null ? null : {
        start,
        end,
        startDate: window.startDate,
        endDate: window.endDate,
        custom: window.custom,
        openEnded: Boolean(medication.startDate?.trim() && !medication.endDate?.trim()),
    };
}
function validateVisit(sheet: TreatmentSheet, patientKey: string, asOfDate: string): ValidVisit | null {
    const isOngoing = sheet.isOngoing === true;
    if (isOngoing && sheet.endDate.trim())
        return null;
    if (!isOngoing && !sheet.endDate.trim())
        return null;
    const validationEnd = calculationEndDate(sheet.endDate, isOngoing, new Date(dateToUtcDay(asOfDate) ?? Date.now()));
    const admissionDay = dateToUtcDay(sheet.startDate);
    const dischargeDay = isOngoing ? null : dateToUtcDay(sheet.endDate);
    if (admissionDay === null || !validationEnd || (dischargeDay !== null && dischargeDay < admissionDay))
        return null;
    const stayDays = inclusiveDaysBetween(sheet.startDate, validationEnd);
    if (stayDays === null)
        return null;
    const changes = validLocationChanges(sheet.locationChanges, sheet.startDate, validationEnd);
    if (changes === null)
        return null;
    const medicationWindows = sheet.medications.map((medication) => validatedMedicationWindow(medication, sheet.startDate, validationEnd));
    if (medicationWindows.some((window, index) => window === null && hasCustomMedicationDates(sheet.medications[index])))
        return null;
    return { sheet, patientKey, admissionDay, dischargeDay, validationEnd, locationChanges: changes, medicationWindows };
}
function locationAtDay(visit: ValidVisit, day: number) {
    let department = visit.sheet.department?.trim() || "غير محدد";
    let ward = visit.sheet.ward?.trim() || "غير محدد";
    for (const change of visit.locationChanges) {
        const effective = dateToUtcDay(change.effectiveDate);
        if (effective === null || effective > day)
            break;
        department = change.department.trim() || "غير محدد";
        ward = change.ward.trim() || "غير محدد";
    }
    return { department, ward };
}
function locationKey(department: string, ward: string) {
    return `${department}\u0000${ward}`;
}
function makeLocationAccumulator(department: string, ward: string): LocationAccumulator {
    return {
        department,
        ward,
        dailyCost: 0,
        dailyPatients: new Set(),
        monthlyPatients: new Set(),
        visits: new Set(),
        actualDays: 0,
        forecastDays: 0,
        actualCostRaw: 0,
        forecastCostRaw: 0,
    };
}
function medicationActiveOnDay(window: ValidVisit["medicationWindows"][number], visit: ValidVisit, day: number, horizonEnd: number) {
    if (window) {
        const end = visit.sheet.isOngoing && (!window.custom || window.openEnded) ? horizonEnd : window.end;
        return day >= window.start && day <= end;
    }
    return day >= visit.admissionDay && day <= Math.min(visit.dischargeDay ?? horizonEnd, horizonEnd);
}
function rangeCostByLocation(visit: ValidVisit, monthStart: number, monthEnd: number, actualEnd: number, medicationDailyCosts: number[], accumulators: Map<string, LocationAccumulator>, kind: "actual" | "forecast") {
    const horizonEnd = kind === "actual" ? actualEnd : monthEnd;
    const stayEnd = Math.min(visit.dischargeDay ?? horizonEnd, horizonEnd);
    const range = makeRange(visit.admissionDay, stayEnd, monthStart, horizonEnd);
    const medicationDays = visit.sheet.medications.map(() => 0);
    const medicationCostRaw = visit.sheet.medications.map(() => 0);
    const visitLocations = new Map<string, LocationRangeTotal>();
    let stayDays = 0;
    if (!range)
        return { stayDays, medicationDays, medicationCostRaw, serviceFeeRaw: 0, locationBreakdown: [] as LocationRangeTotal[] };
    const visitKey = `${visit.patientKey}\u0000${visit.sheet.id}`;
    for (let day = range.start; day <= range.end; day += DAY_MS) {
        const { department, ward } = locationAtDay(visit, day);
        const key = locationKey(department, ward);
        let accumulator = accumulators.get(key);
        if (!accumulator) {
            accumulator = makeLocationAccumulator(department, ward);
            accumulators.set(key, accumulator);
        }
        accumulator.monthlyPatients.add(visit.patientKey);
        accumulator.visits.add(visitKey);
        let locationTotal = visitLocations.get(key);
        if (!locationTotal) {
            locationTotal = { department, ward, stayDays: 0, costRaw: 0, serviceFeeRaw: 0 };
            visitLocations.set(key, locationTotal);
        }
        if (kind === "actual")
            accumulator.actualDays += 1;
        else
            accumulator.forecastDays += 1;
        locationTotal.stayDays += 1;
        stayDays += 1;
        let medicationCostForDay = 0;
        medicationDailyCosts.forEach((_dailyCost, index) => {
            if (!medicationActiveOnDay(visit.medicationWindows[index], visit, day, horizonEnd))
                return;
            medicationDays[index] += 1;
            const calculation = calculateMedication(visit.sheet.medications[index]);
            const exactDaily = calculation.unitPrice * calculation.quantityPerDay;
            medicationCostRaw[index] += exactDaily;
            medicationCostForDay += exactDaily;
            locationTotal.costRaw += exactDaily;
            if (kind === "actual")
                accumulator.actualCostRaw += exactDaily;
            else
                accumulator.forecastCostRaw += exactDaily;
        });
        const rate = Number.isFinite(visit.sheet.serviceRate) ? Math.max(0, visit.sheet.serviceRate ?? 0) : 0;
        const serviceFeeForDay = medicationCostForDay * rate / 100;
        locationTotal.costRaw += serviceFeeForDay;
        locationTotal.serviceFeeRaw += serviceFeeForDay;
        if (kind === "actual")
            accumulator.actualCostRaw += serviceFeeForDay;
        else
            accumulator.forecastCostRaw += serviceFeeForDay;
    }
    const locationBreakdown = [...visitLocations.values()];
    return {
        stayDays,
        medicationDays,
        medicationCostRaw,
        serviceFeeRaw: locationBreakdown.reduce((sum, location) => sum + location.serviceFeeRaw, 0),
        locationBreakdown,
    };
}
function mergeVisitLocations(actual: LocationRangeTotal[], forecast: LocationRangeTotal[]): MonthlyReportVisitLocation[] {
    const merged = new Map<string, MonthlyReportVisitLocation>();
    for (const location of actual) {
        const key = locationKey(location.department, location.ward);
        merged.set(key, {
            department: location.department,
            ward: location.ward,
            actualStayDays: location.stayDays,
            forecastStayDays: 0,
            actualCost: roundMoney(location.costRaw),
            forecastCost: 0,
            actualServiceFee: roundMoney(location.serviceFeeRaw),
            forecastServiceFee: 0,
        });
    }
    for (const location of forecast) {
        const key = locationKey(location.department, location.ward);
        const existing = merged.get(key) ?? {
            department: location.department,
            ward: location.ward,
            actualStayDays: 0,
            forecastStayDays: 0,
            actualCost: 0,
            forecastCost: 0,
            actualServiceFee: 0,
            forecastServiceFee: 0,
        };
        existing.forecastStayDays = location.stayDays;
        existing.forecastCost = roundMoney(location.costRaw);
        existing.forecastServiceFee = roundMoney(location.serviceFeeRaw);
        merged.set(key, existing);
    }
    return [...merged.values()];
}
function roundMoney(value: number) {
    return Math.round((value + Number.EPSILON) * 100) / 100;
}
function finalizeLocationAccumulators(accumulators: Map<string, LocationAccumulator>): MonthlyReportWard[] {
    return [...accumulators.values()].map((item) => ({
        key: locationKey(item.department, item.ward),
        name: item.ward,
        dailyCost: roundMoney(item.dailyCost),
        dailyPatientCount: item.dailyPatients.size,
        monthlyPatientCount: item.monthlyPatients.size,
        visitCount: item.visits.size,
        actualStayDays: item.actualDays,
        forecastStayDays: item.forecastDays,
        actualCost: roundMoney(item.actualCostRaw),
        forecastCost: roundMoney(item.forecastCostRaw),
    }));
}
function summarizeDepartments(accumulators: Map<string, LocationAccumulator>): MonthlyReportDepartment[] {
    const wards = finalizeLocationAccumulators(accumulators);
    const departments = new Map<string, MonthlyReportDepartment>();
    const memberships = new Map<string, {
        dailyPatients: Set<string>;
        monthlyPatients: Set<string>;
        visits: Set<string>;
    }>();
    for (const ward of wards) {
        const departmentName = accumulators.get(ward.key)?.department ?? "غير محدد";
        const source = accumulators.get(ward.key)!;
        let membership = memberships.get(departmentName);
        if (!membership) {
            membership = { dailyPatients: new Set(), monthlyPatients: new Set(), visits: new Set() };
            memberships.set(departmentName, membership);
        }
        source.dailyPatients.forEach((key) => membership!.dailyPatients.add(key));
        source.monthlyPatients.forEach((key) => membership!.monthlyPatients.add(key));
        source.visits.forEach((key) => membership!.visits.add(key));
        let department = departments.get(departmentName);
        if (!department) {
            department = {
                key: departmentName,
                name: departmentName,
                dailyCost: 0,
                dailyPatientCount: 0,
                monthlyPatientCount: 0,
                visitCount: 0,
                actualStayDays: 0,
                forecastStayDays: 0,
                actualCost: 0,
                forecastCost: 0,
                wards: [],
            };
            departments.set(departmentName, department);
        }
        department.wards.push(ward);
        department.dailyCost += ward.dailyCost;
        department.actualStayDays += ward.actualStayDays;
        department.forecastStayDays += ward.forecastStayDays;
        department.actualCost += ward.actualCost;
        department.forecastCost += ward.forecastCost;
    }
    return [...departments.values()]
        .map((department) => ({
        ...department,
        dailyPatientCount: memberships.get(department.name)?.dailyPatients.size ?? 0,
        monthlyPatientCount: memberships.get(department.name)?.monthlyPatients.size ?? 0,
        visitCount: memberships.get(department.name)?.visits.size ?? 0,
        dailyCost: roundMoney(department.dailyCost),
        actualCost: roundMoney(department.actualCost),
        forecastCost: roundMoney(department.forecastCost),
        wards: department.wards.sort((a, b) => a.name.localeCompare(b.name, "ar")),
    }))
        .sort((a, b) => a.name.localeCompare(b.name, "ar"));
}
export function createMonthlyReport(sheets: TreatmentSheet[], monthKey: string, now = new Date()): MonthlyReport {
    const month = parseMonth(monthKey);
    if (!month)
        throw new Error("اختر شهرًا صحيحًا للتقرير");
    const asOfDate = currentDateInput(now);
    const todayDay = dateToUtcDay(asOfDate) ?? Date.now();
    const actualEnd = Math.min(month.endDay, todayDay);
    const isCurrentMonth = currentMonthKey(now) === monthKey;
    const directory = getPatientDirectory(sheets);
    const validVisits: ValidVisit[] = [];
    const validBySheet = new Map<string, ValidVisit>();
    let invalidVisitCount = 0;
    for (const patient of directory) {
        for (const sheet of patient.sheets) {
            const visit = validateVisit(sheet, patient.key, asOfDate);
            if (!visit) {
                invalidVisitCount += 1;
                continue;
            }
            validVisits.push(visit);
            validBySheet.set(`${patient.key}\u0000${sheet.id}`, visit);
        }
    }
    const locationAccumulators = new Map<string, LocationAccumulator>();
    const patientReports: MonthlyReportPatient[] = directory.map((patient) => {
        const patientVisits = validVisits.filter((visit) => visit.patientKey === patient.key);
        const latestVisit = [...patientVisits].sort((left, right) => right.sheet.updatedAt - left.sheet.updatedAt)[0];
        let latestDailyCost = 0;
        let latestDepartment = "غير محدد";
        let latestWard = "غير محدد";
        if (latestVisit) {
            const snapshot = latestVisit.dischargeDay ?? todayDay;
            const location = locationAtDay(latestVisit, snapshot);
            latestDepartment = location.department;
            latestWard = location.ward;
            const accKey = locationKey(location.department, location.ward);
            let accumulator = locationAccumulators.get(accKey);
            if (!accumulator) {
                accumulator = makeLocationAccumulator(location.department, location.ward);
                locationAccumulators.set(accKey, accumulator);
            }
            accumulator.dailyPatients.add(patient.key);
            latestVisit.sheet.medications.forEach((medication, index) => {
                const window = latestVisit.medicationWindows[index];
                if (window && (snapshot < window.start || snapshot > window.end))
                    return;
                if (!window && latestVisit.dischargeDay !== null && snapshot > latestVisit.dischargeDay)
                    return;
                latestDailyCost += calculateMedication(medication).dailyCost;
            });
            latestDailyCost += calculateServiceFee(latestDailyCost, latestVisit.sheet.serviceRate);
            accumulator.dailyCost += latestDailyCost;
        }
        let monthDays = 0;
        let forecastMonthDays = 0;
        let monthCost = 0;
        let forecastMonthCost = 0;
        const visits: MonthlyReportVisit[] = [];
        for (const visit of patientVisits) {
            const dailyCosts = visit.sheet.medications.map((medication) => calculateMedication(medication).dailyCost);
            const actual = rangeCostByLocation(visit, month.startDay, month.endDay, actualEnd, dailyCosts, locationAccumulators, "actual");
            const forecast = rangeCostByLocation(visit, month.startDay, month.endDay, actualEnd, dailyCosts, locationAccumulators, "forecast");
            if (actual.stayDays === 0 && forecast.stayDays === 0)
                continue;
            const medications = visit.sheet.medications.map((medication, index): MonthlyReportMedication => {
                const startDate = visit.medicationWindows[index]?.startDate ?? visit.sheet.startDate;
                const window = visit.medicationWindows[index];
                const endDate = window?.custom ? window.endDate : (visit.sheet.isOngoing ? "حتى الخروج" : visit.sheet.endDate);
                const dailyCost = dailyCosts[index];
                return {
                    name: medication.name,
                    startDate,
                    endDate,
                    daysInMonth: actual.medicationDays[index],
                    forecastDaysInMonth: forecast.medicationDays[index],
                    dailyCost,
                    monthCost: roundMoney(actual.medicationCostRaw[index]),
                    forecastMonthCost: roundMoney(forecast.medicationCostRaw[index]),
                };
            });
            const serviceRatePercent = Number.isFinite(visit.sheet.serviceRate) ? Math.max(0, visit.sheet.serviceRate ?? 0) : 0;
            const serviceFeeInMonth = roundMoney(actual.serviceFeeRaw);
            const forecastServiceFeeInMonth = roundMoney(forecast.serviceFeeRaw);
            const visitActualCost = medications.reduce((sum, medication) => sum + medication.monthCost, 0) + serviceFeeInMonth;
            const visitForecastCost = medications.reduce((sum, medication) => sum + medication.forecastMonthCost, 0) + forecastServiceFeeInMonth;
            const visitActualDays = actual.stayDays;
            const visitForecastDays = forecast.stayDays;
            const snapshot = visit.dischargeDay ?? todayDay;
            const medicationDailyCost = visit.sheet.medications.reduce((sum, medication, index) => {
                const window = visit.medicationWindows[index];
                if (window && (snapshot < window.start || snapshot > window.end))
                    return sum;
                return sum + calculateMedication(medication).dailyCost;
            }, 0);
            const dailyCost = medicationDailyCost + calculateServiceFee(medicationDailyCost, serviceRatePercent);
            const startText = visit.sheet.startDate;
            const endText = visit.sheet.isOngoing ? "مستمرة" : visit.sheet.endDate;
            const locationChanges = visit.locationChanges;
            const visitReport: MonthlyReportVisit = {
                sheetId: visit.sheet.id,
                startDate: startText,
                endDate: endText,
                isOngoing: visit.sheet.isOngoing === true,
                department: visit.sheet.department?.trim() || "غير محدد",
                ward: visit.sheet.ward?.trim() || "غير محدد",
                locationChanges,
                stayDaysInMonth: visitActualDays,
                forecastStayDaysInMonth: visitForecastDays,
                dailyCost,
                monthCost: roundMoney(visitActualCost),
                forecastMonthCost: roundMoney(visitForecastCost),
                serviceRatePercent,
                serviceFeeInMonth,
                forecastServiceFeeInMonth,
                locationBreakdown: mergeVisitLocations(actual.locationBreakdown, forecast.locationBreakdown),
                medications,
            };
            visits.push(visitReport);
            monthDays += visitActualDays;
            forecastMonthDays += visitForecastDays;
            monthCost += visitReport.monthCost;
            forecastMonthCost += visitReport.forecastMonthCost;
        }
        visits.sort((left, right) => (dateToUtcDay(left.startDate) ?? 0) - (dateToUtcDay(right.startDate) ?? 0));
        const cutoffDay = isCurrentMonth ? actualEnd : month.endDay;
        const currentInMonth = patientVisits.some((visit) => visit.admissionDay <= cutoffDay && (visit.dischargeDay === null || visit.dischargeDay >= cutoffDay));
        const departedInMonth = patientVisits.some((visit) => visit.dischargeDay !== null && visit.dischargeDay >= month.startDay && visit.dischargeDay <= month.endDay &&
            (!isCurrentMonth || visit.dischargeDay <= actualEnd));
        return {
            key: patient.key,
            patientName: patient.patientName,
            patientCode: patient.patientCode,
            status: currentInMonth ? "current" : departedInMonth ? "departed" : "inactive",
            latestDailyCost: roundMoney(latestDailyCost),
            latestDepartment,
            latestWard,
            monthDays,
            forecastMonthDays,
            monthCost: roundMoney(monthCost),
            forecastMonthCost: roundMoney(forecastMonthCost),
            visits,
            invalidVisitCount: patient.sheets.filter((sheet) => !validBySheet.has(`${patient.key}\u0000${sheet.id}`)).length,
        };
    });
    const departments = summarizeDepartments(locationAccumulators);
    const currentPatients = patientReports.filter((patient) => patient.status === "current");
    const departedPatients = patientReports.filter((patient) => patient.status === "departed");
    const reportPatients = [...currentPatients, ...departedPatients];
    const totalDailyCost = roundMoney(reportPatients.reduce((sum, patient) => sum + patient.latestDailyCost, 0));
    const totalMonthCost = roundMoney(reportPatients.reduce((sum, patient) => sum + patient.monthCost, 0));
    const totalForecastMonthCost = roundMoney(reportPatients.reduce((sum, patient) => sum + patient.forecastMonthCost, 0));
    const totalVisitDays = reportPatients.reduce((sum, patient) => sum + patient.monthDays, 0);
    const totalForecastVisitDays = reportPatients.reduce((sum, patient) => sum + patient.forecastMonthDays, 0);
    const visitCount = reportPatients.reduce((sum, patient) => sum + patient.visits.length, 0);
    return {
        monthKey,
        monthLabel: month.label,
        asOfDate,
        isCurrentMonth,
        patients: reportPatients,
        currentPatients,
        departedPatients,
        departments,
        totalDailyCost,
        totalMonthCost,
        totalForecastMonthCost,
        totalVisitDays,
        totalForecastVisitDays,
        visitCount,
        invalidVisitCount,
    };
}
export function scopeMonthlyReport(report: MonthlyReport, selectedPatients: MonthlyReportPatient[], departmentScope = "all"): MonthlyReport {
    const isDepartmentScoped = departmentScope !== "all";
    const patients = selectedPatients.flatMap((patient) => {
        const visits = patient.visits.flatMap((visit) => {
            const locationBreakdown = isDepartmentScoped
                ? visit.locationBreakdown.filter((location) => location.department === departmentScope)
                : visit.locationBreakdown;
            if (isDepartmentScoped && locationBreakdown.length === 0)
                return [];
            if (!isDepartmentScoped)
                return [visit];
            const stayDaysInMonth = locationBreakdown.reduce((sum, location) => sum + location.actualStayDays, 0);
            const forecastStayDaysInMonth = locationBreakdown.reduce((sum, location) => sum + location.forecastStayDays, 0);
            const monthCost = roundMoney(locationBreakdown.reduce((sum, location) => sum + location.actualCost, 0));
            const forecastMonthCost = roundMoney(locationBreakdown.reduce((sum, location) => sum + location.forecastCost, 0));
            const serviceFeeInMonth = roundMoney(locationBreakdown.reduce((sum, location) => sum + location.actualServiceFee, 0));
            const forecastServiceFeeInMonth = roundMoney(locationBreakdown.reduce((sum, location) => sum + location.forecastServiceFee, 0));
            return [{ ...visit, locationBreakdown, stayDaysInMonth, forecastStayDaysInMonth, monthCost, forecastMonthCost, serviceFeeInMonth, forecastServiceFeeInMonth }];
        });
        if (isDepartmentScoped && visits.length === 0)
            return [];
        const monthDays = visits.reduce((sum, visit) => sum + visit.stayDaysInMonth, 0);
        const forecastMonthDays = visits.reduce((sum, visit) => sum + visit.forecastStayDaysInMonth, 0);
        const monthCost = roundMoney(visits.reduce((sum, visit) => sum + visit.monthCost, 0));
        const forecastMonthCost = roundMoney(visits.reduce((sum, visit) => sum + visit.forecastMonthCost, 0));
        const latestDailyCost = isDepartmentScoped && patient.latestDepartment !== departmentScope ? 0 : patient.latestDailyCost;
        return [{
                ...patient,
                latestDailyCost,
                monthDays,
                forecastMonthDays,
                monthCost,
                forecastMonthCost,
                visits,
            }];
    });
    type ScopedLocation = {
        department: string;
        ward: string;
        dailyCost: number;
        dailyPatients: Set<string>;
        monthlyPatients: Set<string>;
        visits: Set<string>;
        actualStayDays: number;
        forecastStayDays: number;
        actualCost: number;
        forecastCost: number;
    };
    const locations = new Map<string, ScopedLocation>();
    const getLocation = (department: string, ward: string) => {
        const key = locationKey(department, ward);
        let value = locations.get(key);
        if (!value) {
            value = { department, ward, dailyCost: 0, dailyPatients: new Set(), monthlyPatients: new Set(), visits: new Set(), actualStayDays: 0, forecastStayDays: 0, actualCost: 0, forecastCost: 0 };
            locations.set(key, value);
        }
        return value;
    };
    for (const patient of patients) {
        if (!isDepartmentScoped || patient.latestDepartment === departmentScope) {
            const dailyLocation = getLocation(patient.latestDepartment, patient.latestWard);
            dailyLocation.dailyPatients.add(patient.key);
            dailyLocation.dailyCost += patient.latestDailyCost;
        }
        for (const visit of patient.visits) {
            for (const location of visit.locationBreakdown) {
                const accumulator = getLocation(location.department, location.ward);
                accumulator.monthlyPatients.add(patient.key);
                accumulator.visits.add(`${patient.key}\u0000${visit.sheetId}`);
                accumulator.actualStayDays += location.actualStayDays;
                accumulator.forecastStayDays += location.forecastStayDays;
                accumulator.actualCost += location.actualCost;
                accumulator.forecastCost += location.forecastCost;
            }
        }
    }
    const wardsByDepartment = new Map<string, MonthlyReportWard[]>();
    for (const location of locations.values()) {
        const ward: MonthlyReportWard = {
            key: locationKey(location.department, location.ward),
            name: location.ward,
            dailyCost: roundMoney(location.dailyCost),
            dailyPatientCount: location.dailyPatients.size,
            monthlyPatientCount: location.monthlyPatients.size,
            visitCount: location.visits.size,
            actualStayDays: location.actualStayDays,
            forecastStayDays: location.forecastStayDays,
            actualCost: roundMoney(location.actualCost),
            forecastCost: roundMoney(location.forecastCost),
        };
        wardsByDepartment.set(location.department, [...(wardsByDepartment.get(location.department) ?? []), ward]);
    }
    const departments: MonthlyReportDepartment[] = [...wardsByDepartment.entries()].map(([name, wards]) => ({
        key: name,
        name,
        dailyCost: roundMoney(wards.reduce((sum, ward) => sum + ward.dailyCost, 0)),
        dailyPatientCount: new Set([...locations.values()].filter((location) => location.department === name).flatMap((location) => [...location.dailyPatients])).size,
        monthlyPatientCount: new Set([...locations.values()].filter((location) => location.department === name).flatMap((location) => [...location.monthlyPatients])).size,
        visitCount: new Set([...locations.values()].filter((location) => location.department === name).flatMap((location) => [...location.visits])).size,
        actualStayDays: wards.reduce((sum, ward) => sum + ward.actualStayDays, 0),
        forecastStayDays: wards.reduce((sum, ward) => sum + ward.forecastStayDays, 0),
        actualCost: roundMoney(wards.reduce((sum, ward) => sum + ward.actualCost, 0)),
        forecastCost: roundMoney(wards.reduce((sum, ward) => sum + ward.forecastCost, 0)),
        wards: wards.sort((left, right) => left.name.localeCompare(right.name, "ar")),
    })).sort((left, right) => left.name.localeCompare(right.name, "ar"));
    const currentPatients = patients.filter((patient) => patient.status === "current");
    const departedPatients = patients.filter((patient) => patient.status === "departed");
    const totalDailyCost = roundMoney(patients.reduce((sum, patient) => sum + patient.latestDailyCost, 0));
    const totalMonthCost = roundMoney(patients.reduce((sum, patient) => sum + patient.monthCost, 0));
    const totalForecastMonthCost = roundMoney(patients.reduce((sum, patient) => sum + patient.forecastMonthCost, 0));
    const selectedStatus = patients.length > 0 && patients.every((patient) => patient.status === "current") ? "current"
        : patients.length > 0 && patients.every((patient) => patient.status === "departed") ? "departed" : undefined;
    return {
        ...report,
        patients,
        currentPatients,
        departedPatients,
        departments,
        totalDailyCost,
        totalMonthCost,
        totalForecastMonthCost,
        totalVisitDays: patients.reduce((sum, patient) => sum + patient.monthDays, 0),
        totalForecastVisitDays: patients.reduce((sum, patient) => sum + patient.forecastMonthDays, 0),
        visitCount: patients.reduce((sum, patient) => sum + patient.visits.length, 0),
        selectedStatus,
        selectedDepartmentScope: departmentScope,
    };
}
