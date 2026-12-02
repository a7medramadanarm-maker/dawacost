import type { TreatmentSheet } from "./calculator";
export type PatientDirectoryEntry = {
    key: string;
    patientName: string;
    patientCode: string;
    sheets: TreatmentSheet[];
};
function patientKey(sheet: TreatmentSheet) {
    const code = sheet.patientCode.trim().toLocaleLowerCase();
    if (code)
        return `code:${code}`;
    const name = sheet.patientName.trim().toLocaleLowerCase();
    return name ? `name:${name}` : `sheet:${sheet.id}`;
}
export function getPatientDirectory(sheets: TreatmentSheet[]): PatientDirectoryEntry[] {
    const sortedSheets = [...sheets].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
    const patients = new Map<string, PatientDirectoryEntry>();
    for (const sheet of sortedSheets) {
        const key = patientKey(sheet);
        const existing = patients.get(key);
        if (existing) {
            existing.sheets.push(sheet);
            continue;
        }
        patients.set(key, {
            key,
            patientName: sheet.patientName.trim(),
            patientCode: sheet.patientCode.trim(),
            sheets: [sheet],
        });
    }
    return [...patients.values()];
}
export function searchPatientDirectory(patients: PatientDirectoryEntry[], query: string) {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    if (!normalizedQuery)
        return patients;
    return patients.filter((patient) => patient.patientName.toLocaleLowerCase().includes(normalizedQuery) ||
        patient.patientCode.toLocaleLowerCase().includes(normalizedQuery));
}
