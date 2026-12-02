import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { DawacostColors as C } from "@/constants/dawacost-theme";
type Props = {
    label: string;
    value: string;
    departments: string[];
    onChange: (value: string) => void;
    onAdd: (value: string) => void;
    onRename: (oldName: string, newName: string) => void;
    onDelete: (name: string) => void;
    accessibilityLabel?: string;
};
export function DepartmentPicker({ label, value, departments, onChange, onAdd, onRename, onDelete, accessibilityLabel }: Props) {
    const [visible, setVisible] = useState(false);
    const [adding, setAdding] = useState(false);
    const [draft, setDraft] = useState("");
    const [editingName, setEditingName] = useState<string | null>(null);
    const [editDraft, setEditDraft] = useState("");
    const options = useMemo(() => [...new Set(departments.map((name) => name.trim()).filter(Boolean))], [departments]);
    const close = () => { setVisible(false); setAdding(false); setDraft(""); setEditingName(null); setEditDraft(""); };
    const save = () => {
        const next = draft.trim().replace(/\s+/g, " ");
        if (!next)
            return;
        const existing = options.find((name) => name.toLocaleLowerCase() === next.toLocaleLowerCase());
        const selected = existing ?? next;
        if (!existing)
            onAdd(selected);
        onChange(selected);
        close();
    };
    const saveRename = (oldName: string) => {
        const next = editDraft.trim().replace(/\s+/g, " ");
        if (!next || next === oldName) {
            setEditingName(null);
            return;
        }
        if (options.some((name) => name !== oldName && name.toLocaleLowerCase() === next.toLocaleLowerCase())) {
            Alert.alert("اسم مستخدم بالفعل", "اكتب اسمًا مختلفًا لهذا القسم.");
            return;
        }
        onRename(oldName, next);
        if (value === oldName)
            onChange(next);
        setEditingName(null);
        setEditDraft("");
    };
    const confirmDelete = (name: string) => Alert.alert("حذف القسم؟", `سيُزال «${name}» من قائمة الأقسام المتاحة. السجلات القديمة ستحتفظ بالاسم المسجل فيها.`, [
        { text: "إلغاء", style: "cancel" },
        { text: "حذف", style: "destructive", onPress: () => { onDelete(name); if (value === name)
                onChange(""); } },
    ]);
    return (<View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <Pressable onPress={() => setVisible(true)} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? `اختيار ${label}`} style={styles.selector}>
        <Ionicons name="chevron-down" size={17} color={C.muted}/>
        <Text numberOfLines={1} style={[styles.selectedValue, !value && styles.placeholder]}>{value || "اختر القسم"}</Text>
      </Pressable>
      <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="إغلاق"/>
          <View style={styles.modal}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>أقسامك</Text>
              <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="إغلاق نافذة الأقسام" style={styles.closeButton}><Ionicons name="close" size={20} color={C.ink}/></Pressable>
            </View>
            <Text style={styles.hint}>أضف الأقسام التي تستخدمها، ويمكنك تعديل أسمائها أو حذفها في أي وقت.</Text>
            <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
              {options.length === 0 ? <Text style={styles.empty}>لا توجد أقسام بعد. أضف أول قسم من الزر بالأسفل.</Text> : options.map((name) => (<View key={name} style={[styles.option, value === name && styles.optionSelected]}>
                  {editingName === name ? (<>
                      <Pressable onPress={() => saveRename(name)} style={styles.iconAction}><Ionicons name="checkmark" size={18} color={C.teal}/></Pressable>
                      <TextInput value={editDraft} onChangeText={setEditDraft} onSubmitEditing={() => saveRename(name)} autoFocus style={styles.editInput} textAlign="right" maxLength={80}/>
                      <Pressable onPress={() => setEditingName(null)} style={styles.iconAction}><Ionicons name="close" size={18} color={C.muted}/></Pressable>
                    </>) : (<>
                      <Pressable onPress={() => { onChange(name); close(); }} style={styles.optionSelect} accessibilityRole="button">
                        <Ionicons name={value === name ? "radio-button-on" : "radio-button-off"} size={18} color={value === name ? C.teal : C.muted}/>
                        <Text numberOfLines={1} style={[styles.optionText, value === name && styles.optionTextSelected]}>{name}</Text>
                      </Pressable>
                      <Pressable onPress={() => { setEditingName(name); setEditDraft(name); }} style={styles.iconAction} accessibilityRole="button" accessibilityLabel={`تعديل ${name}`}><Ionicons name="create-outline" size={17} color={C.teal}/></Pressable>
                      <Pressable onPress={() => confirmDelete(name)} style={styles.iconAction} accessibilityRole="button" accessibilityLabel={`حذف ${name}`}><Ionicons name="trash-outline" size={16} color={C.red}/></Pressable>
                    </>)}
                </View>))}
            </ScrollView>
            {adding ? (<View style={styles.newRow}>
                <TextInput value={draft} onChangeText={setDraft} onSubmitEditing={save} placeholder="اكتب اسم القسم" placeholderTextColor="#8A9690" style={styles.input} textAlign="right" maxLength={80} autoFocus accessibilityLabel="اسم القسم الجديد"/>
                <Pressable onPress={save} accessibilityRole="button" style={styles.save}><Text style={styles.saveText}>حفظ</Text></Pressable>
              </View>) : (<Pressable onPress={() => setAdding(true)} accessibilityRole="button" style={styles.addButton}><Ionicons name="add-circle-outline" size={18} color={C.teal}/><Text style={styles.addText}>إضافة قسم</Text></Pressable>)}
          </View>
        </View>
      </Modal>
    </View>);
}
const styles = StyleSheet.create({
    wrap: { flex: 1, minWidth: 0, gap: 8 }, label: { color: C.muted, fontSize: 12, fontWeight: "700", textAlign: "right" },
    selector: { minHeight: 43, flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: 8, borderWidth: 1, borderColor: C.border, borderRadius: 10, paddingHorizontal: 11, backgroundColor: C.white },
    selectedValue: { flex: 1, color: C.ink, fontSize: 13, textAlign: "right", fontWeight: "700" }, placeholder: { color: C.muted, fontWeight: "400" },
    backdrop: { flex: 1, justifyContent: "center", padding: 22, backgroundColor: "rgba(12, 28, 25, 0.48)" }, modal: { maxHeight: "82%", borderRadius: 18, padding: 14, backgroundColor: C.white, gap: 10 },
    modalHeader: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" }, modalTitle: { color: C.ink, fontSize: 16, fontWeight: "900" },
    closeButton: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: C.soft },
    hint: { color: C.muted, fontSize: 11, lineHeight: 18, textAlign: "right" }, list: { flexGrow: 0 }, empty: { color: C.muted, textAlign: "center", paddingVertical: 24, fontSize: 12 },
    option: { minHeight: 46, flexDirection: "row-reverse", alignItems: "center", gap: 5, paddingHorizontal: 5, borderBottomWidth: 1, borderBottomColor: C.border }, optionSelected: { backgroundColor: C.pale, borderRadius: 9 },
    optionSelect: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: "row-reverse", alignItems: "center", gap: 9 }, optionText: { flex: 1, color: C.ink, fontSize: 13, textAlign: "right" }, optionTextSelected: { color: C.teal, fontWeight: "800" },
    iconAction: { width: 30, height: 32, alignItems: "center", justifyContent: "center" }, editInput: { flex: 1, minHeight: 38, borderWidth: 1, borderColor: C.teal, borderRadius: 8, paddingHorizontal: 8, color: C.ink },
    addButton: { minHeight: 44, flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 7, borderWidth: 1, borderStyle: "dashed", borderColor: C.teal, borderRadius: 10 }, addText: { color: C.teal, fontSize: 13, fontWeight: "800" },
    newRow: { flexDirection: "row-reverse", gap: 8 }, input: { flex: 1, minHeight: 42, borderWidth: 1, borderColor: C.border, borderRadius: 9, paddingHorizontal: 10, color: C.ink, backgroundColor: C.white },
    save: { backgroundColor: C.teal, borderRadius: 9, paddingHorizontal: 16, justifyContent: "center" }, saveText: { color: C.white, fontWeight: "800", fontSize: 12 },
});
