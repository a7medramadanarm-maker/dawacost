import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { DawacostColors as C } from "@/constants/dawacost-theme";
import type { TreatmentSheet } from "@/lib/calculator";
import { calculateTreatmentSheetTotals, formatMoney } from "@/lib/calculator";
import { getPatientDirectory, searchPatientDirectory } from "@/lib/patient-directory";
type Props = {
    visible: boolean;
    sheets: TreatmentSheet[];
    onClose: () => void;
    onMonthlyReport: () => void;
    onOpen: (sheet: TreatmentSheet) => void;
    onDelete: (sheet: TreatmentSheet) => void;
};
function treatmentCountLabel(count: number) {
    if (count === 1)
        return "ورقة علاج واحدة";
    if (count === 2)
        return "ورقتا علاج";
    return `${count} أوراق علاج`;
}
export function SavedSheetsModal({ visible, sheets, onClose, onMonthlyReport, onOpen, onDelete }: Props) {
    const [query, setQuery] = useState("");
    const patients = useMemo(() => searchPatientDirectory(getPatientDirectory(sheets), query), [query, sheets]);
    return (<Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.panel}>
          <View style={styles.header}>
            <Pressable onPress={onClose} style={styles.closeButton} accessibilityRole="button" accessibilityLabel="إغلاق دليل المرضى">
              <Ionicons name="close" size={21} color={C.ink}/>
            </Pressable>
            <View style={styles.headerText}>
              <Text style={styles.title}>دليل المرضى</Text>
              <Text style={styles.subtitle}>ابحث بالاسم أو الكود، وافتح العلاج لتعديله</Text>
            </View>
            <View style={styles.headerIcon}><Ionicons name="people-outline" size={19} color={C.teal}/></View>
          </View>

          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={18} color={C.muted}/>
            <TextInput value={query} onChangeText={setQuery} placeholder="اسم المريض أو كوده" placeholderTextColor="#9AA9A5" style={styles.searchInput} textAlign="right" autoCapitalize="none" accessibilityLabel="البحث عن مريض بالاسم أو الكود"/>
            {query ? (<Pressable onPress={() => setQuery("")} accessibilityRole="button" accessibilityLabel="مسح البحث" style={styles.clearSearch}>
                <Ionicons name="close-circle" size={18} color={C.muted}/>
              </Pressable>) : null}
          </View>

          <Pressable onPress={onMonthlyReport} accessibilityRole="button" style={({ pressed }) => [styles.monthlyReportButton, pressed && styles.pressed]}>
            <Ionicons name="stats-chart-outline" size={17} color={C.white}/>
            <Text style={styles.monthlyReportButtonText}>تقرير مالي شهري لجميع المرضى</Text>
            <Ionicons name="chevron-back" size={16} color={C.white}/>
          </Pressable>

          {sheets.length === 0 ? (<View style={styles.empty}>
              <View style={styles.emptyIcon}><Ionicons name="people-outline" size={26} color={C.teal}/></View>
              <Text style={styles.emptyTitle}>دليل المرضى فارغ</Text>
              <Text style={styles.emptyText}>أدخل اسم المريض وكوده وأضف العلاج، ثم احفظ الورقة لتظهر هنا.</Text>
            </View>) : patients.length === 0 ? (<View style={styles.emptySearch}>
              <Ionicons name="search-outline" size={22} color={C.muted}/>
              <Text style={styles.emptyText}>لا يوجد مريض بهذا الاسم أو الكود.</Text>
            </View>) : (<ScrollView style={styles.list} contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
              {patients.map((patient) => (<View key={patient.key} style={styles.patientGroup}>
                  <View style={styles.patientHeader}>
                    <View style={styles.patientIcon}><Ionicons name="person-outline" size={16} color={C.teal}/></View>
                    <View style={styles.patientInfo}>
                      <Text style={styles.patientName} numberOfLines={1}>{patient.patientName || "مريض دون اسم"}</Text>
                      <Text style={styles.patientMeta}>{`كود المريض: ${patient.patientCode || "—"} · ${treatmentCountLabel(patient.sheets.length)}`}</Text>
                    </View>
                  </View>
                  {patient.sheets.map((sheet) => {
                    const totals = calculateTreatmentSheetTotals(sheet);
                    const effectiveEndDate = totals.effectiveEndDate;
                    const validTotals = totals.valid;
                    const total = sheet.totalMode === "day" ? totals.dailyTotal : totals.periodTotal;
                    const savedDate = sheet.updatedAt ? new Date(sheet.updatedAt).toLocaleDateString("ar-EG", { day: "numeric", month: "short", year: "numeric" }) : "";
                    const names = sheet.medications.slice(0, 2).map((medication) => medication.name).join("، ");
                    const remaining = Math.max(0, sheet.medications.length - 2);
                    const range = `${sheet.startDate || "—"} إلى ${sheet.isOngoing ? `مستمرة حتى ${effectiveEndDate}` : sheet.endDate || "—"}`;
                    return (<View key={sheet.id} style={styles.treatmentCard}>
                        <Pressable onPress={() => onOpen(sheet)} accessibilityRole="button" accessibilityLabel={`تعديل العلاج للمريض ${sheet.patientName}، ${range}`} style={({ pressed }) => [styles.openTreatment, pressed && styles.pressed]}>
                          <View style={styles.arrow}><Ionicons name="create-outline" size={16} color={C.teal}/></View>
                          <View style={styles.treatmentInfo}>
                            <Text style={styles.treatmentTitle}>{`العلاج: ${range}`}</Text>
                            <Text style={styles.medicationNames} numberOfLines={1}>
                              {sheet.medications.length ? `${names}${remaining ? ` و+${remaining}` : ""}` : "لا توجد أدوية"}
                            </Text>
                            <Text style={styles.treatmentMeta} numberOfLines={1}>
                              {`عدد الأدوية: ${sheet.medications.length}${savedDate ? ` · آخر حفظ: ${savedDate}` : ""}`}
                            </Text>
                            <Text style={styles.editLabel}>فتح وتعديل العلاج</Text>
                          </View>
                          <View style={styles.totalBlock}>
                            <Text style={styles.totalLabel}>{sheet.totalMode === "day" ? "يوم شامل الخدمة" : validTotals ? "الفترة شامل الخدمة" : "راجع التواريخ"}</Text>
                            <Text style={styles.totalValue}>{sheet.totalMode === "period" && !validTotals ? "—" : formatMoney(total)}</Text>
                          </View>
                        </Pressable>
                        <Pressable onPress={() => onDelete(sheet)} accessibilityRole="button" accessibilityLabel={`حذف ورقة علاج ${sheet.patientName}`} style={styles.deleteButton}>
                          <Ionicons name="trash-outline" size={17} color={C.red}/>
                        </Pressable>
                      </View>);
                })}
                </View>))}
            </ScrollView>)}

          <Pressable onPress={onClose} accessibilityRole="button" style={styles.doneButton}>
            <Text style={styles.doneText}>تم</Text>
          </Pressable>
          <Text style={styles.privateNote}>بيانات المرضى والعلاجات محفوظة محليًا على هذا الجهاز فقط.</Text>
        </View>
      </View>
    </Modal>);
}
const styles = StyleSheet.create({
    backdrop: { flex: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: 16, paddingVertical: 28, backgroundColor: "rgba(17,41,38,0.42)" },
    panel: { width: "100%", maxWidth: 540, maxHeight: "88%", backgroundColor: C.paper, borderRadius: 18, padding: 16, gap: 12 },
    header: { flexDirection: "row-reverse", alignItems: "center", gap: 10, paddingBottom: 11, borderBottomWidth: 1, borderBottomColor: C.border },
    closeButton: { width: 38, height: 38, borderRadius: 13, backgroundColor: C.white, borderWidth: 1, borderColor: C.border, alignItems: "center", justifyContent: "center" },
    headerText: { flex: 1, alignItems: "flex-end" },
    title: { color: C.ink, fontSize: 16, fontWeight: "900", textAlign: "right" },
    subtitle: { color: C.muted, fontSize: 12, marginTop: 3, textAlign: "right" },
    headerIcon: { width: 38, height: 38, borderRadius: 13, backgroundColor: C.pale, alignItems: "center", justifyContent: "center" },
    searchBox: { minHeight: 45, borderRadius: 13, borderWidth: 1, borderColor: C.border, backgroundColor: C.white, flexDirection: "row-reverse", alignItems: "center", gap: 8, paddingHorizontal: 11 },
    searchInput: { flex: 1, minHeight: 42, color: C.ink, fontSize: 12, textAlign: "right" },
    clearSearch: { padding: 3 },
    monthlyReportButton: { minHeight: 42, borderRadius: 13, backgroundColor: C.teal, flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12 },
    monthlyReportButtonText: { color: C.white, fontSize: 13, fontWeight: "900" },
    list: { flexGrow: 0, flexShrink: 1 },
    listContent: { gap: 11, paddingVertical: 3 },
    patientGroup: { padding: 9, borderRadius: 17, backgroundColor: C.soft, borderWidth: 1, borderColor: C.border, gap: 8 },
    patientHeader: { minHeight: 38, flexDirection: "row-reverse", alignItems: "center", gap: 8, paddingHorizontal: 2 },
    patientIcon: { width: 30, height: 30, borderRadius: 10, backgroundColor: C.pale, alignItems: "center", justifyContent: "center" },
    patientInfo: { flex: 1, alignItems: "flex-end", minWidth: 0, gap: 2 },
    patientName: { color: C.ink, fontSize: 13, fontWeight: "900", textAlign: "right" },
    patientMeta: { color: C.muted, fontSize: 12, textAlign: "right" },
    treatmentCard: { flexDirection: "row-reverse", alignItems: "stretch", backgroundColor: C.white, borderRadius: 14, borderWidth: 1, borderColor: C.border, overflow: "hidden" },
    openTreatment: { flex: 1, minHeight: 86, paddingHorizontal: 9, paddingVertical: 9, flexDirection: "row-reverse", alignItems: "center", gap: 8 },
    arrow: { width: 29, height: 29, borderRadius: 10, backgroundColor: C.pale, alignItems: "center", justifyContent: "center" },
    treatmentInfo: { flex: 1, alignItems: "flex-end", minWidth: 0 },
    treatmentTitle: { color: C.ink, fontSize: 12, fontWeight: "900", textAlign: "right" },
    medicationNames: { color: C.muted, fontSize: 12, textAlign: "right", marginTop: 3 },
    treatmentMeta: { color: C.muted, fontSize: 13, textAlign: "right", marginTop: 3 },
    editLabel: { color: C.teal, fontSize: 12, fontWeight: "800", textAlign: "right", marginTop: 4 },
    totalBlock: { alignItems: "flex-end", minWidth: 68 },
    totalLabel: { color: C.muted, fontSize: 13, textAlign: "right" },
    totalValue: { color: C.teal, fontSize: 12, fontWeight: "600", fontVariant: ["tabular-nums"], textAlign: "right", marginTop: 4 },
    deleteButton: { width: 39, borderLeftWidth: 1, borderLeftColor: C.border, alignItems: "center", justifyContent: "center", backgroundColor: "#FDF9F7" },
    empty: { alignItems: "center", gap: 9, paddingHorizontal: 18, paddingVertical: 25 },
    emptyIcon: { width: 54, height: 54, borderRadius: 18, backgroundColor: C.pale, alignItems: "center", justifyContent: "center" },
    emptyTitle: { color: C.ink, fontSize: 14, fontWeight: "900" },
    emptyText: { color: C.muted, fontSize: 13, textAlign: "center", lineHeight: 22, maxWidth: 310 },
    emptySearch: { minHeight: 82, alignItems: "center", justifyContent: "center", gap: 8 },
    doneButton: { minHeight: 43, borderRadius: 14, backgroundColor: C.teal, alignItems: "center", justifyContent: "center" },
    doneText: { color: C.white, fontSize: 13, fontWeight: "800" },
    privateNote: { color: C.muted, fontSize: 12, textAlign: "center" },
    pressed: { opacity: 0.78 },
});
