import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { DepartmentPicker } from "@/components/DepartmentPicker";
import { dateToUtcDay, locationChangesAreValid, type LocationChange } from "@/lib/calculator";
import { DawacostColors as C } from "@/constants/dawacost-theme";
type Props = {
    startDate: string;
    stayEndDate: string;
    changes: LocationChange[];
    departments: string[];
    onDepartmentAdd: (value: string) => void;
    onDepartmentRename: (oldName: string, newName: string) => void;
    onDepartmentDelete: (name: string) => void;
    onChange: (changes: LocationChange[]) => void;
};
const byEffectiveDate = (left: LocationChange, right: LocationChange) => (dateToUtcDay(left.effectiveDate) ?? 0) - (dateToUtcDay(right.effectiveDate) ?? 0);
export function LocationChangesEditor({ startDate, stayEndDate, changes, departments, onDepartmentAdd, onDepartmentRename, onDepartmentDelete, onChange }: Props) {
    const [formVisible, setFormVisible] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [effectiveDate, setEffectiveDate] = useState("");
    const [department, setDepartment] = useState("");
    const [ward, setWard] = useState("");
    const [error, setError] = useState("");
    const resetForm = () => {
        setFormVisible(false);
        setEditingId(null);
        setEffectiveDate("");
        setDepartment("");
        setWard("");
        setError("");
    };
    const openEdit = (change: LocationChange) => {
        setEditingId(change.id);
        setEffectiveDate(change.effectiveDate);
        setDepartment(change.department);
        setWard(change.ward);
        setError("");
        setFormVisible(true);
    };
    const saveChange = () => {
        const item: LocationChange = {
            id: editingId ?? `move-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            effectiveDate: effectiveDate.trim(),
            department: department.trim(),
            ward: ward.trim(),
        };
        const next = [...changes.filter((change) => change.id !== item.id), item].sort(byEffectiveDate);
        if (!item.effectiveDate || !locationChangesAreValid(next, startDate, stayEndDate)) {
            setError("أدخل تاريخًا صحيحًا داخل فترة الإقامة، دون تكراره مع انتقال آخر.");
            return;
        }
        onChange(next);
        resetForm();
    };
    const removeChange = (id: string) => onChange(changes.filter((change) => change.id !== id));
    return (<View style={styles.section}>
      <View style={styles.sectionHeading}>
        <Ionicons name="git-branch-outline" size={15} color={C.teal}/>
        <Text style={styles.sectionTitle}>الانتقالات بين الأقسام (اختياري)</Text>
      </View>
      <Text style={styles.hint}>القسم والجناح الأساسيان يسريان من الدخول حتى أول انتقال. يبدأ الموقع الجديد من تاريخ السريان ويستمر حتى الانتقال التالي أو الخروج.</Text>

      {changes.length ? changes.map((change) => (<View key={change.id} style={styles.changeRow}>
          <View style={styles.changeInfo}>
            <Text style={styles.changeDate}>{`من ${change.effectiveDate}`}</Text>
            <Text style={styles.changeLocation}>{`${change.department.trim() || "غير محدد"} / ${change.ward.trim() || "غير محدد"}`}</Text>
          </View>
          <Pressable onPress={() => openEdit(change)} accessibilityRole="button" accessibilityLabel="تعديل الانتقال" style={styles.iconButton}>
            <Ionicons name="create-outline" size={15} color={C.teal}/>
          </Pressable>
          <Pressable onPress={() => removeChange(change.id)} accessibilityRole="button" accessibilityLabel="حذف الانتقال" style={[styles.iconButton, styles.removeButton]}>
            <Ionicons name="trash-outline" size={14} color={C.red}/>
          </Pressable>
        </View>)) : <Text style={styles.noChanges}>لا توجد انتقالات؛ ستُنسب الزيارة كلها للموقع الأساسي.</Text>}

      {formVisible ? (<View style={styles.form}>
          <Text style={styles.formTitle}>{editingId ? "تعديل انتقال الموقع" : "إضافة انتقال موقع"}</Text>
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>تاريخ سريان الانتقال</Text>
            <TextInput value={effectiveDate} onChangeText={setEffectiveDate} placeholder="يوم/شهر/سنة" placeholderTextColor="#9AA9A5" style={[styles.input, styles.ltrInput]} textAlign="right" keyboardType="numbers-and-punctuation" accessibilityLabel="تاريخ سريان انتقال المريض"/>
          </View>
          <View style={styles.fieldsRow}>
            <DepartmentPicker label="القسم الجديد" value={department} departments={departments} onChange={setDepartment} onAdd={onDepartmentAdd} onRename={onDepartmentRename} onDelete={onDepartmentDelete} accessibilityLabel="القسم الجديد بعد الانتقال"/>
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>الجناح الجديد</Text>
              <TextInput value={ward} onChangeText={setWard} placeholder="الجناح" placeholderTextColor="#9AA9A5" style={styles.input} textAlign="right" accessibilityLabel="الجناح الجديد بعد الانتقال"/>
            </View>
          </View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.formActions}>
            <Pressable onPress={resetForm} style={styles.cancelButton}><Text style={styles.cancelText}>إلغاء</Text></Pressable>
            <Pressable onPress={saveChange} style={styles.saveButton}><Ionicons name="checkmark" size={16} color={C.white}/><Text style={styles.saveText}>{editingId ? "حفظ التعديل" : "إضافة الانتقال"}</Text></Pressable>
          </View>
        </View>) : (<Pressable onPress={() => { setEditingId(null); setFormVisible(true); }} accessibilityRole="button" style={styles.addButton}>
          <Ionicons name="add-circle-outline" size={17} color={C.teal}/>
          <Text style={styles.addText}>إضافة انتقال بتاريخ محدد</Text>
        </Pressable>)}
    </View>);
}
const styles = StyleSheet.create({
    section: { gap: 7, paddingTop: 3 },
    sectionHeading: { flexDirection: "row-reverse", alignItems: "center", gap: 6 },
    sectionTitle: { color: C.ink, fontSize: 12, fontWeight: "900", textAlign: "right" },
    hint: { color: C.muted, fontSize: 12, lineHeight: 22, textAlign: "right" },
    noChanges: { color: C.muted, fontSize: 12, textAlign: "right" },
    changeRow: { flexDirection: "row-reverse", alignItems: "center", gap: 6, minHeight: 40, paddingHorizontal: 8, borderRadius: 10, backgroundColor: "#F6F8F4", borderWidth: 1, borderColor: C.border },
    changeInfo: { flex: 1, alignItems: "flex-end", gap: 2 },
    changeDate: { color: C.teal, fontSize: 12, fontWeight: "800", textAlign: "right" },
    changeLocation: { color: C.ink, fontSize: 12, fontWeight: "700", textAlign: "right" },
    iconButton: { width: 28, height: 28, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: C.pale },
    removeButton: { backgroundColor: "#F9ECE9" },
    addButton: { minHeight: 36, alignSelf: "flex-start", paddingHorizontal: 10, borderRadius: 10, flexDirection: "row-reverse", alignItems: "center", gap: 5, borderWidth: 1, borderColor: C.border, backgroundColor: C.white },
    addText: { color: C.teal, fontSize: 12, fontWeight: "800" },
    form: { gap: 7, padding: 9, backgroundColor: "#F8FAF7", borderRadius: 12, borderWidth: 1, borderColor: C.border },
    formTitle: { color: C.ink, fontSize: 12, fontWeight: "900", textAlign: "right" },
    fieldsRow: { flexDirection: "row-reverse", gap: 7 },
    field: { flex: 1, minWidth: 0, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 10, borderWidth: 1, borderColor: C.border, backgroundColor: C.white },
    fieldLabel: { color: C.muted, fontSize: 13, fontWeight: "700", textAlign: "right" },
    input: { minHeight: 38, paddingVertical: 4, color: C.ink, fontSize: 12, textAlign: "right" },
    ltrInput: { writingDirection: "ltr" },
    error: { color: C.red, fontSize: 12, lineHeight: 22, textAlign: "right" },
    formActions: { flexDirection: "row-reverse", justifyContent: "flex-start", gap: 7 },
    cancelButton: { minHeight: 34, paddingHorizontal: 12, borderRadius: 9, justifyContent: "center", backgroundColor: C.white, borderWidth: 1, borderColor: C.border },
    cancelText: { color: C.muted, fontSize: 12, fontWeight: "800" },
    saveButton: { minHeight: 34, paddingHorizontal: 12, borderRadius: 9, flexDirection: "row-reverse", alignItems: "center", gap: 4, justifyContent: "center", backgroundColor: C.teal },
    saveText: { color: C.white, fontSize: 12, fontWeight: "900" },
});
