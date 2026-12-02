import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useMemo, useState } from "react";
import { Alert, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { DawacostColors } from "@/constants/dawacost-theme";
import type { Medication, PriceMode, SavedDrug } from "@/lib/calculator";
import { formatMoney, hasCustomMedicationDates, isPositiveInteger, medicationDateWindow, parseNumericInput, suggestSavedDrugs, unitPriceFor } from "@/lib/calculator";
const COLORS = DawacostColors;
type Fields = {
    name: string;
    priceMode: PriceMode;
    priceValue: string;
    unitsPerPack: string;
    dose: string;
    timesPerDay: string;
    startDate: string;
    endDate: string;
    imageUri?: string;
    remember: boolean;
};
type Props = {
    visible: boolean;
    initial: Medication | null;
    savedDrugs: SavedDrug[];
    stayStartDate: string;
    stayEndDate: string;
    onClose: () => void;
    onSave: (medication: Medication, remember: boolean) => void;
};
function fieldsFrom(initial: Medication | null): Fields {
    return {
        name: initial?.name ?? "",
        priceMode: initial?.priceMode ?? "unit",
        priceValue: initial ? String(initial.priceValue) : "",
        unitsPerPack: initial ? String(initial.unitsPerPack) : "",
        dose: initial ? String(initial.dose) : "",
        timesPerDay: initial ? String(initial.timesPerDay) : "",
        startDate: initial?.startDate ?? "",
        endDate: initial?.endDate ?? "",
        imageUri: initial?.imageUri,
        remember: true,
    };
}
function notify(title: string, message: string) {
    if (Platform.OS === "web" && typeof window !== "undefined")
        window.alert(`${title}\n\n${message}`);
    else
        Alert.alert(title, message);
}
function FormField({ label, value, onChangeText, placeholder, keyboardType = "default", helper, }: {
    label: string;
    value: string;
    onChangeText: (value: string) => void;
    placeholder: string;
    keyboardType?: "default" | "decimal-pad" | "number-pad";
    helper?: string;
}) {
    return (<View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor="#9AA9A5" keyboardType={keyboardType} style={[styles.input, keyboardType !== "default" && styles.ltrInput]} textAlign="right" autoCapitalize="sentences" accessibilityLabel={label}/>
      {helper ? <Text style={styles.helperText}>{helper}</Text> : null}
    </View>);
}
function ActionButton({ label, icon, onPress, quiet = false, }: {
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    onPress: () => void;
    quiet?: boolean;
}) {
    return (<Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.imageButton, quiet && styles.imageButtonQuiet, pressed && styles.pressed]}>
      <Ionicons name={icon} size={18} color={quiet ? COLORS.muted : COLORS.teal}/>
      <Text style={[styles.imageButtonText, quiet && styles.imageButtonTextQuiet]}>{label}</Text>
    </Pressable>);
}
export function MedicationEditor({ visible, initial, savedDrugs, stayStartDate, stayEndDate, onClose, onSave }: Props) {
    const [fields, setFields] = useState<Fields>(() => fieldsFrom(initial));
    const [libraryVisible, setLibraryVisible] = useState(false);
    const [nameSuggestionsVisible, setNameSuggestionsVisible] = useState(false);
    const nameSuggestions = useMemo(() => suggestSavedDrugs(fields.name, savedDrugs), [fields.name, savedDrugs]);
    const update = (key: keyof Fields, value: string | boolean | undefined) => {
        setFields((current) => ({ ...current, [key]: value }));
    };
    const choosePhoto = async () => {
        try {
            if (Platform.OS !== "web") {
                const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
                if (!permission.granted) {
                    notify("إذن الصور مطلوب", "اسمح بالوصول إلى الصور لاختيار صورة الدواء.");
                    return;
                }
            }
            const result = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ["images"],
                allowsEditing: true,
                quality: 0.85,
            });
            if (!result.canceled && result.assets[0])
                update("imageUri", result.assets[0].uri);
        }
        catch {
            notify("تعذر فتح الصور", "حاول مرة أخرى أو أدخل بيانات الدواء يدويًا.");
        }
    };
    const chooseSavedDrug = (drug: SavedDrug) => {
        setFields((current) => ({
            ...current,
            name: drug.name,
            priceMode: drug.priceMode,
            priceValue: String(drug.priceValue),
            unitsPerPack: drug.priceMode === "pack" ? String(drug.unitsPerPack) : "",
            remember: true,
        }));
        setNameSuggestionsVisible(false);
        setLibraryVisible(false);
    };
    const submit = () => {
        const priceValue = parseNumericInput(fields.priceValue);
        const unitsPerPack = fields.priceMode === "pack" ? parseNumericInput(fields.unitsPerPack) : 1;
        const dose = parseNumericInput(fields.dose);
        const timesPerDay = parseNumericInput(fields.timesPerDay);
        if (!fields.name.trim()) {
            notify("اسم الدواء مطلوب", "اكتب اسم الدواء حتى يظهر بوضوح في ورقة التكاليف.");
            return;
        }
        if (!Number.isFinite(priceValue) ||
            priceValue <= 0 ||
            (fields.priceMode === "pack" && (!Number.isFinite(unitsPerPack) || !isPositiveInteger(unitsPerPack)))) {
            notify("راجع السعر", "أدخل سعرًا أكبر من صفر، وعددًا صحيحًا موجبًا للحبات في الشريط عند التسعير بالشريط.");
            return;
        }
        if (!Number.isFinite(dose) ||
            dose <= 0 ||
            !isPositiveInteger(timesPerDay)) {
            notify("راجع خطة الاستخدام", "أدخل جرعة أكبر من صفر وعدد مرات يوميًا صحيحًا.");
            return;
        }
        if (hasCustomMedicationDates(fields) && !medicationDateWindow(fields, stayStartDate, stayEndDate)) {
            notify("راجع فترة استخدام الدواء", "أدخل تاريخ بداية صحيحًا، ويمكنك ترك النهاية فارغة إذا ظل العلاج مستمرًا حتى الخروج. اترك التاريخين فارغين إذا استُخدم الدواء طوال الإقامة.");
            return;
        }
        onSave({
            id: initial?.id ?? `med-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
            name: fields.name.trim(),
            priceMode: fields.priceMode,
            priceValue,
            unitsPerPack,
            dose,
            timesPerDay,
            startDate: fields.startDate.trim() || undefined,
            endDate: fields.endDate.trim() || undefined,
            imageUri: fields.imageUri,
        }, fields.remember);
    };
    const previewMedication: Medication = {
        id: "preview",
        name: fields.name,
        priceMode: fields.priceMode,
        priceValue: parseNumericInput(fields.priceValue),
        unitsPerPack: parseNumericInput(fields.unitsPerPack),
        dose: parseNumericInput(fields.dose),
        timesPerDay: parseNumericInput(fields.timesPerDay),
        startDate: fields.startDate.trim() || undefined,
        endDate: fields.endDate.trim() || undefined,
    };
    return (<Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={styles.modalHeader}>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="إغلاق النموذج" style={styles.closeButton}>
              <Ionicons name="close" size={23} color={COLORS.ink}/>
            </Pressable>
            <View style={styles.modalTitleGroup}>
              <Text style={styles.modalTitle}>{initial ? "تعديل بيانات الدواء" : "إضافة دواء للحساب"}</Text>
              <Text style={styles.modalSubtitle}>أدخل بيانات السعر والجرعة كما هي</Text>
            </View>
            <View style={styles.headerMark}><Ionicons name="reader-outline" size={18} color={COLORS.teal}/></View>
          </View>

          <ScrollView contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled">
            {savedDrugs.length > 0 ? (<Pressable onPress={() => setLibraryVisible(true)} style={styles.libraryShortcut} accessibilityRole="button">
                <Ionicons name="bookmark-outline" size={18} color={COLORS.teal}/>
                <Text style={styles.libraryShortcutText}>اختيار دواء وسعر محفوظ</Text>
                <Ionicons name="chevron-back" size={17} color={COLORS.teal}/>
              </Pressable>) : null}

            <FormField label="اسم الدواء" value={fields.name} onChangeText={(value) => {
            update("name", value);
            setNameSuggestionsVisible(Boolean(value.trim()));
        }} placeholder="مثال: اسم العلاج"/>
            {nameSuggestionsVisible && nameSuggestions.length > 0 ? (<View style={styles.suggestionsCard}>
                <Text style={styles.suggestionHeading}>اقتراحات من الأدوية المحفوظة</Text>
                {nameSuggestions.map((drug) => (<Pressable key={drug.id} onPress={() => chooseSavedDrug(drug)} accessibilityRole="button" accessibilityLabel={`اختيار الدواء المحفوظ ${drug.name}`} style={({ pressed }) => [styles.suggestionRow, pressed && styles.pressed]}>
                    <Ionicons name="add-circle-outline" size={19} color={COLORS.teal}/>
                    <View style={styles.suggestionText}>
                      <Text style={styles.suggestionName}>{drug.name}</Text>
                      <Text style={styles.suggestionPrice}>{`${drug.priceMode === "pack" ? `سعر الشريط ${formatMoney(drug.priceValue)} · ` : ""}سعر الحبة ${formatMoney(unitPriceFor(drug))}`}</Text>
                    </View>
                  </Pressable>))}
              </View>) : null}

            <View style={styles.sectionHeadingRow}>
              <Text style={styles.sectionHeading}>كيف ستدخل السعر؟</Text>
              <Text style={styles.sectionNote}>اختر مصدر السعر</Text>
            </View>
            <View style={styles.segmentRow}>
              {([
            ["unit", "سعر الحبة"],
            ["pack", "سعر الشريط"],
        ] as [
            PriceMode,
            string
        ][]).map(([mode, label]) => {
            const selected = fields.priceMode === mode;
            return (<Pressable key={mode} onPress={() => update("priceMode", mode)} accessibilityRole="button" accessibilityState={{ selected }} style={[styles.segment, selected && styles.segmentActive]}>
                    <Text style={[styles.segmentText, selected && styles.segmentTextActive]}>{label}</Text>
                  </Pressable>);
        })}
            </View>

            <FormField label={fields.priceMode === "pack" ? "سعر الشريط" : "سعر الحبة / الوحدة"} value={fields.priceValue} onChangeText={(value) => update("priceValue", value)} placeholder="0.00" keyboardType="decimal-pad" helper="بالجنيه المصري"/>
            {fields.priceMode === "pack" ? (<FormField label="عدد الحبات في الشريط" value={fields.unitsPerPack} onChangeText={(value) => update("unitsPerPack", value)} placeholder="مثال: 10" keyboardType="number-pad"/>) : null}

            <View style={styles.pricePreview}>
              <View>
                <Text style={styles.pricePreviewLabel}>سعر الحبة المحسوب</Text>
                <Text style={styles.pricePreviewHint}>يمكنك مراجعته قبل الإضافة</Text>
              </View>
              <Text style={styles.pricePreviewValue}>
                {formatMoney(fields.priceMode === "pack" ? unitPriceFor(previewMedication) : previewMedication.priceValue)}
              </Text>
            </View>

            <View style={styles.sectionHeadingRow}>
              <Text style={styles.sectionHeading}>خطة الاستخدام</Text>
              <Text style={styles.sectionNote}>حسب الوصفة</Text>
            </View>
            <View style={styles.twoFields}>
              <FormField label="الجرعة / مرة" value={fields.dose} onChangeText={(value) => update("dose", value)} placeholder="0" keyboardType="decimal-pad"/>
              <FormField label="مرات يوميًا" value={fields.timesPerDay} onChangeText={(value) => update("timesPerDay", value)} placeholder="0" keyboardType="number-pad"/>
            </View>
            <View style={styles.periodCard}>
              <View style={styles.periodHeading}>
                <Text style={styles.periodTitle}>فترة استخدام هذا الدواء (اختياري)</Text>
                <Ionicons name="calendar-outline" size={17} color={COLORS.teal}/>
              </View>
              <Text style={styles.periodHint}>اترك التاريخين فارغين للعلاج طوال الإقامة. أدخل البداية فقط إذا بدأ العلاج لاحقًا وما زال مستمرًا، أو أدخل التاريخين لفترة انتهت. عند تغيّر التركيز، أضف صفًا جديدًا باسم التركيز الجديد وحدد تاريخ بدء التغيير.</Text>
              <View style={styles.twoFields}>
                <FormField label="تاريخ البداية (اختياري)" value={fields.startDate} onChangeText={(value) => update("startDate", value)} placeholder="يوم/شهر/سنة" keyboardType="number-pad"/>
                <FormField label="تاريخ الانتهاء (اختياري)" value={fields.endDate} onChangeText={(value) => update("endDate", value)} placeholder="فارغ = مستمر حتى الخروج" keyboardType="number-pad"/>
              </View>
              {hasCustomMedicationDates(fields) && !medicationDateWindow(fields, stayStartDate, stayEndDate) ? (<Text style={styles.periodError}>راجع التاريخ المدخل واجعله صحيحًا وداخل فترة إقامة المريض، وتأكد أن النهاية ليست قبل البداية.</Text>) : (<Text style={styles.periodHint}>تُحسب أيام البداية والنهاية ضمن مدة الدواء.</Text>)}
            </View>
            <Text style={styles.microNote}>الجرعة التي تدخلها تبقى كما كتبتها؛ التطبيق لا يقترحها ولا يغيّرها.</Text>

            <View style={styles.photoCard}>
              <View style={styles.photoTextWrap}>
                <Text style={styles.photoTitle}>صورة مرجعية (اختياري)</Text>
                <Text style={styles.photoHint}>للمعاينة اليدوية فقط؛ لا تُحلّل ولا تُرسل للخارج، ولا تُحفظ بعد إغلاق التطبيق.</Text>
              </View>
              {fields.imageUri ? <Image source={{ uri: fields.imageUri }} style={styles.photoPreview}/> : null}
              <View style={styles.photoActions}>
                <ActionButton label={fields.imageUri ? "تغيير الصورة" : "اختيار صورة"} icon="image-outline" onPress={choosePhoto}/>
                {fields.imageUri ? <ActionButton label="إزالة" icon="trash-outline" onPress={() => update("imageUri", undefined)} quiet/> : null}
              </View>
            </View>

            <View style={styles.rememberRow}>
              <View style={styles.rememberTextWrap}>
                <Text style={styles.rememberTitle}>حفظ الاسم والسعر للاستخدام لاحقًا</Text>
                <Text style={styles.rememberCaption}>يحفظ على هذا الجهاز فقط</Text>
              </View>
              <Switch value={fields.remember} onValueChange={(value) => update("remember", value)} trackColor={{ false: "#D7E1DC", true: "#9CCFB7" }} thumbColor={fields.remember ? COLORS.teal : "#F8FAF8"} accessibilityLabel="حفظ الدواء وسعره"/>
            </View>
          </ScrollView>

          <View style={styles.footer}>
            <Pressable onPress={submit} accessibilityRole="button" style={({ pressed }) => [styles.saveButton, pressed && styles.pressed]}>
              <Text style={styles.saveButtonText}>{initial ? "حفظ التعديلات" : "إضافة للحساب"}</Text>
              <Ionicons name="arrow-back" size={19} color={COLORS.white}/>
            </Pressable>
            <Pressable onPress={onClose} accessibilityRole="button" style={styles.cancelButton}>
              <Text style={styles.cancelButtonText}>إلغاء</Text>
            </Pressable>
          </View>

          <Modal visible={libraryVisible} animationType="fade" transparent onRequestClose={() => setLibraryVisible(false)}>
            <View style={styles.libraryBackdrop}>
              <View style={styles.libraryPanel}>
                <View style={styles.libraryHeader}>
                  <Pressable onPress={() => setLibraryVisible(false)} style={styles.closeButton} accessibilityRole="button" accessibilityLabel="إغلاق قائمة الأدوية">
                    <Ionicons name="close" size={21} color={COLORS.ink}/>
                  </Pressable>
                  <View style={styles.modalTitleGroup}>
                    <Text style={styles.libraryTitle}>الأدوية المحفوظة</Text>
                    <Text style={styles.modalSubtitle}>اختر اسمًا وسعرًا لإعادة استخدامهما</Text>
                  </View>
                </View>
                <ScrollView style={styles.libraryList} contentContainerStyle={styles.libraryListContent}>
                  {savedDrugs.map((drug) => {
            const unitPrice = unitPriceFor({ priceMode: drug.priceMode, priceValue: drug.priceValue, unitsPerPack: drug.unitsPerPack });
            return (<Pressable key={drug.id} onPress={() => chooseSavedDrug(drug)} style={({ pressed }) => [styles.savedDrugRow, pressed && styles.pressed]}>
                        <View style={styles.savedDrugArrow}><Ionicons name="chevron-back" size={18} color={COLORS.teal}/></View>
                        <View style={styles.savedDrugInfo}>
                          <Text style={styles.savedDrugName}>{drug.name}</Text>
                          <Text style={styles.savedDrugMeta}>{drug.priceMode === "pack" ? `سعر الشريط ${formatMoney(drug.priceValue)}` : "سعر الحبة مدخل مباشرة"}</Text>
                        </View>
                        <Text style={styles.savedDrugPrice}>{formatMoney(unitPrice)}<Text style={styles.savedDrugUnit}> / حبة</Text></Text>
                      </Pressable>);
        })}
                </ScrollView>
              </View>
            </View>
          </Modal>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>);
}
const styles = StyleSheet.create({
    flex: { flex: 1 },
    safeArea: { flex: 1, backgroundColor: COLORS.paper },
    modalHeader: { paddingHorizontal: 20, paddingVertical: 14, flexDirection: "row-reverse", alignItems: "center", gap: 12, borderBottomWidth: 1, borderBottomColor: COLORS.border, backgroundColor: COLORS.paper },
    modalTitleGroup: { flex: 1, alignItems: "flex-end" },
    modalTitle: { color: COLORS.ink, fontSize: 20, fontWeight: "800", textAlign: "right" },
    modalSubtitle: { color: COLORS.muted, fontSize: 12, marginTop: 3, textAlign: "right" },
    headerMark: { width: 38, height: 38, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.pale },
    closeButton: { width: 40, height: 40, borderRadius: 14, backgroundColor: COLORS.white, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: COLORS.border },
    formContent: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 28, gap: 16, maxWidth: 680, width: "100%", alignSelf: "center" },
    fieldWrap: { flex: 1, gap: 7, minWidth: 0 },
    fieldLabel: { color: COLORS.ink, fontSize: 13, fontWeight: "700", textAlign: "right" },
    input: { minHeight: 50, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.white, paddingHorizontal: 14, color: COLORS.ink, fontSize: 16, fontWeight: "500" },
    ltrInput: { writingDirection: "ltr" },
    suggestionsCard: { marginTop: -10, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.white, paddingHorizontal: 10, paddingVertical: 6, gap: 2 },
    suggestionHeading: { color: COLORS.muted, fontSize: 12, fontWeight: "700", textAlign: "right", paddingHorizontal: 4, paddingTop: 3 },
    suggestionRow: { minHeight: 45, flexDirection: "row-reverse", alignItems: "center", gap: 9, paddingHorizontal: 5, borderBottomWidth: 1, borderBottomColor: COLORS.border },
    suggestionText: { flex: 1, alignItems: "flex-end", gap: 2 },
    suggestionName: { color: COLORS.ink, fontSize: 13, fontWeight: "800", textAlign: "right" },
    suggestionPrice: { color: COLORS.muted, fontSize: 12, textAlign: "right" },
    helperText: { color: COLORS.muted, fontSize: 13, textAlign: "right" },
    sectionHeadingRow: { marginTop: 4, flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "baseline" },
    sectionHeading: { color: COLORS.ink, fontSize: 15, fontWeight: "800", textAlign: "right" },
    sectionNote: { color: COLORS.muted, fontSize: 11 },
    segmentRow: { flexDirection: "row-reverse", gap: 8 },
    segment: { flex: 1, minHeight: 45, justifyContent: "center", alignItems: "center", borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.white },
    segmentActive: { backgroundColor: COLORS.teal, borderColor: COLORS.teal },
    segmentText: { color: COLORS.muted, fontSize: 14, fontWeight: "700" },
    segmentTextActive: { color: COLORS.white },
    pricePreview: { backgroundColor: COLORS.pale, borderRadius: 16, padding: 14, flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center", gap: 12 },
    pricePreviewLabel: { color: COLORS.ink, fontSize: 13, fontWeight: "800", textAlign: "right" },
    pricePreviewHint: { color: COLORS.muted, fontSize: 13, marginTop: 3, textAlign: "right" },
    pricePreviewValue: { color: COLORS.teal, fontSize: 17, fontWeight: "600", fontVariant: ["tabular-nums"], textAlign: "right" },
    twoFields: { flexDirection: "row-reverse", gap: 8 },
    periodCard: { padding: 12, borderRadius: 15, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.soft, gap: 9 },
    periodHeading: { flexDirection: "row-reverse", alignItems: "center", gap: 6 },
    periodTitle: { color: COLORS.ink, fontSize: 12, fontWeight: "800", textAlign: "right" },
    periodHint: { color: COLORS.muted, fontSize: 12, lineHeight: 22, textAlign: "right" },
    periodError: { color: COLORS.red, fontSize: 12, lineHeight: 22, fontWeight: "700", textAlign: "right" },
    microNote: { color: COLORS.muted, fontSize: 13, textAlign: "right", marginTop: -10 },
    photoCard: { padding: 14, backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, gap: 12 },
    photoTextWrap: { gap: 5 },
    photoTitle: { color: COLORS.ink, fontSize: 14, fontWeight: "800", textAlign: "right" },
    photoHint: { color: COLORS.muted, fontSize: 13, lineHeight: 25, textAlign: "right" },
    photoPreview: { width: "100%", height: 165, borderRadius: 13, backgroundColor: COLORS.paper, resizeMode: "contain" },
    photoActions: { flexDirection: "row-reverse", gap: 9, flexWrap: "wrap" },
    imageButton: { flexDirection: "row-reverse", alignItems: "center", gap: 7, minHeight: 40, paddingHorizontal: 13, borderRadius: 13, backgroundColor: COLORS.pale },
    imageButtonQuiet: { backgroundColor: COLORS.soft },
    imageButtonText: { color: COLORS.teal, fontSize: 12, fontWeight: "800" },
    imageButtonTextQuiet: { color: COLORS.muted },
    rememberRow: { flexDirection: "row-reverse", alignItems: "center", gap: 10, padding: 13, backgroundColor: COLORS.soft, borderRadius: 16 },
    rememberTextWrap: { flex: 1 },
    rememberTitle: { color: COLORS.ink, fontSize: 13, fontWeight: "700", textAlign: "right" },
    rememberCaption: { color: COLORS.muted, fontSize: 13, textAlign: "right", marginTop: 3 },
    footer: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: Platform.OS === "web" ? 14 : 8, borderTopWidth: 1, borderTopColor: COLORS.border, backgroundColor: COLORS.paper, gap: 9, maxWidth: 680, width: "100%", alignSelf: "center" },
    saveButton: { minHeight: 53, backgroundColor: COLORS.teal, borderRadius: 16, flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 10 },
    saveButtonText: { color: COLORS.white, fontSize: 15, fontWeight: "800" },
    cancelButton: { alignItems: "center", justifyContent: "center", minHeight: 34 },
    cancelButtonText: { color: COLORS.muted, fontWeight: "700", fontSize: 13 },
    libraryShortcut: { minHeight: 46, paddingHorizontal: 13, flexDirection: "row-reverse", alignItems: "center", gap: 9, borderRadius: 14, backgroundColor: COLORS.pale, borderWidth: 1, borderColor: COLORS.border },
    libraryShortcutText: { flex: 1, color: COLORS.teal, fontSize: 13, fontWeight: "800", textAlign: "right" },
    libraryBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(17, 41, 38, 0.38)" },
    libraryPanel: { maxHeight: "78%", minHeight: 280, backgroundColor: COLORS.paper, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 14, paddingBottom: 20 },
    libraryHeader: { paddingHorizontal: 19, flexDirection: "row-reverse", alignItems: "center", gap: 12, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: COLORS.border },
    libraryTitle: { color: COLORS.ink, fontSize: 18, fontWeight: "900", textAlign: "right" },
    libraryList: { flexGrow: 0 },
    libraryListContent: { paddingHorizontal: 16, paddingVertical: 12, gap: 9 },
    savedDrugRow: { minHeight: 70, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: COLORS.white, borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, flexDirection: "row-reverse", alignItems: "center", gap: 10 },
    savedDrugArrow: { width: 30, height: 30, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.pale },
    savedDrugInfo: { flex: 1, alignItems: "flex-end" },
    savedDrugName: { color: COLORS.ink, fontSize: 14, fontWeight: "800", textAlign: "right" },
    savedDrugMeta: { color: COLORS.muted, fontSize: 12, textAlign: "right", marginTop: 3 },
    savedDrugPrice: { color: COLORS.teal, fontSize: 12, fontWeight: "600", fontVariant: ["tabular-nums"], textAlign: "right" },
    savedDrugUnit: { color: COLORS.muted, fontSize: 12, fontWeight: "600" },
    pressed: { opacity: 0.8, transform: [{ scale: 0.99 }] },
});
