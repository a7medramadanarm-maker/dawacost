import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { DepartmentPicker } from "@/components/DepartmentPicker";
import { LocationChangesEditor } from "@/components/LocationChangesEditor";
import type { LocationChange, TreatmentTotalMode } from "@/lib/calculator";
import { formatNumber, parseNumericInput } from "@/lib/calculator";
import { DawacostColors as C } from "@/constants/dawacost-theme";
type Props = {
    patientName: string;
    patientCode: string;
    startDate: string;
    endDate: string;
    effectiveEndDate: string;
    isOngoing: boolean;
    department: string;
    departments: string[];
    onDepartmentAdd: (value: string) => void;
    onDepartmentRename: (oldName: string, newName: string) => void;
    onDepartmentDelete: (name: string) => void;
    serviceRate: number;
    onServiceRateChange: (value: string) => void;
    ward: string;
    locationChanges: LocationChange[];
    periodDays: number | null;
    totalMode: TreatmentTotalMode;
    onPatientNameChange: (value: string) => void;
    onPatientCodeChange: (value: string) => void;
    onStartDateChange: (value: string) => void;
    onEndDateChange: (value: string) => void;
    onIsOngoingChange: (value: boolean) => void;
    onDepartmentChange: (value: string) => void;
    onWardChange: (value: string) => void;
    onLocationChangesChange: (value: LocationChange[]) => void;
    onTotalModeChange: (value: TreatmentTotalMode) => void;
};
function DateField({ label, value, placeholder, onChangeText, accessibilityLabel }: {
    label: string;
    value: string;
    placeholder: string;
    onChangeText: (value: string) => void;
    accessibilityLabel: string;
}) {
    return (<View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor="#9AA9A5" style={[styles.input, styles.ltrField]} textAlign="right" autoCapitalize="none" keyboardType="numbers-and-punctuation" accessibilityLabel={accessibilityLabel}/>
    </View>);
}
function ServiceRateInput({ value, onChange }: {
    value: number;
    onChange: (value: string) => void;
}) {
    const [text, setText] = useState(String(value));
    const commit = () => {
        const parsed = parseNumericInput(text);
        if (text.trim() === "" || (Number.isFinite(parsed) && parsed >= 0)) {
            const next = text.trim() === "" ? 0 : parsed;
            onChange(String(next));
            setText(String(next));
        }
        else {
            setText(String(value));
        }
    };
    return (<TextInput value={text} onChangeText={setText} onBlur={commit} placeholder="0" placeholderTextColor="#9AA9A5" style={[styles.input, styles.ltrField]} textAlign="right" keyboardType="decimal-pad" accessibilityLabel="نسبة تكلفة الخدمة بالمئة"/>);
}
export function PatientDetailsCard({ patientName, patientCode, startDate, endDate, effectiveEndDate, isOngoing, department, departments, onDepartmentAdd, onDepartmentRename, onDepartmentDelete, serviceRate, onServiceRateChange, ward, locationChanges, periodDays, totalMode, onPatientNameChange, onPatientCodeChange, onStartDateChange, onEndDateChange, onIsOngoingChange, onDepartmentChange, onWardChange, onLocationChangesChange, onTotalModeChange, }: Props) {
    const hasAnyDate = Boolean(startDate.trim() || endDate.trim() || isOngoing);
    const hasCompleteValidRange = periodDays !== null;
    const dateMessage = hasCompleteValidRange
        ? isOngoing
            ? `${formatNumber(periodDays)} يوم حتى اليوم (شاملة يوم الدخول)`
            : `${formatNumber(periodDays)} يوم شاملة تاريخي الدخول والخروج`
        : hasAnyDate
            ? isOngoing
                ? "أدخل تاريخ الدخول الصحيح بصيغة يوم/شهر/سنة"
                : "أكمل التاريخين وتحقق من صحتهما بصيغة يوم/شهر/سنة"
            : "أدخل تاريخ الدخول؛ ويمكن تسجيل الخروج لاحقًا";
    return (<View style={styles.card}>
      <View style={styles.heading}>
        <View style={styles.icon}><Ionicons name="person-circle-outline" size={20} color={C.teal}/></View>
        <View style={styles.headingText}>
          <Text style={styles.title}>بيانات المريض وفترة العلاج</Text>
          <Text style={styles.subtitle}>الأيام شاملة البداية والنهاية</Text>
        </View>
      </View>

      <View style={styles.fieldsRow}>
        <View style={styles.field}>
          <Text style={styles.fieldLabel}>اسم المريض</Text>
          <TextInput value={patientName} onChangeText={onPatientNameChange} placeholder="الاسم" placeholderTextColor="#9AA9A5" style={styles.input} textAlign="right" returnKeyType="done" accessibilityLabel="اسم المريض لهذه الورقة"/>
        </View>
        <View style={styles.field}>
          <Text style={styles.fieldLabel}>كود المريض</Text>
          <TextInput value={patientCode} onChangeText={onPatientCodeChange} placeholder="الكود" placeholderTextColor="#9AA9A5" style={[styles.input, styles.ltrField]} textAlign="right" autoCapitalize="characters" accessibilityLabel="كود المريض لهذه الورقة"/>
        </View>
      </View>

      <View style={styles.datesRow}>
        <DateField label="تاريخ الدخول" value={startDate} placeholder="يوم/شهر/سنة" onChangeText={onStartDateChange} accessibilityLabel="تاريخ دخول المريض"/>
        {isOngoing ? (<View style={[styles.field, styles.ongoingField]}>
            <Text style={styles.fieldLabel}>تاريخ الخروج</Text>
            <View style={styles.ongoingStatus}><Ionicons name="time-outline" size={14} color={C.teal}/><Text style={styles.ongoingText}>ما زال بالمستشفى</Text></View>
          </View>) : (<DateField label="تاريخ الخروج" value={endDate} placeholder="يوم/شهر/سنة" onChangeText={onEndDateChange} accessibilityLabel="تاريخ خروج المريض"/>)}
      </View>
      <View style={styles.dateHintRow}>
        <Ionicons name={hasCompleteValidRange ? "checkmark-circle" : hasAnyDate ? "alert-circle" : "calendar-outline"} size={15} color={hasCompleteValidRange ? C.teal : hasAnyDate ? C.red : C.muted}/>
        <Text style={[styles.dateHint, hasAnyDate && !hasCompleteValidRange && styles.dateHintError]}>{dateMessage}</Text>
      </View>
      <Pressable onPress={() => { const next = !isOngoing; onIsOngoingChange(next); if (next)
        onEndDateChange(""); }} accessibilityRole="checkbox" accessibilityState={{ checked: isOngoing }} style={styles.ongoingToggle}>
        <Ionicons name={isOngoing ? "checkbox" : "square-outline"} size={18} color={isOngoing ? C.teal : C.muted}/>
        <Text style={styles.ongoingToggleText}>المريض ما زال داخل المستشفى (تاريخ الخروج غير محدد)</Text>
      </Pressable>

      <View style={styles.fieldsRow}>
        <DepartmentPicker label="القسم عند الدخول" value={department} departments={departments} onChange={onDepartmentChange} onAdd={onDepartmentAdd} onRename={onDepartmentRename} onDelete={onDepartmentDelete} accessibilityLabel="القسم الأساسي عند دخول المريض"/>
        <View style={styles.field}>
          <Text style={styles.fieldLabel}>الجناح عند الدخول</Text>
          <TextInput value={ward} onChangeText={onWardChange} placeholder="الجناح" placeholderTextColor="#9AA9A5" style={styles.input} textAlign="right" accessibilityLabel="الجناح الأساسي عند دخول المريض"/>
        </View>
      </View>

      <View style={styles.fieldsRow}>
        <View style={styles.field}>
          <Text style={styles.fieldLabel}>نسبة تكلفة الخدمة (%)</Text>
          <ServiceRateInput key={serviceRate} value={serviceRate} onChange={onServiceRateChange}/>
          <Text style={styles.dateHint}>تُحسب كنسبة من تكلفة الأدوية فقط</Text>
        </View>
      </View>
      <LocationChangesEditor startDate={startDate} stayEndDate={effectiveEndDate} changes={locationChanges} departments={departments} onDepartmentAdd={onDepartmentAdd} onDepartmentRename={onDepartmentRename} onDepartmentDelete={onDepartmentDelete} onChange={onLocationChangesChange}/>

      <View style={styles.separator}/>
      <View style={styles.modeRow}>
        <View style={styles.modeLabelBlock}>
          <Text style={styles.modeTitle}>إجمالي المريض</Text>
          <Text style={styles.modeSubtitle}>اختر نطاق المجموع الظاهر</Text>
        </View>
        <View style={styles.segmented}>
          <Pressable onPress={() => onTotalModeChange("day")} accessibilityRole="button" accessibilityState={{ selected: totalMode === "day" }} style={[styles.segment, totalMode === "day" && styles.segmentSelected]}>
            <Text style={[styles.segmentText, totalMode === "day" && styles.segmentTextSelected]}>يوم واحد</Text>
          </Pressable>
          <Pressable onPress={() => onTotalModeChange("period")} accessibilityRole="button" accessibilityState={{ selected: totalMode === "period" }} style={[styles.segment, totalMode === "period" && styles.segmentSelected]}>
            <Text style={[styles.segmentText, totalMode === "period" && styles.segmentTextSelected]}>الفترة كاملة</Text>
          </Pressable>
        </View>
      </View>
    </View>);
}
const styles = StyleSheet.create({
    card: { padding: 12, gap: 10, backgroundColor: C.white, borderWidth: 1, borderColor: C.border, borderRadius: 18 },
    heading: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
    icon: { width: 34, height: 34, borderRadius: 12, backgroundColor: C.pale, alignItems: "center", justifyContent: "center" },
    headingText: { flex: 1, alignItems: "flex-end" },
    title: { color: C.ink, fontSize: 13, fontWeight: "900", textAlign: "right" },
    subtitle: { color: C.muted, fontSize: 12, marginTop: 2, textAlign: "right" },
    fieldsRow: { flexDirection: "row-reverse", gap: 9 },
    datesRow: { flexDirection: "row-reverse", gap: 9 },
    field: { flex: 1, minWidth: 0, alignItems: "flex-end", paddingHorizontal: 9, paddingVertical: 6, borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.soft },
    fieldLabel: { color: C.muted, fontSize: 12, fontWeight: "700", textAlign: "right" },
    input: { width: "100%", minHeight: 36, paddingVertical: 4, color: C.ink, fontSize: 13, textAlign: "right" },
    ltrField: { writingDirection: "ltr" },
    ongoingField: { justifyContent: "center" },
    ongoingStatus: { width: "100%", minHeight: 31, flexDirection: "row-reverse", alignItems: "center", gap: 5 },
    ongoingText: { color: C.teal, fontSize: 12, fontWeight: "800" },
    dateHintRow: { flexDirection: "row-reverse", alignItems: "center", gap: 5, paddingHorizontal: 2 },
    dateHint: { flex: 1, color: C.muted, fontSize: 12, lineHeight: 22, textAlign: "right" },
    dateHintError: { color: C.red, fontWeight: "700" },
    ongoingToggle: { minHeight: 35, flexDirection: "row-reverse", alignItems: "center", gap: 6, paddingHorizontal: 2 },
    ongoingToggleText: { color: C.ink, fontSize: 12, fontWeight: "700", textAlign: "right", flexShrink: 1 },
    separator: { height: 1, backgroundColor: C.border, marginVertical: 1 },
    modeRow: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: 9 },
    modeLabelBlock: { alignItems: "flex-end", flexShrink: 1 },
    modeTitle: { color: C.ink, fontSize: 13, fontWeight: "900", textAlign: "right" },
    modeSubtitle: { color: C.muted, fontSize: 12, marginTop: 2, textAlign: "right" },
    segmented: { flexDirection: "row-reverse", borderRadius: 11, padding: 3, backgroundColor: C.soft, gap: 3 },
    segment: { minHeight: 32, minWidth: 79, paddingHorizontal: 8, borderRadius: 8, alignItems: "center", justifyContent: "center" },
    segmentSelected: { backgroundColor: C.teal },
    segmentText: { color: C.muted, fontSize: 12, fontWeight: "800" },
    segmentTextSelected: { color: C.white },
});
