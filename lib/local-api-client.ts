import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { phoneRequest, PHONE_STANDALONE } from "./phone";
import type { PatientRecord, AdmissionRecord, AdmissionLocationVersion, MedicationCourse, MedicationVersion, ServiceRateVersion, TreatmentEvent } from "./domain-v2";
import type { MonthlyDepartmentReport, MonthlyReportStatus } from "./monthly-report-v2";
const HOST_KEY = "@dawacost-next/host-url";
const PATIENT_CACHE_KEY = "@dawacost-next/patient-cache-v1";
const ADMISSION_CACHE_PREFIX = "@dawacost-next/admissions-v1:";
const ADMISSION_DETAIL_CACHE_PREFIX = "@dawacost-next/admission-detail-v1:";
const TOKEN_KEY = "dawacost-next-manager-token";
export type ApiResult<T> = {
    data: T;
    offline: boolean;
    error?: string;
};
function isAllowedLocalHost(hostname: string) {
    const host = hostname.toLowerCase();
    if (host === "localhost" || host === "::1" || host === "127.0.0.1")
        return true;
    const octets = host.split(".").map(Number);
    if (octets.length !== 4 || octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255))
        return false;
    const [a, b] = octets;
    return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
}
export async function setLocalHostUrl(value: string) {
    const url = new URL(value.trim().includes("://") ? value.trim() : `http://${value.trim()}`);
    if (url.protocol !== "http:" && url.protocol !== "https:")
        throw new Error("استخدم عنوان HTTP محليًا");
    if (!isAllowedLocalHost(url.hostname))
        throw new Error("عنوان الخادم يجب أن يكون داخل الشبكة المحلية");
    if (!url.port)
        url.port = "3210";
    url.pathname = "";
    url.search = "";
    url.hash = "";
    await AsyncStorage.setItem(HOST_KEY, url.origin);
    return url.origin;
}
export async function getLocalHostUrl() {
    if (PHONE_STANDALONE)
        return "هذا الهاتف";
    if (Platform.OS === "web")
        return "http://127.0.0.1:3210";
    return (await AsyncStorage.getItem(HOST_KEY)) ?? "";
}
async function readToken() {
    if (Platform.OS === "web") {
        try {
            return typeof window !== "undefined" ? window.sessionStorage.getItem(TOKEN_KEY) : null;
        }
        catch {
            return null;
        }
    }
    try {
        return await SecureStore.getItemAsync(TOKEN_KEY);
    }
    catch {
        return null;
    }
}
async function writeToken(token: string | null) {
    if (Platform.OS === "web") {
        if (typeof window !== "undefined") {
            if (token)
                window.sessionStorage.setItem(TOKEN_KEY, token);
            else
                window.sessionStorage.removeItem(TOKEN_KEY);
        }
        return;
    }
    if (token)
        await SecureStore.setItemAsync(TOKEN_KEY, token);
    else
        await SecureStore.deleteItemAsync(TOKEN_KEY);
}
export async function localApiRequest<T>(path: string, options: RequestInit = {}, requireManager = false): Promise<T> {
    if (PHONE_STANDALONE) {
        let body: unknown = undefined;
        if (typeof options.body === "string" && options.body) {
            try {
                body = JSON.parse(options.body);
            }
            catch {
                body = undefined;
            }
        }
        const result = phoneRequest(options.method ?? "GET", path, body);
        if (result.status >= 400)
            throw new Error(typeof result.json?.error === "string" ? result.json.error : `http_${result.status}`);
        return result.json as T;
    }
    const baseUrl = await getLocalHostUrl();
    if (!baseUrl)
        throw new Error("لم يتم تحديد جهاز Windows المضيف على الشبكة المحلية");
    const token = requireManager ? await readToken() : null;
    if (requireManager && !token)
        throw new Error("افتح صلاحية المدير أولًا");
    const response = await fetch(`${baseUrl}${path}`, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...options.headers,
        },
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok)
        throw new Error(typeof body?.error === "string" ? body.error : `http_${response.status}`);
    return body as T;
}
export async function getPatients(): Promise<ApiResult<PatientRecord[]>> {
    try {
        const response = await localApiRequest<{
            patients: PatientRecord[];
        }>("/api/patients");
        await AsyncStorage.setItem(PATIENT_CACHE_KEY, JSON.stringify(response.patients));
        return { data: response.patients, offline: false };
    }
    catch (error) {
        const cached = PHONE_STANDALONE ? null : await AsyncStorage.getItem(PATIENT_CACHE_KEY);
        let data: PatientRecord[] = [];
        try {
            data = cached ? JSON.parse(cached) as PatientRecord[] : [];
        }
        catch {
            data = [];
        }
        return { data, offline: !PHONE_STANDALONE, error: error instanceof Error ? error.message : "تعذر الاتصال بالخادم" };
    }
}
export async function getAdmissions(patientId: string): Promise<ApiResult<AdmissionRecord[]>> {
    try {
        const response = await localApiRequest<{
            admissions: AdmissionRecord[];
        }>(`/api/patients/${encodeURIComponent(patientId)}/admissions`);
        await AsyncStorage.setItem(`${ADMISSION_CACHE_PREFIX}${patientId}`, JSON.stringify(response.admissions));
        return { data: response.admissions, offline: false };
    }
    catch (error) {
        const cached = PHONE_STANDALONE ? null : await AsyncStorage.getItem(`${ADMISSION_CACHE_PREFIX}${patientId}`);
        let data: AdmissionRecord[] = [];
        try {
            data = cached ? JSON.parse(cached) as AdmissionRecord[] : [];
        }
        catch {
            data = [];
        }
        return { data, offline: !PHONE_STANDALONE, error: error instanceof Error ? error.message : "تعذر الاتصال بالخادم" };
    }
}
export async function managerLogin(username: string, password: string) {
    const response = await localApiRequest<{
        token: string;
        expiresInSeconds: number;
        role: string;
    }>("/api/auth/login", {
        method: "POST", body: JSON.stringify({ username, password }),
    });
    await writeToken(response.token);
    return response;
}
export async function managerSetup(username: string, password: string) {
    return localApiRequest<{
        configured: boolean;
    }>("/api/setup", {
        method: "POST", body: JSON.stringify({ username, password }),
    });
}
export async function managerLogout() { await writeToken(null); }
export async function hasManagerSession() { return PHONE_STANDALONE ? true : Boolean(await readToken()); }
export async function verifyManagerSession() {
    if (PHONE_STANDALONE)
        return true;
    try {
        await localApiRequest("/api/auth/session", {}, true);
        return true;
    }
    catch {
        await writeToken(null);
        return false;
    }
}
export interface AdmissionBundle {
    admission: AdmissionRecord;
    courses: MedicationCourse[];
    versions: MedicationVersion[];
    locations: AdmissionLocationVersion[];
    serviceRates: ServiceRateVersion[];
    events: TreatmentEvent[];
}
export async function getAdmissionBundle(admissionId: string): Promise<ApiResult<AdmissionBundle | null>> {
    try {
        const [admissionResult, treatment] = await Promise.all([
            localApiRequest<{
                admission: AdmissionRecord;
            }>(`/api/admissions/${encodeURIComponent(admissionId)}`),
            localApiRequest<Omit<AdmissionBundle, "admission">>(`/api/admissions/${encodeURIComponent(admissionId)}/treatment`),
        ]);
        const data: AdmissionBundle = { admission: admissionResult.admission, ...treatment };
        await AsyncStorage.setItem(`${ADMISSION_DETAIL_CACHE_PREFIX}${admissionId}`, JSON.stringify(data));
        return { data, offline: false };
    }
    catch (error) {
        const cached = PHONE_STANDALONE ? null : await AsyncStorage.getItem(`${ADMISSION_DETAIL_CACHE_PREFIX}${admissionId}`);
        let data: AdmissionBundle | null = null;
        try {
            data = cached ? JSON.parse(cached) as AdmissionBundle : null;
        }
        catch {
            data = null;
        }
        return { data, offline: !PHONE_STANDALONE, error: error instanceof Error ? error.message : "تعذر الاتصال بالخادم" };
    }
}
export async function getMonthlyDepartmentReport(options: {
    monthKey: string;
    asOfDate: string;
    status: MonthlyReportStatus;
    departmentScope: string;
}): Promise<ApiResult<MonthlyDepartmentReport | null>> {
    const cacheKey = `@dawacost-next/monthly-report-v1:${options.monthKey}:${options.asOfDate}:${options.status}:${options.departmentScope}`;
    try {
        const query = new URLSearchParams({ month: options.monthKey, asOfDate: options.asOfDate, status: options.status, department: options.departmentScope });
        const response = await localApiRequest<{
            report: MonthlyDepartmentReport;
        }>(`/api/reports/monthly?${query.toString()}`);
        await AsyncStorage.setItem(cacheKey, JSON.stringify(response.report));
        return { data: response.report, offline: false };
    }
    catch (error) {
        const cached = PHONE_STANDALONE ? null : await AsyncStorage.getItem(cacheKey);
        let data: MonthlyDepartmentReport | null = null;
        try {
            data = cached ? JSON.parse(cached) as MonthlyDepartmentReport : null;
        }
        catch {
            data = null;
        }
        return { data, offline: !PHONE_STANDALONE, error: error instanceof Error ? error.message : "تعذر تحميل التقرير" };
    }
}
export async function uploadBackupFile(name: string, file: Blob): Promise<string> {
    const baseUrl = await getLocalHostUrl();
    const token = await readToken();
    if (!baseUrl || !token)
        throw new Error("افتح صلاحية المدير أولًا");
    const response = await fetch(`${baseUrl}/api/backups/upload?name=${encodeURIComponent(name)}`, {
        method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/octet-stream" }, body: file,
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok)
        throw new Error(typeof body?.error === "string" ? body.error : `http_${response.status}`);
    return String(body.path);
}
export async function downloadBackupFile(path: string): Promise<Blob> {
    const baseUrl = await getLocalHostUrl();
    const token = await readToken();
    if (!baseUrl || !token)
        throw new Error("افتح صلاحية المدير أولًا");
    const response = await fetch(`${baseUrl}/api/backups/download?path=${encodeURIComponent(path)}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok)
        throw new Error(`http_${response.status}`);
    return response.blob();
}
