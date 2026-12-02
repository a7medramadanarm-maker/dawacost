import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { DawacostColors as C } from "@/constants/dawacost-theme";
import { formatMoney, formatNumber, type TreatmentSheet } from "@/lib/calculator";
import { createMonthlyReport, currentMonthKey, scopeMonthlyReport, shiftMonthKey, type MonthlyReport } from "@/lib/monthly-report";
type Props = {
    visible: boolean;
    sheets: TreatmentSheet[];
    onClose: () => void;
    onExportPdf: (report: MonthlyReport) => Promise<void>;
};
function matchesSearch(patientName: string, patientCode: string, query: string) {
    const needle = query.trim().toLocaleLowerCase();
    return !needle || patientName.toLocaleLowerCase().includes(needle) || patientCode.toLocaleLowerCase().includes(needle);
}
function CostLine({ daily, actual, forecast, forecastLabel }: {
    daily: number;
    actual: number;
    forecast: number;
    forecastLabel: string;
}) {
    return (<View style={styles.costLine}>
      <Text style={styles.costLineText}>{`اليومي ${formatMoney(daily)}`}</Text>
      <Text style={styles.costLineText}>{`فعلي ${formatMoney(actual)}`}</Text>
      <Text style={styles.costLineForecast}>{`${forecastLabel} ${formatMoney(forecast)}`}</Text>
    </View>);
}
export function MonthlyReportModal({ visible, sheets, onClose, onExportPdf }: Props) {
    const [monthKey, setMonthKey] = useState(currentMonthKey());
    const [query, setQuery] = useState("");
    const [expandedPatient, setExpandedPatient] = useState<string | null>(null);
    const [patientStatus, setPatientStatus] = useState<"current" | "departed">("current");
    const [departmentScope, setDepartmentScope] = useState("all");
    const [pdfBusy, setPdfBusy] = useState(false);
    const [message, setMessage] = useState("");
    const report = useMemo(() => createMonthlyReport(sheets, monthKey), [monthKey, sheets]);
    const sourcePatients = patientStatus === "current" ? report.currentPatients : report.departedPatients;
    const visiblePatients = sourcePatients.filter((patient) => matchesSearch(patient.patientName, patient.patientCode, query));
    const scopedReport = scopeMonthlyReport(report, visiblePatients, departmentScope);
    const currentMonth = currentMonthKey();
    const isPastMonth = monthKey < currentMonth;
    const isFutureMonth = monthKey > currentMonth;
    const actualLabel = report.isCurrentMonth || isFutureMonth ? "المصروف الفعلي حتى اليوم" : "المصروف الفعلي للشهر";
    const forecastLabel = report.isCurrentMonth
        ? "التوقع الإجمالي حتى نهاية الشهر (يشمل الفعلي)"
        : isPastMonth ? "الإجمالي النهائي للشهر" : "التوقع الإجمالي للشهر";
    const forecastDaysLabel = isPastMonth ? "نهائي" : "متوقع";
    const createPdf = async () => {
        if (pdfBusy)
            return;
        setMessage("");
        setPdfBusy(true);
        try {
            await onExportPdf(scopedReport);
            setMessage("تم إعداد التقرير؛ أكمل الطباعة أو الحفظ من النافذة التي ظهرت.");
        }
        catch {
            setMessage("تعذر إعداد التقرير الآن. حاول مرة أخرى.");
        }
        finally {
            setPdfBusy(false);
        }
    };
    return (<Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.panel}>
          <View style={styles.header}>
            <Pressable onPress={onClose} style={styles.closeButton} accessibilityRole="button" accessibilityLabel="إغلاق التقرير الشهري">
              <Ionicons name="close" size={21} color={C.ink}/>
            </Pressable>
            <View style={styles.headerText}>
              <Text style={styles.title}>التقرير المالي الشهري</Text>
              <Text style={styles.subtitle}>ملخص هرمي: الأقسام ← الأجنحة ← تفاصيل المرضى</Text>
            </View>
            <View style={styles.headerIcon}><Ionicons name="stats-chart-outline" size={19} color={C.teal}/></View>
          </View>

          <View style={styles.monthSelector}>
            <Pressable onPress={() => { setMonthKey((current) => shiftMonthKey(current, 1)); setMessage(""); }} accessibilityRole="button" accessibilityLabel="الشهر التالي" style={styles.monthArrow}>
              <Ionicons name="chevron-back" size={19} color={C.teal}/>
            </Pressable>
            <View style={styles.monthLabelWrap}>
              <Text style={styles.monthCaption}>الشهر المحدد</Text>
              <Text style={styles.monthLabel}>{report.monthLabel}</Text>
            </View>
            <Pressable onPress={() => { setMonthKey((current) => shiftMonthKey(current, -1)); setMessage(""); }} accessibilityRole="button" accessibilityLabel="الشهر السابق" style={styles.monthArrow}>
              <Ionicons name="chevron-forward" size={19} color={C.teal}/>
            </Pressable>
          </View>

          <View style={styles.metrics}>
            <View style={[styles.metricCard, styles.dailyMetric]}>
              <Text style={styles.metricLabel}>تكلفة اليوم لجميع المرضى</Text>
              <Text style={styles.metricValue}>{formatMoney(scopedReport.totalDailyCost)}</Text>
              <Text style={styles.metricHint}>بحسب أحدث ورقة لكل مريض</Text>
            </View>
            <View style={[styles.metricCard, styles.monthMetric]}>
              <Text style={styles.metricLabel}>{actualLabel}</Text>
              <Text style={styles.monthMetricValue}>{formatMoney(scopedReport.totalMonthCost)}</Text>
              <Text style={styles.metricHint}>{`${formatNumber(scopedReport.totalVisitDays)} يوم إقامة فعلي`}</Text>
            </View>
          </View>
          <View style={[styles.metricCard, styles.forecastMetric]}>
            <Text style={styles.metricLabel}>{forecastLabel}</Text>
            <Text style={styles.forecastValue}>{formatMoney(scopedReport.totalForecastMonthCost)}</Text>
            <Text style={styles.metricHint}>{`${formatNumber(scopedReport.totalForecastVisitDays)} يوم إقامة حتى نهاية الشهر`}</Text>
          </View>

          <View style={styles.scopeRow}>
            {([["current", "كشف المقيمين"], ["departed", "كشف المغادرين"]] as const).map(([value, label]) => <Pressable key={value} onPress={() => setPatientStatus(value)} style={[styles.scopeButton, patientStatus === value && styles.scopeButtonSelected]}><Text style={[styles.scopeText, patientStatus === value && styles.scopeTextSelected]}>{label} ({value === "current" ? report.currentPatients.length : report.departedPatients.length})</Text></Pressable>)}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scopeRow}>
            <Pressable onPress={() => setDepartmentScope("all")} style={[styles.scopeButton, departmentScope === "all" && styles.scopeButtonSelected]}><Text style={[styles.scopeText, departmentScope === "all" && styles.scopeTextSelected]}>كل المستشفى</Text></Pressable>
            {report.departments.map((department) => <Pressable key={department.key} onPress={() => setDepartmentScope(department.name)} style={[styles.scopeButton, departmentScope === department.name && styles.scopeButtonSelected]}><Text style={[styles.scopeText, departmentScope === department.name && styles.scopeTextSelected]}>{department.name}</Text></Pressable>)}
          </ScrollView>
          <View style={styles.actionsRow}>
            <View style={styles.searchBox}>
              <Ionicons name="search-outline" size={17} color={C.muted}/>
              <TextInput value={query} onChangeText={setQuery} placeholder="ابحث باسم المريض أو الكود" placeholderTextColor="#9AA9A5" style={styles.searchInput} textAlign="right" autoCapitalize="none" accessibilityLabel="البحث في التقرير الشهري"/>
            </View>
            <Pressable onPress={createPdf} disabled={pdfBusy || scopedReport.patients.length === 0} accessibilityRole="button" style={({ pressed }) => [styles.pdfButton, (pressed || pdfBusy) && styles.pressed, (pdfBusy || scopedReport.patients.length === 0) && styles.disabled]}>
              {pdfBusy ? <ActivityIndicator size="small" color={C.white}/> : <Ionicons name="print-outline" size={17} color={C.white}/>}
              <Text style={styles.pdfButtonText}>{pdfBusy ? "جارٍ التجهيز" : "طباعة / PDF"}</Text>
            </Pressable>
          </View>

          {report.invalidVisitCount > 0 ? (<View style={styles.warning}>
              <Ionicons name="warning-outline" size={17} color={C.red}/>
              <Text style={styles.warningText}>{`${report.invalidVisitCount} ورقة بتواريخ غير صالحة؛ استُبعدت من إجمالي الشهر.`}</Text>
            </View>) : null}
          {message ? <Text style={styles.message}>{message}</Text> : null}

          {sourcePatients.length === 0 ? (<View style={styles.empty}>
              <Ionicons name="people-outline" size={26} color={C.teal}/>
              <Text style={styles.emptyTitle}>لا توجد بيانات مرضى محفوظة</Text>
              <Text style={styles.emptyText}>احفظ أوراق المرضى أولًا لتجميعها في التقرير.</Text>
            </View>) : scopedReport.patients.length === 0 ? (<View style={styles.emptySearch}><Text style={styles.emptyText}>{visiblePatients.length === 0 ? "لا يوجد مريض بهذا الاسم أو الكود." : "لا توجد إقامة ضمن القسم المحدد لهذه الفئة في الشهر المختار."}</Text></View>) : (<ScrollView style={styles.list} contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
              <View style={styles.hierarchySection}>
                <View style={styles.sectionHeading}>
                  <Ionicons name="git-branch-outline" size={16} color={C.teal}/>
                  <Text style={styles.sectionTitle}>الإجماليات حسب القسم والجناح</Text>
                </View>
                {scopedReport.departments.length === 0 ? (<Text style={styles.emptyText}>لا توجد زيارات متداخلة مع الشهر المحدد.</Text>) : scopedReport.departments.map((department) => (<View key={department.key} style={styles.departmentCard}>
                    <View style={styles.departmentHeading}>
                      <View style={styles.expandIcon}><Ionicons name="business-outline" size={15} color={C.teal}/></View>
                      <View style={styles.departmentHeadingText}>
                        <Text style={styles.departmentName}>{`القسم: ${department.name}`}</Text>
                        <Text style={styles.departmentMeta}>{`${formatNumber(department.monthlyPatientCount)} مريض · ${formatNumber(department.visitCount)} زيارة · ${formatNumber(department.actualStayDays)} يوم فعلي`}</Text>
                      </View>
                    </View>
                    <CostLine daily={department.dailyCost} actual={department.actualCost} forecast={department.forecastCost} forecastLabel={forecastLabel}/>
                    {department.wards.map((ward) => (<View key={ward.key} style={styles.wardCard}>
                        <Text style={styles.wardName}>{`الجناح: ${ward.name}`}</Text>
                        <Text style={styles.wardMeta}>{`${formatNumber(ward.monthlyPatientCount)} مريض · ${formatNumber(ward.visitCount)} زيارة · ${formatNumber(ward.actualStayDays)} يوم فعلي`}</Text>
                        <CostLine daily={ward.dailyCost} actual={ward.actualCost} forecast={ward.forecastCost} forecastLabel={forecastLabel}/>
                      </View>))}
                  </View>))}
              </View>

              <View style={styles.patientSection}>
                <View style={styles.sectionHeading}>
                  <Ionicons name="people-outline" size={16} color={C.teal}/>
                  <Text style={styles.sectionTitle}>المرضى والزيارات</Text>
                </View>
                {scopedReport.patients.map((patient) => {
                const expanded = expandedPatient === patient.key;
                return (<View key={patient.key} style={styles.patientCard}>
                      <Pressable onPress={() => setExpandedPatient(expanded ? null : patient.key)} accessibilityRole="button" accessibilityState={{ expanded }} style={({ pressed }) => [styles.patientSummary, pressed && styles.pressed]}>
                        <View style={styles.expandIcon}><Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={17} color={C.teal}/></View>
                        <View style={styles.patientText}>
                          <Text style={styles.patientName} numberOfLines={1}>{patient.patientName || "مريض دون اسم"}</Text>
                          <Text style={styles.patientCode}>{`كود: ${patient.patientCode || "—"} · ${departmentScope === "all" ? `${patient.latestDepartment} / ${patient.latestWard}` : `القسم المحدد: ${departmentScope}`}`}</Text>
                          <Text style={styles.patientCode}>{`${formatNumber(patient.monthDays)} يوم فعلي في الشهر · ${formatNumber(patient.forecastMonthDays)} يوم ${forecastDaysLabel}`}</Text>
                        </View>
                        <View style={styles.patientAmounts}>
                          <Text style={styles.monthAmount}>{formatMoney(patient.monthCost)}</Text>
                          <Text style={styles.dailyAmount}>فعلي في الشهر</Text>
                          <Text style={styles.dailyAmount}>{`يوميًا ${formatMoney(patient.latestDailyCost)}`}</Text>
                        </View>
                      </Pressable>

                      {expanded ? (<View style={styles.visits}>
                          <View style={styles.patientTotals}>
                            <Text style={styles.patientTotalText}>{`فعلي: ${formatMoney(patient.monthCost)}`}</Text>
                            <Text style={styles.patientForecast}>{`${forecastLabel}: ${formatMoney(patient.forecastMonthCost)}`}</Text>
                          </View>
                          <Text style={styles.visitSectionTitle}>{`تفاصيل الزيارات في ${report.monthLabel}`}</Text>
                          {patient.visits.length === 0 ? (<Text style={styles.noVisit}>لا توجد إقامة متداخلة مع هذا الشهر. تكلفة اليوم أعلاه من أحدث ورقة محفوظة.</Text>) : patient.visits.map((visit) => (<View key={visit.sheetId} style={styles.visitCard}>
                              <View style={styles.visitHeader}>
                                <Text style={styles.visitDates}>{`${visit.startDate} — ${visit.isOngoing ? "مستمرة" : visit.endDate}`}</Text>
                              <Text style={styles.visitDays}>{`${formatNumber(visit.stayDaysInMonth)} فعلي / ${formatNumber(visit.forecastStayDaysInMonth)} ${forecastDaysLabel} · يوم`}</Text>
                              </View>
                              <Text style={styles.locationText}>{departmentScope === "all" ? `${visit.department} / ${visit.ward}` : `القسم المحدد: ${departmentScope}`}</Text>
                              {visit.locationChanges.length ? (<Text style={styles.locationText}>{`انتقالات: ${visit.locationChanges.map((change) => `${change.effectiveDate} ${change.department} / ${change.ward}`).join(" ← ")}`}</Text>) : null}
                              {visit.locationBreakdown.length > 1 || (departmentScope !== "all" && visit.locationBreakdown.length === 1) ? (<View style={styles.locationBreakdown}>
                                  <Text style={styles.locationBreakdownTitle}>تفصيل تكلفة الزيارة حسب الموقع</Text>
                                  {visit.locationBreakdown.map((location) => (<View key={`${visit.sheetId}-${location.department}-${location.ward}`} style={styles.locationBreakdownRow}>
                                      <Text style={styles.locationBreakdownName}>{`${location.department} / ${location.ward}`}</Text>
                                      <Text style={styles.locationBreakdownTotals}>{`${formatNumber(location.actualStayDays)} يوم فعلي (${formatMoney(location.actualCost)}، خدمة ${formatMoney(location.actualServiceFee)}) / ${formatNumber(location.forecastStayDays)} يوم ${forecastDaysLabel} (${formatMoney(location.forecastCost)}، خدمة ${formatMoney(location.forecastServiceFee)})`}</Text>
                                    </View>))}
                                </View>) : null}
                              <View style={styles.visitTotals}>
                                <Text style={styles.visitTotalText}>{`${departmentScope === "all" ? "اليومي" : "اليومي للزيارة كاملة"}: ${formatMoney(visit.dailyCost)}`}</Text>
                                {visit.serviceRatePercent > 0 ? <Text style={styles.visitTotalText}>{`رسم الخدمة (${formatNumber(visit.serviceRatePercent)}%): ${formatMoney(visit.serviceFeeInMonth)} فعلي / ${formatMoney(visit.forecastServiceFeeInMonth)} متوقع`}</Text> : null}
                                <Text style={styles.visitTotalText}>{`فعلي: ${formatMoney(visit.monthCost)}`}</Text>
                                <Text style={styles.visitTotalStrong}>{`${forecastLabel}: ${formatMoney(visit.forecastMonthCost)}`}</Text>
                              </View>
                              {visit.medications.length ? (<View style={styles.medicineList}>
                                  {visit.medications.map((medicine, index) => (<Text key={`${visit.sheetId}-${index}`} style={styles.medicineLine}>
                                      {departmentScope === "all" ? `${medicine.name}: ${formatNumber(medicine.daysInMonth)} يوم فعلي (${formatMoney(medicine.monthCost)}) / ${formatNumber(medicine.forecastDaysInMonth)} متوقع (${formatMoney(medicine.forecastMonthCost)})` : `${medicine.name} (تفاصيل الزيارة كاملة؛ دون توزيع دوائي حسب القسم)`}
                                    </Text>))}
                                </View>) : <Text style={styles.noVisit}>لا توجد أدوية مسجلة لهذه الزيارة.</Text>}
                            </View>))}
                        </View>) : null}
                    </View>);
            })}
              </View>
            </ScrollView>)}

          <View style={styles.footerTotals}>
            <View style={styles.footerTotalRow}>
              <Text style={styles.footerLabel}>مجموع التكلفة اليومية لجميع المرضى</Text>
              <Text style={styles.footerDaily}>{formatMoney(scopedReport.totalDailyCost)}</Text>
            </View>
            <View style={styles.footerTotalRow}>
              <Text style={styles.footerLabel}>{actualLabel}</Text>
              <Text style={styles.footerMonthValue}>{formatMoney(scopedReport.totalMonthCost)}</Text>
            </View>
            <View style={styles.footerTotalRow}>
              <Text style={styles.footerMonthLabel}>{forecastLabel}</Text>
              <Text style={styles.footerForecastValue}>{formatMoney(scopedReport.totalForecastMonthCost)}</Text>
            </View>
          </View>
          <Text style={styles.privateNote}>التوقع الإجمالي حتى نهاية الشهر يشمل المصروف الفعلي حتى اليوم ويضيف المتبقي المتوقع للزيارات المستمرة، مع احتساب فترات الأدوية والتنقلات.</Text>
        </View>
      </View>
    </Modal>);
}
const styles = StyleSheet.create({
    backdrop: { flex: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: 12, paddingVertical: 18, backgroundColor: "rgba(17,41,38,0.46)" },
    panel: { width: "100%", maxWidth: 600, maxHeight: "94%", flex: 1, backgroundColor: C.paper, borderRadius: 18, padding: 16, gap: 12 },
    header: { flexDirection: "row-reverse", alignItems: "center", gap: 9, paddingBottom: 9, borderBottomWidth: 1, borderBottomColor: C.border },
    closeButton: { width: 36, height: 36, borderRadius: 12, backgroundColor: C.white, borderWidth: 1, borderColor: C.border, alignItems: "center", justifyContent: "center" },
    headerText: { flex: 1, alignItems: "flex-end" },
    title: { color: C.ink, fontSize: 15, fontWeight: "900", textAlign: "right" },
    subtitle: { color: C.muted, fontSize: 12, textAlign: "right", marginTop: 3 },
    headerIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: C.pale, alignItems: "center", justifyContent: "center" },
    monthSelector: { minHeight: 53, borderRadius: 15, borderWidth: 1, borderColor: C.border, backgroundColor: C.white, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 8 },
    monthArrow: { width: 36, height: 36, borderRadius: 11, backgroundColor: C.pale, alignItems: "center", justifyContent: "center" },
    monthLabelWrap: { alignItems: "center", gap: 2 },
    monthCaption: { color: C.muted, fontSize: 12 },
    monthLabel: { color: C.ink, fontSize: 13, fontWeight: "900" },
    metrics: { flexDirection: "row-reverse", gap: 8 },
    metricCard: { flex: 1, minHeight: 69, borderRadius: 15, paddingHorizontal: 10, paddingVertical: 8, borderWidth: 1 },
    dailyMetric: { backgroundColor: C.white, borderColor: C.border },
    monthMetric: { backgroundColor: C.pale, borderColor: C.border },
    forecastMetric: { flex: 0, minHeight: 58, backgroundColor: "#F0F5E7", borderColor: "#D6E5C4" },
    metricLabel: { color: C.muted, fontSize: 13, textAlign: "right" },
    metricValue: { color: C.ink, fontSize: 13, fontWeight: "600", fontVariant: ["tabular-nums"], textAlign: "right", marginTop: 4 },
    monthMetricValue: { color: C.teal, fontSize: 13, fontWeight: "600", fontVariant: ["tabular-nums"], textAlign: "right", marginTop: 4 },
    forecastValue: { color: C.teal, fontSize: 14, fontWeight: "600", fontVariant: ["tabular-nums"], textAlign: "right", marginTop: 3 },
    metricHint: { color: C.muted, fontSize: 12, textAlign: "right", marginTop: 3 },
    scopeRow: { flexDirection: "row-reverse", alignItems: "center", gap: 6, paddingVertical: 2 },
    scopeButton: { borderRadius: 10, borderWidth: 1, borderColor: C.border, backgroundColor: C.white, paddingHorizontal: 10, paddingVertical: 7 },
    scopeButtonSelected: { backgroundColor: C.teal, borderColor: C.teal },
    scopeText: { color: C.ink, fontSize: 13, fontWeight: "700" },
    scopeTextSelected: { color: C.white },
    actionsRow: { flexDirection: "row-reverse", alignItems: "center", gap: 7 },
    searchBox: { flex: 1, minHeight: 41, borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.white, flexDirection: "row-reverse", alignItems: "center", gap: 7, paddingHorizontal: 9 },
    searchInput: { flex: 1, minHeight: 39, color: C.ink, fontSize: 12, textAlign: "right" },
    pdfButton: { minHeight: 41, borderRadius: 12, backgroundColor: C.teal, flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 5, paddingHorizontal: 10 },
    pdfButtonText: { color: C.white, fontSize: 12, fontWeight: "900" },
    disabled: { opacity: 0.55 },
    warning: { minHeight: 34, borderRadius: 11, backgroundColor: "#FFF4EE", borderWidth: 1, borderColor: "#F1D1C6", flexDirection: "row-reverse", alignItems: "center", gap: 7, paddingHorizontal: 9, paddingVertical: 5 },
    warningText: { flex: 1, color: C.red, fontSize: 13, textAlign: "right", lineHeight: 13 },
    message: { color: C.teal, fontSize: 12, fontWeight: "700", textAlign: "center" },
    list: { flex: 1, flexShrink: 1, minHeight: 65 },
    listContent: { gap: 11, paddingVertical: 2, paddingBottom: 5 },
    hierarchySection: { gap: 7 },
    patientSection: { gap: 7 },
    sectionHeading: { flexDirection: "row-reverse", alignItems: "center", gap: 6, paddingHorizontal: 2 },
    sectionTitle: { color: C.ink, fontSize: 12, fontWeight: "900", textAlign: "right" },
    departmentCard: { padding: 9, borderRadius: 12, backgroundColor: C.pale, borderWidth: 1, borderColor: C.border, gap: 5 },
    departmentHeading: { flexDirection: "row-reverse", alignItems: "center", gap: 7 },
    departmentHeadingText: { flex: 1, alignItems: "flex-end" },
    departmentName: { color: C.ink, fontSize: 12, fontWeight: "900", textAlign: "right" },
    departmentMeta: { color: C.muted, fontSize: 12, textAlign: "right", marginTop: 2 },
    wardCard: { marginTop: 3, marginRight: 12, padding: 8, borderRadius: 10, backgroundColor: C.white, borderWidth: 1, borderColor: C.border, gap: 3 },
    wardName: { color: C.teal, fontSize: 12, fontWeight: "900", textAlign: "right" },
    wardMeta: { color: C.muted, fontSize: 12, textAlign: "right" },
    costLine: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 4, justifyContent: "flex-start" },
    costLineText: { color: C.muted, fontSize: 12, textAlign: "right" },
    costLineForecast: { color: C.teal, fontSize: 12, fontWeight: "800", textAlign: "right" },
    patientCard: { borderRadius: 14, backgroundColor: C.white, borderWidth: 1, borderColor: C.border, overflow: "hidden" },
    patientSummary: { minHeight: 62, flexDirection: "row-reverse", alignItems: "center", gap: 8, paddingHorizontal: 9, paddingVertical: 8 },
    expandIcon: { width: 27, height: 27, borderRadius: 9, backgroundColor: C.pale, alignItems: "center", justifyContent: "center" },
    patientText: { flex: 1, alignItems: "flex-end", minWidth: 0 },
    patientName: { color: C.ink, fontSize: 13, fontWeight: "900", textAlign: "right" },
    patientCode: { color: C.muted, fontSize: 13, textAlign: "right", marginTop: 3 },
    patientAmounts: { alignItems: "flex-end", minWidth: 89 },
    monthAmount: { color: C.teal, fontSize: 12, fontWeight: "600", fontVariant: ["tabular-nums"], textAlign: "right" },
    dailyAmount: { color: C.muted, fontSize: 12, textAlign: "right", marginTop: 2 },
    visits: { padding: 9, borderTopWidth: 1, borderTopColor: C.border, backgroundColor: C.soft, gap: 7 },
    patientTotals: { flexDirection: "row-reverse", flexWrap: "wrap", justifyContent: "space-between", gap: 6 },
    patientTotalText: { color: C.ink, fontSize: 13, fontWeight: "800" },
    patientForecast: { color: C.teal, fontSize: 13, fontWeight: "900" },
    visitSectionTitle: { color: C.ink, fontSize: 12, fontWeight: "900", textAlign: "right" },
    noVisit: { color: C.muted, fontSize: 13, textAlign: "right", lineHeight: 14 },
    visitCard: { padding: 8, backgroundColor: C.white, borderRadius: 11, borderWidth: 1, borderColor: C.border, gap: 5 },
    visitHeader: { flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center", gap: 8 },
    visitDates: { color: C.ink, fontSize: 13, fontWeight: "800", textAlign: "right", flexShrink: 1 },
    visitDays: { color: C.teal, fontSize: 12, fontWeight: "800", textAlign: "left", flexShrink: 1 },
    locationText: { color: C.muted, fontSize: 12, textAlign: "right", lineHeight: 12 },
    locationBreakdown: { gap: 4, padding: 7, borderRadius: 9, backgroundColor: C.soft, borderWidth: 1, borderColor: C.border },
    locationBreakdownTitle: { color: C.ink, fontSize: 13, fontWeight: "900", textAlign: "right" },
    locationBreakdownRow: { gap: 2, paddingVertical: 3, borderBottomWidth: 1, borderBottomColor: C.border },
    locationBreakdownName: { color: C.teal, fontSize: 13, fontWeight: "800", textAlign: "right" },
    locationBreakdownTotals: { color: C.muted, fontSize: 12, textAlign: "right", lineHeight: 12 },
    visitTotals: { flexDirection: "row-reverse", flexWrap: "wrap", justifyContent: "space-between", gap: 5 },
    visitTotalText: { color: C.muted, fontSize: 12, textAlign: "right" },
    visitTotalStrong: { color: C.teal, fontSize: 12, fontWeight: "900", textAlign: "right" },
    medicineList: { paddingTop: 4, borderTopWidth: 1, borderTopColor: C.border, gap: 3 },
    medicineLine: { color: C.muted, fontSize: 12, textAlign: "right", lineHeight: 12 },
    empty: { minHeight: 95, alignItems: "center", justifyContent: "center", gap: 8 },
    emptySearch: { minHeight: 50, alignItems: "center", justifyContent: "center" },
    emptyTitle: { color: C.ink, fontSize: 12, fontWeight: "900" },
    emptyText: { color: C.muted, fontSize: 12, textAlign: "center", lineHeight: 15 },
    footerTotals: { borderRadius: 15, backgroundColor: C.ink, paddingHorizontal: 12, paddingVertical: 8, gap: 5 },
    footerTotalRow: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: 8 },
    footerLabel: { color: "#D2E2DC", fontSize: 13, textAlign: "right" },
    footerDaily: { color: C.white, fontSize: 12, fontWeight: "600", fontVariant: ["tabular-nums"], textAlign: "left" },
    footerMonthLabel: { color: C.lime, fontSize: 12, fontWeight: "900", textAlign: "right" },
    footerMonthValue: { color: C.white, fontSize: 12, fontWeight: "600", fontVariant: ["tabular-nums"], textAlign: "left" },
    footerForecastValue: { color: C.lime, fontSize: 12, fontWeight: "600", fontVariant: ["tabular-nums"], textAlign: "left" },
    privateNote: { color: C.muted, fontSize: 12, textAlign: "center", lineHeight: 11 },
    pressed: { opacity: 0.78 },
});
