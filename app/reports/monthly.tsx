import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { DawacostColors as C } from "@/constants/dawacost-theme";
import { getMonthlyDepartmentReport, verifyManagerSession } from "@/lib/local-api-client";
import type { MonthlyDepartmentReport, MonthlyReportStatus } from "@/lib/monthly-report-v2";
import { createMonthlyDepartmentReportHtml } from "@/lib/monthly-report-v2-pdf";
import { openHtmlPrintWindow } from "@/lib/print-html";
const isoToday = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const currentMonth = () => isoToday().slice(0, 7);
const fmtDate = (value: string) => { const [y, m, d] = value.split("-"); return `${d}/${m}/${y}`; };
const money = (value: number) => `${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)} ج.م`;
const integer = (value: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
function toISODate(value: string) {
    const input = value.trim().replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 1776));
    if (/^\d{4}-\d{2}-\d{2}$/.test(input))
        return input;
    const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(input);
    if (!match)
        throw new Error("تاريخ التقرير غير صحيح");
    return `${match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}`;
}
function SummaryTable({ summary }: {
    summary: MonthlyDepartmentReport["departments"][number];
}) {
    const rows: [
        string,
        string
    ][] = [
        ["إجمالي عدد أيام الإقامة (شاملة البداية والنهاية)", `${integer(summary.totalDays)} يوم`],
        ["التكلفة اليومية الكلية للقسم", money(summary.dailyCost)],
        ["التكلفة الإجمالية للقسم قبل الخدمة", money(summary.medicationTotal)],
        ["نسبة الخدمة", `${summary.serviceRatePercent.toFixed(2)}%`],
        ["قيمة رسم الخدمة", money(summary.serviceAmount)],
        ["التكلفة الإجمالية للقسم شامل الخدمة", money(summary.finalTotal)],
    ];
    return <View style={styles.summaryTable}>{rows.map(([label, value], index) => <View key={label} style={[styles.summaryRow, index === 5 && styles.summaryFinal]}><Text style={[styles.summaryLabel, index === 5 && styles.summaryFinalLabel]}>{label}</Text><Text style={[styles.summaryValue, index === 5 && styles.summaryFinalValue]}>{value}</Text></View>)}</View>;
}
export default function MonthlyReportScreen() {
    const router = useRouter();
    const [monthKey, setMonthKey] = useState(currentMonth());
    const [asOfDate, setAsOfDate] = useState(fmtDate(isoToday()));
    const [status, setStatus] = useState<MonthlyReportStatus>("current");
    const [departmentScope, setDepartmentScope] = useState("all");
    const [report, setReport] = useState<MonthlyDepartmentReport | null>(null);
    const [departments, setDepartments] = useState<string[]>([]);
    const [loading, setLoading] = useState(false);
    const [offline, setOffline] = useState(false);
    const [error, setError] = useState("");
    const [managerAllowed, setManagerAllowed] = useState(true);
    const [printing, setPrinting] = useState(false);
    const load = useCallback(async (overrides?: Partial<{
        monthKey: string;
        asOfDate: string;
        status: MonthlyReportStatus;
        departmentScope: string;
    }>) => {
        const options = { monthKey, asOfDate, status, departmentScope, ...overrides };
        let isoDate: string;
        try {
            isoDate = toISODate(options.asOfDate);
        }
        catch (e) {
            setError(e instanceof Error ? e.message : "تاريخ غير صحيح");
            return;
        }
        setLoading(true);
        setError("");
        const result = await getMonthlyDepartmentReport({ monthKey: options.monthKey, asOfDate: isoDate, status: options.status, departmentScope: options.departmentScope });
        setReport(result.data);
        if (result.data && result.data.asOfDate !== isoDate)
            setAsOfDate(fmtDate(result.data.asOfDate));
        setOffline(result.offline);
        setError(result.error ?? "");
        if (result.data && options.departmentScope === "all") {
            setDepartments(result.data.departments.map((item) => item.department));
        }
        else if (options.departmentScope !== "all") {
            const allResult = await getMonthlyDepartmentReport({ ...options, asOfDate: isoDate, departmentScope: "all" });
            if (allResult.data)
                setDepartments(allResult.data.departments.map((item) => item.department));
        }
        setLoading(false);
    }, [monthKey, asOfDate, status, departmentScope]);
    useEffect(() => {
        let alive = true;
        (async () => {
            if (Platform.OS === "web") {
                const allowed = await verifyManagerSession();
                if (alive)
                    setManagerAllowed(allowed);
                if (!allowed)
                    return;
            }
            await load();
        })();
        return () => { alive = false; };
    }, [load]);
    const tableRows = useMemo(() => report?.rows ?? [], [report]);
    const exportReport = async () => {
        if (!report)
            return;
        setPrinting(true);
        try {
            const html = createMonthlyDepartmentReportHtml(report);
            if (Platform.OS === "web") {
                openHtmlPrintWindow(html);
            }
            else {
                const file = await Print.printToFileAsync({ html, base64: false });
                const canShare = await Sharing.isAvailableAsync();
                if (canShare)
                    await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", dialogTitle: "تصدير ملخص تكلفة العلاج" });
                else
                    Alert.alert("تم إنشاء التقرير", file.uri);
            }
        }
        catch (e) {
            Alert.alert("تعذر تصدير التقرير", e instanceof Error ? e.message : "حدث خطأ أثناء الطباعة");
        }
        finally {
            setPrinting(false);
        }
    };
    if (!managerAllowed)
        return <SafeAreaView style={styles.safe}><View style={styles.empty}><Ionicons name="lock-closed" size={27} color={C.teal}/><Text style={styles.title}>تسجيل دخول المدير مطلوب على Windows</Text><Pressable onPress={() => router.back()}><Text style={styles.link}>العودة للصفحة الرئيسية</Text></Pressable></View></SafeAreaView>;
    return (<SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.page}>
        <View style={styles.top}><Pressable onPress={() => router.back()} style={styles.back}><Ionicons name="arrow-forward" size={20} color={C.deep}/></Pressable><Text style={styles.topTitle}>التقرير الشهري للقسم</Text><Pressable onPress={exportReport} disabled={!report || printing} style={[styles.exportButton, (!report || printing) && { opacity: 0.5 }]}><Ionicons name="print-outline" size={17} color={C.white}/><Text style={styles.exportText}>{printing ? "جارٍ التصدير" : "تصدير PDF"}</Text></Pressable></View>
        <View style={styles.filters}>
          <Text style={styles.filterTitle}>إعداد التقرير</Text>
          <View style={styles.filterGrid}><View style={styles.filterField}><Text style={styles.label}>الشهر</Text><TextInput value={monthKey} onChangeText={setMonthKey} placeholder="2026-12" style={styles.input}/></View><View style={styles.filterField}><Text style={styles.label}>التاريخ حتى</Text><TextInput value={asOfDate} onChangeText={setAsOfDate} placeholder="02/12/2026" style={styles.input}/></View></View>
          <Text style={styles.label}>حالة الإقامات</Text><View style={styles.chips}>{(["current", "departed", "all"] as MonthlyReportStatus[]).map((value) => <Pressable key={value} onPress={() => setStatus(value)} style={[styles.chip, status === value && styles.chipSelected]}><Text style={[styles.chipText, status === value && styles.chipTextSelected]}>{value === "current" ? "المقيمون" : value === "departed" ? "المغادرون خلال الشهر" : "الكل"}</Text></Pressable>)}</View>
          <Text style={styles.label}>القسم</Text><View style={styles.chips}><Pressable onPress={() => setDepartmentScope("all")} style={[styles.chip, departmentScope === "all" && styles.chipSelected]}><Text style={[styles.chipText, departmentScope === "all" && styles.chipTextSelected]}>المستشفى بالكامل</Text></Pressable>{departments.map((department) => <Pressable key={department} onPress={() => setDepartmentScope(department)} style={[styles.chip, departmentScope === department && styles.chipSelected]}><Text style={[styles.chipText, departmentScope === department && styles.chipTextSelected]}>{department}</Text></Pressable>)}</View>
          <Pressable style={styles.loadButton} onPress={() => load()} disabled={loading}><Ionicons name="search" size={16} color={C.white}/><Text style={styles.loadText}>{loading ? "جارٍ إنشاء التقرير..." : "عرض التقرير"}</Text></Pressable>
        </View>

        {offline ? <View style={styles.offline}><Ionicons name="cloud-offline-outline" size={16} color={C.red}/><Text style={styles.offlineText}>تقرير محفوظ على الجهاز؛ قد لا يعكس آخر التعديلات.</Text></View> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {loading ? <View style={styles.empty}><ActivityIndicator color={C.teal}/><Text style={styles.muted}>جارٍ حساب التكلفة من سجل العلاج والإقامات...</Text></View> : null}

        {report ? <>
          <View style={styles.reportHeading}><Text style={styles.reportDept}>{`القسم / الجناح: ${report.departmentScope === "all" ? "المستشفى بالكامل" : report.departmentScope}`}</Text><Text style={styles.reportDate}>{`فترة الإقامة حتى: ${fmtDate(report.asOfDate)}`}</Text><Text style={styles.reportTitle}>{report.reportTitle}</Text><Text style={styles.reportSubtitle}>كشف شامل ببيانات المرضى وعدد أيام الإقامة والتكلفة اليومية والإجمالية</Text></View>
          <Text style={styles.sectionTitle}>بيان تكلفة العلاج لمرضى {report.departmentScope === "all" ? "المستشفى" : "القسم"}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator><View style={styles.table}>
            <View style={[styles.tableRow, styles.tableHeader]}>{["#", "كود المريض", "اسم المريض", "القسم / الجناح", "عدد الأيام", "التكلفة اليومية", "إجمالي التكلفة"].map((label) => <Text key={label} style={[styles.cell, styles.headerCell]}>{label}</Text>)}</View>
            {tableRows.map((row, index) => <View key={row.key} style={styles.tableRow}><Text style={styles.cell}>{index + 1}</Text><Text style={styles.cell}>{row.patientCode}</Text><Text style={[styles.cell, styles.patientCell]}>{row.patientName}</Text><Text style={styles.cell}>{`${row.department} / ${row.ward}`}</Text><Text style={styles.cell}>{integer(row.days)}</Text><Text style={styles.cell}>{money(row.dailyCost)}</Text><Text style={styles.cell}>{money(row.medicationTotal)}</Text></View>)}
            <View style={[styles.tableRow, styles.tableTotal]}><Text style={styles.cell}></Text><Text style={styles.cell}></Text><Text style={[styles.cell, styles.patientCell]}>الإجمالي الكلي ({integer(report.patientCount)} مرضى)</Text><Text style={styles.cell}></Text><Text style={styles.cell}>{integer(report.totalDays)}</Text><Text style={styles.cell}>{money(report.totalDailyCost)}</Text><Text style={styles.cell}>{money(report.medicationTotal)}</Text></View>
          </View></ScrollView>
          {report.departments.map((summary) => <View key={summary.department} style={styles.departmentSummary}><Text style={styles.sectionTitle}>ملخص إجماليات {report.departmentScope === "all" ? `قسم ${summary.department}` : "القسم"}</Text><SummaryTable summary={summary}/></View>)}
          <Text style={styles.footer}>Prepared By Eng Ahmad Ramadan</Text>
        </> : null}
      </ScrollView>
    </SafeAreaView>);
}
const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: C.paper }, page: { padding: 15, paddingBottom: 40, maxWidth: 1120, width: "100%", alignSelf: "center" }, top: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", marginBottom: 15, gap: 9 }, back: { width: 39, height: 39, borderRadius: 12, backgroundColor: C.white, borderWidth: 1, borderColor: C.border, alignItems: "center", justifyContent: "center" }, topTitle: { flex: 1, color: C.ink, fontSize: 16, fontWeight: "900", textAlign: "right" }, exportButton: { flexDirection: "row-reverse", alignItems: "center", gap: 5, backgroundColor: C.teal, borderRadius: 11, paddingHorizontal: 11, paddingVertical: 10 }, exportText: { color: C.white, fontSize: 10, fontWeight: "900" }, filters: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, borderRadius: 16, padding: 14, marginBottom: 15 }, filterTitle: { color: C.ink, fontSize: 13, fontWeight: "900", textAlign: "right", marginBottom: 11 }, filterGrid: { flexDirection: "row-reverse", gap: 9 }, filterField: { flex: 1 }, label: { color: C.ink, fontSize: 10, fontWeight: "800", textAlign: "right", marginBottom: 5, marginTop: 8 }, input: { borderWidth: 1, borderColor: C.border, backgroundColor: C.paper, borderRadius: 10, height: 40, paddingHorizontal: 10, textAlign: "right", color: C.ink, fontSize: 12 }, chips: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 6, marginTop: 3 }, chip: { borderWidth: 1, borderColor: C.border, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 7, backgroundColor: C.white }, chipSelected: { backgroundColor: C.pale, borderColor: C.teal }, chipText: { color: C.muted, fontSize: 10, fontWeight: "700" }, chipTextSelected: { color: C.deep, fontWeight: "900" }, loadButton: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 7, backgroundColor: C.teal, borderRadius: 11, paddingVertical: 11, marginTop: 13 }, loadText: { color: C.white, fontSize: 11, fontWeight: "900" }, reportHeading: { backgroundColor: C.white, padding: 12, borderBottomWidth: 2, borderColor: C.teal, marginBottom: 7 }, reportDept: { color: C.teal, fontSize: 10, fontWeight: "900", textAlign: "right" }, reportDate: { color: C.ink, fontSize: 10, fontWeight: "800", textAlign: "left", marginTop: 4 }, reportTitle: { color: C.deep, fontSize: 19, fontWeight: "900", textAlign: "center", marginTop: 5 }, reportSubtitle: { color: C.muted, fontSize: 10, textAlign: "center", marginTop: 4 }, sectionTitle: { color: C.deep, fontSize: 13, fontWeight: "900", textAlign: "right", borderRightWidth: 3, borderColor: C.teal, paddingRight: 8, marginTop: 10, marginBottom: 6 }, table: { minWidth: 830, borderWidth: 1, borderColor: C.border, backgroundColor: C.white }, tableRow: { flexDirection: "row-reverse", minHeight: 39, borderBottomWidth: 1, borderColor: C.border, alignItems: "stretch" }, tableHeader: { backgroundColor: "#17445D", minHeight: 43 }, cell: { width: 118, textAlign: "center", textAlignVertical: "center", paddingHorizontal: 4, paddingVertical: 7, fontSize: 10, color: C.ink, borderLeftWidth: 1, borderColor: C.border }, headerCell: { color: C.white, fontWeight: "900", fontSize: 10, borderColor: "#4A697A" }, patientCell: { fontWeight: "900" }, tableTotal: { backgroundColor: "#EDF4F7", borderTopWidth: 2, borderTopColor: "#17445D" }, departmentSummary: { marginTop: 7 }, summaryTable: { borderWidth: 1, borderColor: C.border, backgroundColor: C.white }, summaryRow: { flexDirection: "row-reverse", minHeight: 38, borderBottomWidth: 1, borderColor: C.border }, summaryLabel: { width: "70%", color: C.ink, fontSize: 10, fontWeight: "800", textAlign: "right", textAlignVertical: "center", paddingHorizontal: 10, paddingVertical: 8, backgroundColor: "#FAFCFD" }, summaryValue: { flex: 1, color: C.ink, fontSize: 10, fontWeight: "800", textAlign: "left", textAlignVertical: "center", paddingHorizontal: 9, paddingVertical: 8 }, summaryFinal: { borderBottomWidth: 0 }, summaryFinalLabel: { color: C.white, backgroundColor: "#17445D" }, summaryFinalValue: { color: C.deep, backgroundColor: "#E6F0F3", fontSize: 11 }, footer: { color: C.muted, fontSize: 10, textAlign: "center", marginTop: 23 }, offline: { flexDirection: "row-reverse", alignItems: "center", gap: 7, backgroundColor: "#F8EFE5", padding: 10, borderRadius: 11 }, offlineText: { color: C.red, fontSize: 10 }, error: { color: C.red, fontSize: 11, textAlign: "center", marginVertical: 9 }, empty: { alignItems: "center", justifyContent: "center", padding: 25, gap: 9, backgroundColor: C.white, borderRadius: 15 }, title: { color: C.ink, fontSize: 15, fontWeight: "900", textAlign: "center" }, muted: { color: C.muted, fontSize: 11, textAlign: "center", lineHeight: 18 }, link: { color: C.teal, fontSize: 12, fontWeight: "900", marginTop: 10 },
});
