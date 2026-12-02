import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { DawacostColors as C } from "@/constants/dawacost-theme";
import { calculateAdmissionDay, type MedicationCourse, type MedicationVersionStatus } from "@/lib/domain-v2";
import { getAdmissionBundle, hasManagerSession, localApiRequest, managerLogin, verifyManagerSession, type AdmissionBundle } from "@/lib/local-api-client";
import { parseNumericInput } from "@/lib/calculator";
const isoToday = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const fmtDate = (value: string | null) => {
    if (!value)
        return "مستمرة";
    const [y, m, d] = value.split("-");
    return `${d}/${m}/${y}`;
};
const fmtMoney = (value: number) => `${new Intl.NumberFormat("ar-EG", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)} ج.م`;
function parseDate(value: string) {
    const input = value.trim().replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 1776));
    if (/^\d{4}-\d{2}-\d{2}$/.test(input))
        return input;
    const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(input);
    if (!match)
        throw new Error("أدخل التاريخ بصيغة يوم/شهر/سنة");
    return `${match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}`;
}
function InputField({ label, value, onChangeText, placeholder, keyboardType = "default" }: {
    label: string;
    value: string;
    onChangeText: (value: string) => void;
    placeholder?: string;
    keyboardType?: "default" | "decimal-pad" | "numeric";
}) {
    return <View style={styles.field}><Text style={styles.label}>{label}</Text><TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={C.muted} keyboardType={keyboardType} style={styles.input}/></View>;
}
export default function AdmissionScreen() {
    const { admissionId: rawId } = useLocalSearchParams<{
        admissionId: string;
    }>();
    const admissionId = Array.isArray(rawId) ? rawId[0] : rawId;
    const router = useRouter();
    const [bundle, setBundle] = useState<AdmissionBundle | null>(null);
    const [loading, setLoading] = useState(true);
    const [offline, setOffline] = useState(false);
    const [managerUnlocked, setManagerUnlocked] = useState(false);
    const [accessVisible, setAccessVisible] = useState(false);
    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [courseVisible, setCourseVisible] = useState(false);
    const [versionVisible, setVersionVisible] = useState(false);
    const [rateVisible, setRateVisible] = useState(false);
    const [locationVisible, setLocationVisible] = useState(false);
    const [locationDate, setLocationDate] = useState(isoToday());
    const [locationDepartment, setLocationDepartment] = useState("");
    const [locationWard, setLocationWard] = useState("");
    const [dischargeVisible, setDischargeVisible] = useState(false);
    const [selectedCourse, setSelectedCourse] = useState<MedicationCourse | null>(null);
    const [courseNameAr, setCourseNameAr] = useState("");
    const [courseNameEn, setCourseNameEn] = useState("");
    const [dosageForm, setDosageForm] = useState("");
    const [effectiveFrom, setEffectiveFrom] = useState(isoToday());
    const [concentration, setConcentration] = useState("");
    const [dose, setDose] = useState("1");
    const [times, setTimes] = useState("1");
    const [cost, setCost] = useState("0");
    const [packPrice, setPackPrice] = useState("");
    const [unitsPerPack, setUnitsPerPack] = useState("");
    const [dosageUnit, setDosageUnit] = useState("قرص");
    const [note, setNote] = useState("");
    const [versionStatus, setVersionStatus] = useState<MedicationVersionStatus>("active");
    const [eventAction, setEventAction] = useState<"modified" | "replaced" | "date_corrected">("modified");
    const [rateDate, setRateDate] = useState(isoToday());
    const [rateValue, setRateValue] = useState("0");
    const [dischargeDate, setDischargeDate] = useState(isoToday());
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState("");
    const fetchAdmission = useCallback(async () => {
        if (!admissionId)
            return null;
        const result = await getAdmissionBundle(admissionId);
        const hasToken = await hasManagerSession();
        return { result, unlocked: hasToken ? await verifyManagerSession() : false };
    }, [admissionId]);
    const applyAdmission = useCallback((loaded: Awaited<ReturnType<typeof fetchAdmission>>) => {
        if (loaded) {
            setBundle(loaded.result.data);
            setOffline(loaded.result.offline);
            setManagerUnlocked(loaded.unlocked);
        }
        setLoading(false);
    }, []);
    const refresh = useCallback(async () => { setLoading(true); applyAdmission(await fetchAdmission()); }, [fetchAdmission, applyAdmission]);
    useEffect(() => {
        let alive = true;
        fetchAdmission().then((loaded) => { if (alive)
            applyAdmission(loaded); });
        return () => { alive = false; };
    }, [fetchAdmission, applyAdmission]);
    const isOpen = bundle?.admission.status === "open";
    const todayCost = useMemo(() => {
        if (!bundle)
            return null;
        return calculateAdmissionDay(isoToday(), bundle.admission, bundle.versions, bundle.serviceRates);
    }, [bundle]);
    const currentLocation = useMemo(() => {
        if (!bundle)
            return { department: "", ward: "" };
        const today = isoToday();
        return [...bundle.locations].filter((location) => location.effectiveFrom <= today && (!location.effectiveTo || location.effectiveTo >= today))
            .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0] ?? { department: bundle.admission.department, ward: bundle.admission.ward };
    }, [bundle]);
    const currentRate = useMemo(() => {
        if (!bundle)
            return 0;
        const today = isoToday();
        return [...bundle.serviceRates].filter((rate) => rate.effectiveFrom <= today && (!rate.effectiveTo || rate.effectiveTo >= today)).sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0]?.ratePercent ?? 0;
    }, [bundle]);
    const openVersion = (course: MedicationCourse) => {
        const previous = bundle?.versions.filter((version) => version.courseId === course.id).sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0];
        setSelectedCourse(course);
        setEffectiveFrom(isoToday());
        setConcentration(previous?.concentration ?? "");
        setDose(String(previous?.dosePerAdministration ?? 1));
        setTimes(String(previous?.administrationsPerDay ?? 1));
        setCost(String(previous?.costPerUnit ?? 0));
        setPackPrice(previous?.referencePricePerPack == null ? "" : String(previous.referencePricePerPack));
        setUnitsPerPack(previous?.unitsPerPack == null ? "" : String(previous.unitsPerPack));
        setDosageUnit(previous?.dosageUnit ?? course.dosageForm ?? "وحدة");
        setNote("");
        setVersionStatus("active");
        setEventAction(previous ? "modified" : "modified");
        setVersionVisible(true);
    };
    const createCourse = async () => {
        if (!courseNameAr.trim() && !courseNameEn.trim()) {
            setMessage("أدخل اسم الدواء بالعربية أو الإنجليزية");
            return;
        }
        setBusy(true);
        try {
            const result = await localApiRequest<{
                course: MedicationCourse;
            }>(`/api/admissions/${encodeURIComponent(admissionId)}/courses`, {
                method: "POST", body: JSON.stringify({ nameAr: courseNameAr, nameEn: courseNameEn, dosageForm }),
            }, true);
            setCourseVisible(false);
            setCourseNameAr("");
            setCourseNameEn("");
            setDosageForm("");
            await refresh();
            openVersion(result.course);
        }
        catch (error) {
            setMessage(error instanceof Error ? error.message : "تعذر إضافة الدواء");
        }
        finally {
            setBusy(false);
        }
    };
    const saveVersion = async () => {
        if (!selectedCourse)
            return;
        const payload = {
            effectiveFrom: parseDate(effectiveFrom), concentration,
            dosePerAdministration: parseNumericInput(dose), administrationsPerDay: parseNumericInput(times),
            costPerUnit: parseNumericInput(cost), referencePricePerPack: packPrice.trim() ? parseNumericInput(packPrice) : null,
            unitsPerPack: unitsPerPack.trim() ? parseNumericInput(unitsPerPack) : null,
            dosageUnit, note, status: versionStatus, eventType: eventAction,
        };
        if (![payload.dosePerAdministration, payload.administrationsPerDay, payload.costPerUnit].every((n) => Number.isFinite(n) && n >= 0)) {
            setMessage("راجع الجرعة والمرات والسعر؛ يجب أن تكون أرقامًا غير سالبة");
            return;
        }
        if (payload.referencePricePerPack !== null && (!Number.isFinite(payload.referencePricePerPack) || payload.referencePricePerPack < 0)) {
            setMessage("سعر العبوة غير صالح");
            return;
        }
        if (payload.unitsPerPack !== null && (!Number.isFinite(payload.unitsPerPack) || payload.unitsPerPack <= 0)) {
            setMessage("عدد الوحدات في العبوة يجب أن يكون أكبر من صفر");
            return;
        }
        setBusy(true);
        try {
            const preview = await localApiRequest<any>(`/api/courses/${encodeURIComponent(selectedCourse.id)}/versions/preview`, { method: "POST", body: JSON.stringify(payload) }, true);
            if (!preview.accepted) {
                Alert.alert("تعارض في تاريخ العلاج", (preview.conflicts ?? ["يوجد تعارض في الفترات"]).join("\n"));
                return;
            }
            await localApiRequest(`/api/courses/${encodeURIComponent(selectedCourse.id)}/versions`, { method: "POST", body: JSON.stringify(payload) }, true);
            setVersionVisible(false);
            setMessage("تم حفظ إصدار العلاج مع الاحتفاظ بالإصدارات السابقة.");
            await refresh();
        }
        catch (error) {
            setMessage(error instanceof Error ? error.message : "تعذر حفظ العلاج");
        }
        finally {
            setBusy(false);
        }
    };
    const saveLocation = async () => {
        setBusy(true);
        try {
            const payload = { effectiveFrom: parseDate(locationDate), department: locationDepartment, ward: locationWard };
            const preview = await localApiRequest<any>(`/api/admissions/${encodeURIComponent(admissionId)}/locations/preview`, { method: "POST", body: JSON.stringify(payload) }, true);
            if (!preview.accepted) {
                Alert.alert("تعارض في تاريخ الانتقال", (preview.conflicts ?? []).join("\n"));
                return;
            }
            await localApiRequest(`/api/admissions/${encodeURIComponent(admissionId)}/locations`, { method: "POST", body: JSON.stringify(payload) }, true);
            setLocationVisible(false);
            setMessage("تم تسجيل انتقال القسم/الجناح مع الاحتفاظ بالموقع السابق في التاريخ.");
            await refresh();
        }
        catch (error) {
            setMessage(error instanceof Error ? error.message : "تعذر تسجيل الانتقال");
        }
        finally {
            setBusy(false);
        }
    };
    const saveRate = async () => {
        const rate = parseNumericInput(rateValue);
        if (!Number.isFinite(rate) || rate < 0) {
            setMessage("نسبة الخدمة يجب أن تكون رقمًا غير سالب");
            return;
        }
        setBusy(true);
        try {
            const payload = { effectiveFrom: parseDate(rateDate), ratePercent: rate };
            const preview = await localApiRequest<any>(`/api/admissions/${encodeURIComponent(admissionId)}/service-rates/preview`, { method: "POST", body: JSON.stringify(payload) }, true);
            if (!preview.accepted) {
                Alert.alert("تعارض في نسبة الخدمة", (preview.conflicts ?? []).join("\n"));
                return;
            }
            await localApiRequest(`/api/admissions/${encodeURIComponent(admissionId)}/service-rates`, { method: "POST", body: JSON.stringify(payload) }, true);
            setRateVisible(false);
            setMessage("تم حفظ نسبة الخدمة بتاريخ سريانها، دون تعديل الفترات السابقة.");
            await refresh();
        }
        catch (error) {
            setMessage(error instanceof Error ? error.message : "تعذر حفظ نسبة الخدمة");
        }
        finally {
            setBusy(false);
        }
    };
    const discharge = async () => {
        setBusy(true);
        try {
            const date = parseDate(dischargeDate);
            await localApiRequest(`/api/admissions/${encodeURIComponent(admissionId)}/discharge`, { method: "PATCH", body: JSON.stringify({ dischargedOn: date }) }, true);
            setDischargeVisible(false);
            setMessage("تم إغلاق الإقامة. لن تُحسب تكلفة بعد تاريخ الخروج.");
            await refresh();
        }
        catch (error) {
            setMessage(error instanceof Error ? error.message : "تعذر تسجيل الخروج");
        }
        finally {
            setBusy(false);
        }
    };
    const loginManager = async () => {
        setBusy(true);
        try {
            await managerLogin(username, password);
            setManagerUnlocked(true);
            setAccessVisible(false);
            setPassword("");
            await refresh();
        }
        catch (error) {
            setMessage(error instanceof Error ? error.message : "تعذر تسجيل الدخول");
        }
        finally {
            setBusy(false);
        }
    };
    if (loading)
        return <View style={styles.loading}><ActivityIndicator color={C.teal}/><Text style={styles.muted}>جارٍ تحميل الإقامة...</Text></View>;
    if (!bundle)
        return <SafeAreaView style={styles.safe}><View style={styles.empty}><Text style={styles.title}>الإقامة غير متاحة</Text><Pressable onPress={() => router.back()}><Text style={styles.link}>عودة</Text></Pressable></View></SafeAreaView>;
    if (Platform.OS === "web" && !managerUnlocked)
        return <SafeAreaView style={styles.safe}><View style={styles.empty}><Ionicons name="lock-closed" size={28} color={C.teal}/><Text style={styles.title}>تسجيل دخول المدير مطلوب</Text><Pressable onPress={() => setAccessVisible(true)} style={styles.primary}><Text style={styles.primaryText}>تسجيل الدخول</Text></Pressable><Pressable onPress={() => router.back()}><Text style={styles.link}>عودة</Text></Pressable></View><Modal visible={accessVisible} transparent animationType="fade"><View style={styles.overlay}><View style={styles.modal}><Text style={styles.modalTitle}>تسجيل دخول المدير</Text><InputField label="اسم المستخدم" value={username} onChangeText={setUsername}/><InputField label="كلمة المرور" value={password} onChangeText={setPassword}/><Pressable style={styles.primary} onPress={loginManager}><Text style={styles.primaryText}>تأكيد</Text></Pressable></View></View></Modal></SafeAreaView>;
    return (<SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.page}>
        <View style={styles.top}><Pressable onPress={() => router.back()} style={styles.back}><Ionicons name="arrow-forward" size={20} color={C.deep}/></Pressable><Text style={styles.topTitle}>تفاصيل الإقامة</Text><View style={{ width: 40 }}/></View>
        <View style={styles.admissionHero}><View style={styles.heroTop}><View style={[styles.status, isOpen ? styles.open : styles.closed]}><Text style={[styles.statusText, { color: isOpen ? C.teal : C.muted }]}>{isOpen ? "إقامة مستمرة" : "إقامة مغلقة"}</Text></View><Text style={styles.heroHeading}>الإقامة العلاجية</Text></View><Text style={styles.heroDates}>{`${fmtDate(bundle.admission.admittedOn)} — ${fmtDate(bundle.admission.dischargedOn)}`}</Text><Text style={styles.heroLocation}>{`${currentLocation.department || "قسم غير محدد"}${currentLocation.ward ? ` · ${currentLocation.ward}` : ""}`}</Text></View>
        {offline ? <View style={styles.offline}><Ionicons name="cloud-offline-outline" size={16} color={C.red}/><Text style={styles.offlineText}>وضع عرض دون اتصال؛ التعديل غير متاح حتى الاتصال بالمضيف.</Text></View> : null}
        <View style={styles.costCard}><Text style={styles.costLabel}>التكلفة اليومية حسب العلاج الموصوف</Text><Text style={styles.costValue}>{fmtMoney(todayCost?.finalTotal ?? 0)}</Text><View style={styles.costDetails}><Text style={styles.costMeta}>{`الأدوية: ${fmtMoney(todayCost?.medicationSubtotal ?? 0)}`}</Text><Text style={styles.costMeta}>{`الخدمة (${todayCost?.serviceRatePercent ?? currentRate}%): ${fmtMoney(todayCost?.serviceAmount ?? 0)}`}</Text></View></View>

        <View style={styles.sectionHead}><View><Text style={styles.sectionTitle}>القسم والجناح</Text><Text style={styles.muted}>توزيع الإقامة حسب تاريخ الانتقال</Text></View>{managerUnlocked && isOpen && !offline ? <Pressable style={styles.smallOutline} onPress={() => { setLocationDate(isoToday()); setLocationDepartment(currentLocation.department); setLocationWard(currentLocation.ward); setLocationVisible(true); }}><Text style={styles.editText}>تسجيل انتقال</Text></Pressable> : null}</View>
        {bundle.locations.map((location) => <View key={location.id} style={styles.rateRow}><View><Text style={styles.rateValue}>{location.department || "قسم غير محدد"}{location.ward ? ` / ${location.ward}` : ""}</Text><Text style={styles.versionStatus}>{`${fmtDate(location.effectiveFrom)} — ${fmtDate(location.effectiveTo)}`}</Text></View></View>)}

        <View style={styles.sectionHead}><View><Text style={styles.sectionTitle}>خطة العلاج المستمرة</Text><Text style={styles.muted}>كل دواء له خط زمني مستقل وإصدارات محفوظة</Text></View>{managerUnlocked && isOpen && !offline ? <Pressable style={styles.addButton} onPress={() => setCourseVisible(true)}><Ionicons name="add" size={17} color={C.white}/><Text style={styles.addText}>إضافة دواء</Text></Pressable> : null}</View>
        {bundle.courses.length === 0 ? <View style={styles.empty}><Ionicons name="medkit-outline" size={27} color={C.teal}/><Text style={styles.title}>لم يُسجل علاج لهذه الإقامة</Text><Text style={styles.muted}>أدخل العلاج الذي سيُعطى في هذه الإقامة. لا يُستعاد علاج الإقامة السابقة تلقائيًا.</Text></View> : bundle.courses.map((course) => {
            const versions = bundle.versions.filter((version) => version.courseId === course.id).sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
            const current = versions.find((version) => version.effectiveFrom <= isoToday() && (!version.effectiveTo || version.effectiveTo >= isoToday()));
            return <View key={course.id} style={styles.courseCard}><View style={styles.courseHeader}><View style={{ flex: 1 }}><Text style={styles.courseName}>{course.nameAr || course.nameEn}</Text>{course.nameAr && course.nameEn ? <Text style={styles.courseEnglish}>{course.nameEn}</Text> : null}<Text style={styles.courseForm}>{course.dosageForm || "الشكل الدوائي غير محدد"}</Text></View><View style={[styles.status, current?.status === "active" ? styles.open : styles.closed]}><Text style={[styles.statusText, { color: current?.status === "active" ? C.teal : C.muted }]}>{current?.status === "active" ? "نشط" : current?.status === "paused" ? "موقوف مؤقتًا" : current?.status === "stopped" ? "متوقف" : "لا يوجد إصدار حالي"}</Text></View></View>
            {versions.length === 0 ? <Text style={styles.muted}>لم يُسجل إصدار علاج بعد.</Text> : versions.map((version) => <View key={version.id} style={styles.versionRow}><View style={styles.versionDate}><Text style={styles.versionDateText}>{`${fmtDate(version.effectiveFrom)} — ${fmtDate(version.effectiveTo)}`}</Text><Text style={styles.versionStatus}>{version.status === "active" ? "نشط" : version.status === "paused" ? "إيقاف مؤقت" : "إيقاف نهائي"}</Text></View><Text style={styles.versionText}>{`${version.concentration || "تركيز غير محدد"} · جرعة ${version.dosePerAdministration} ${version.dosageUnit || "وحدة"} · ${version.administrationsPerDay} مرة/يوم`}</Text><Text style={styles.versionText}>{`سعر الوحدة: ${fmtMoney(version.costPerUnit)} · تكلفة اليوم: ${fmtMoney(version.status === "active" ? version.dosePerAdministration * version.administrationsPerDay * version.costPerUnit : 0)}`}</Text>{version.note ? <Text style={styles.versionNote}>{version.note}</Text> : null}</View>)}
            {managerUnlocked && isOpen && !offline ? <Pressable style={styles.editButton} onPress={() => openVersion(course)}><Ionicons name="create-outline" size={16} color={C.teal}/><Text style={styles.editText}>إضافة تغيير بتاريخ سريان</Text></Pressable> : null}
          </View>;
        })}

        <View style={styles.sectionHead}><View><Text style={styles.sectionTitle}>نسبة الخدمة</Text><Text style={styles.muted}>تُحسب على إجمالي الأدوية فقط</Text></View>{managerUnlocked && isOpen && !offline ? <Pressable style={styles.smallOutline} onPress={() => { setRateDate(isoToday()); setRateValue(String(currentRate)); setRateVisible(true); }}><Text style={styles.editText}>تعديل النسبة</Text></Pressable> : null}</View>
        {bundle.serviceRates.map((rate) => <View key={rate.id} style={styles.rateRow}><Text style={styles.rateValue}>{`${rate.ratePercent}%`}</Text><Text style={styles.rateDate}>{`${fmtDate(rate.effectiveFrom)} — ${fmtDate(rate.effectiveTo)}`}</Text></View>)}

        <View style={styles.sectionHead}><Text style={styles.sectionTitle}>سجل التغييرات</Text></View>
        {bundle.events.length === 0 ? <Text style={styles.muted}>لا توجد تغييرات مسجلة بعد.</Text> : [...bundle.events].reverse().map((event) => <View key={event.id} style={styles.eventRow}><Text style={styles.eventDate}>{fmtDate(event.effectiveDate)}</Text><View style={{ flex: 1 }}><Text style={styles.eventSummary}>{event.summary}</Text><Text style={styles.eventMeta}>{`سُجل في ${new Date(event.recordedAt).toLocaleString("ar-EG")}`}</Text></View></View>)}

        {managerUnlocked && isOpen && !offline ? <Pressable style={styles.dischargeButton} onPress={() => { setDischargeDate(isoToday()); setDischargeVisible(true); }}><Ionicons name="log-out-outline" size={17} color={C.red}/><Text style={styles.dischargeText}>تسجيل خروج المريض وإغلاق الإقامة</Text></Pressable> : null}
        {message ? <Text style={styles.message}>{message}</Text> : null}
        <Text style={styles.footer}>Prepared by Ahmad Ramadan</Text>
      </ScrollView>

      <Modal visible={courseVisible} transparent animationType="slide" onRequestClose={() => setCourseVisible(false)}><View style={styles.overlay}><ScrollView contentContainerStyle={styles.modalScroll}><View style={styles.modal}><Text style={styles.modalTitle}>إضافة دواء إلى الإقامة</Text><InputField label="اسم الدواء بالعربية" value={courseNameAr} onChangeText={setCourseNameAr}/><InputField label="Medicine name (English)" value={courseNameEn} onChangeText={setCourseNameEn}/><InputField label="الشكل الدوائي" value={dosageForm} onChangeText={setDosageForm} placeholder="أقراص، أمبول، شراب..."/><Pressable style={styles.primary} onPress={createCourse} disabled={busy}><Text style={styles.primaryText}>{busy ? "جارٍ الحفظ..." : "حفظ الدواء والمتابعة للجرعة"}</Text></Pressable><Pressable onPress={() => setCourseVisible(false)}><Text style={styles.cancel}>إلغاء</Text></Pressable></View></ScrollView></View></Modal>

      <Modal visible={versionVisible} transparent animationType="slide" onRequestClose={() => setVersionVisible(false)}><View style={styles.overlay}><ScrollView contentContainerStyle={styles.modalScroll}><View style={styles.modal}><Text style={styles.modalTitle}>إصدار العلاج / تغيير جزئي</Text><Text style={styles.hint}>الدواء: {selectedCourse?.nameAr || selectedCourse?.nameEn}</Text><InputField label="تاريخ بداية السريان (يوم/شهر/سنة)" value={effectiveFrom} onChangeText={setEffectiveFrom} placeholder="02/12/2026"/><InputField label="تركيز المنتج" value={concentration} onChangeText={setConcentration} placeholder="500 mg"/><InputField label="الجرعة في المرة الواحدة" value={dose} onChangeText={setDose} keyboardType="decimal-pad"/><InputField label="عدد مرات الاستخدام يوميًا" value={times} onChangeText={setTimes} keyboardType="decimal-pad"/><InputField label="سعر الوحدة المستخدمة" value={cost} onChangeText={setCost} keyboardType="decimal-pad"/><InputField label="سعر العبوة المرجعي (اختياري)" value={packPrice} onChangeText={setPackPrice} keyboardType="decimal-pad"/><InputField label="عدد الوحدات في العبوة (اختياري)" value={unitsPerPack} onChangeText={setUnitsPerPack} keyboardType="decimal-pad"/><InputField label="وحدة الجرعة" value={dosageUnit} onChangeText={setDosageUnit} placeholder="قرص / مل / أمبول"/><InputField label="ملاحظة" value={note} onChangeText={setNote} placeholder="سبب التغيير (اختياري)"/>
          <Text style={styles.label}>حالة العلاج بعد تاريخ السريان</Text><View style={styles.choiceRow}>{(["active", "paused", "stopped"] as MedicationVersionStatus[]).map((status) => <Pressable key={status} onPress={() => setVersionStatus(status)} style={[styles.choice, versionStatus === status && styles.choiceSelected]}><Text style={[styles.choiceText, versionStatus === status && styles.choiceTextSelected]}>{status === "active" ? "نشط" : status === "paused" ? "إيقاف مؤقت" : "إيقاف نهائي"}</Text></Pressable>)}</View>
          <Text style={styles.label}>نوع التغيير</Text><View style={styles.choiceRow}>{(["modified", "replaced", "date_corrected"] as const).map((action) => <Pressable key={action} onPress={() => setEventAction(action)} style={[styles.choice, eventAction === action && styles.choiceSelected]}><Text style={[styles.choiceText, eventAction === action && styles.choiceTextSelected]}>{action === "modified" ? "تعديل" : action === "replaced" ? "استبدال" : "تصحيح تاريخ"}</Text></Pressable>)}</View>
          <View style={styles.note}><Ionicons name="information-circle-outline" size={16} color={C.teal}/><Text style={styles.noteText}>سيُنهي النظام الإصدار السابق في اليوم السابق لبداية هذا الإصدار، ويحفظ القيم القديمة كما كانت.</Text></View><Pressable style={styles.primary} onPress={saveVersion} disabled={busy}><Text style={styles.primaryText}>{busy ? "جارٍ الحفظ..." : "معاينة التعارضات والحفظ"}</Text></Pressable><Pressable onPress={() => setVersionVisible(false)}><Text style={styles.cancel}>إلغاء</Text></Pressable></View></ScrollView></View></Modal>

      <Modal visible={locationVisible} transparent animationType="slide" onRequestClose={() => setLocationVisible(false)}><View style={styles.overlay}><View style={styles.modal}><Text style={styles.modalTitle}>تسجيل انتقال قسم أو جناح</Text><InputField label="تاريخ بداية الموقع الجديد" value={locationDate} onChangeText={setLocationDate} placeholder="02/12/2026"/><InputField label="القسم الجديد" value={locationDepartment} onChangeText={setLocationDepartment} placeholder="اسم القسم"/><InputField label="الجناح الجديد" value={locationWard} onChangeText={setLocationWard} placeholder="اسم الجناح"/><Text style={styles.hint}>سيظل الموقع السابق محسوبًا حتى اليوم السابق لتاريخ الانتقال.</Text><Pressable style={styles.primary} onPress={saveLocation} disabled={busy}><Text style={styles.primaryText}>{busy ? "جارٍ الحفظ..." : "معاينة وحفظ الانتقال"}</Text></Pressable><Pressable onPress={() => setLocationVisible(false)}><Text style={styles.cancel}>إلغاء</Text></Pressable></View></View></Modal>

      <Modal visible={rateVisible} transparent animationType="slide" onRequestClose={() => setRateVisible(false)}><View style={styles.overlay}><View style={styles.modal}><Text style={styles.modalTitle}>تغيير نسبة الخدمة</Text><InputField label="تاريخ بداية السريان" value={rateDate} onChangeText={setRateDate} placeholder="02/12/2026"/><InputField label="نسبة الخدمة (%)" value={rateValue} onChangeText={setRateValue} keyboardType="decimal-pad"/><Text style={styles.hint}>لن تتغير نسبة الأيام السابقة؛ ستبدأ النسبة الجديدة من التاريخ المحدد.</Text><Pressable style={styles.primary} onPress={saveRate} disabled={busy}><Text style={styles.primaryText}>{busy ? "جارٍ الحفظ..." : "معاينة وحفظ النسبة"}</Text></Pressable><Pressable onPress={() => setRateVisible(false)}><Text style={styles.cancel}>إلغاء</Text></Pressable></View></View></Modal>

      <Modal visible={dischargeVisible} transparent animationType="slide" onRequestClose={() => setDischargeVisible(false)}><View style={styles.overlay}><View style={styles.modal}><Text style={styles.modalTitle}>تسجيل خروج المريض</Text><InputField label="تاريخ الخروج" value={dischargeDate} onChangeText={setDischargeDate} placeholder="02/12/2026"/><Text style={styles.hint}>سيتم احتساب يوم الخروج ضمن الإقامة، ولن تُحسب أي تكلفة بعده. سيظل العلاج وسجل الإقامة محفوظين.</Text><Pressable style={styles.danger} onPress={discharge} disabled={busy}><Text style={styles.primaryText}>{busy ? "جارٍ الإغلاق..." : "تأكيد الخروج"}</Text></Pressable><Pressable onPress={() => setDischargeVisible(false)}><Text style={styles.cancel}>إلغاء</Text></Pressable></View></View></Modal>

      {Platform.OS !== "web" && !managerUnlocked ? <Pressable style={styles.unlockFab} onPress={() => setAccessVisible(true)}><Ionicons name="lock-closed-outline" size={16} color={C.white}/><Text style={styles.unlockText}>تفعيل التعديل</Text></Pressable> : null}
      <Modal visible={accessVisible} transparent animationType="fade" onRequestClose={() => setAccessVisible(false)}><View style={styles.overlay}><View style={styles.modal}><Text style={styles.modalTitle}>تسجيل دخول المدير</Text><InputField label="اسم المستخدم" value={username} onChangeText={setUsername}/><InputField label="كلمة المرور" value={password} onChangeText={setPassword}/><Pressable style={styles.primary} onPress={loginManager} disabled={busy}><Text style={styles.primaryText}>تأكيد</Text></Pressable><Pressable onPress={() => setAccessVisible(false)}><Text style={styles.cancel}>إلغاء</Text></Pressable></View></View></Modal>
    </SafeAreaView>);
}
const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: C.paper }, page: { padding: 17, paddingBottom: 45, maxWidth: 980, width: "100%", alignSelf: "center" }, top: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }, back: { width: 40, height: 40, borderRadius: 13, backgroundColor: C.white, borderWidth: 1, borderColor: C.border, alignItems: "center", justifyContent: "center" }, topTitle: { color: C.ink, fontSize: 17, fontWeight: "900" }, admissionHero: { backgroundColor: C.deep, borderRadius: 20, padding: 19, marginBottom: 13 }, heroTop: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" }, heroHeading: { color: C.white, fontSize: 19, fontWeight: "900" }, heroDates: { color: "#D5E4DB", fontSize: 14, textAlign: "right", marginTop: 15, fontWeight: "700" }, heroLocation: { color: "#B8CEC2", fontSize: 11, textAlign: "right", marginTop: 6 }, status: { borderRadius: 20, paddingHorizontal: 9, paddingVertical: 5 }, open: { backgroundColor: C.pale }, closed: { backgroundColor: C.soft }, statusText: { fontSize: 10, fontWeight: "900" }, costCard: { backgroundColor: C.white, borderRadius: 17, borderWidth: 1, borderColor: C.border, padding: 16, marginBottom: 24 }, costLabel: { color: C.muted, fontSize: 11, textAlign: "right" }, costValue: { color: C.deep, fontSize: 27, fontWeight: "900", textAlign: "right", marginTop: 5 }, costDetails: { flexDirection: "row-reverse", justifyContent: "space-between", borderTopWidth: 1, borderColor: C.border, marginTop: 12, paddingTop: 10 }, costMeta: { color: C.muted, fontSize: 10 }, sectionHead: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", marginTop: 17, marginBottom: 12 }, sectionTitle: { color: C.ink, fontSize: 16, fontWeight: "900", textAlign: "right" }, muted: { color: C.muted, fontSize: 10, textAlign: "right", marginTop: 4, lineHeight: 17 }, addButton: { flexDirection: "row-reverse", alignItems: "center", gap: 4, backgroundColor: C.teal, borderRadius: 12, paddingHorizontal: 11, paddingVertical: 9 }, addText: { color: C.white, fontSize: 11, fontWeight: "900" }, courseCard: { backgroundColor: C.white, borderRadius: 17, borderWidth: 1, borderColor: C.border, padding: 14, marginBottom: 11 }, courseHeader: { flexDirection: "row-reverse", alignItems: "flex-start", justifyContent: "space-between", gap: 10, marginBottom: 9 }, courseName: { color: C.ink, fontSize: 15, fontWeight: "900", textAlign: "right" }, courseEnglish: { color: C.muted, fontSize: 11, textAlign: "right", marginTop: 3 }, courseForm: { color: C.teal, fontSize: 10, textAlign: "right", marginTop: 5 }, versionRow: { borderTopWidth: 1, borderColor: C.border, paddingVertical: 10 }, versionDate: { flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" }, versionDateText: { color: C.deep, fontSize: 11, fontWeight: "800" }, versionStatus: { color: C.muted, fontSize: 9 }, versionText: { color: C.ink, fontSize: 11, textAlign: "right", marginTop: 6 }, versionNote: { color: C.muted, fontSize: 10, textAlign: "right", marginTop: 5 }, editButton: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 6, borderTopWidth: 1, borderColor: C.border, paddingTop: 11, marginTop: 2 }, editText: { color: C.teal, fontSize: 11, fontWeight: "900" }, smallOutline: { borderWidth: 1, borderColor: C.border, borderRadius: 11, paddingHorizontal: 10, paddingVertical: 8 }, rateRow: { flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center", backgroundColor: C.white, borderWidth: 1, borderColor: C.border, borderRadius: 12, padding: 12, marginBottom: 7 }, rateValue: { color: C.deep, fontSize: 13, fontWeight: "900" }, rateDate: { color: C.muted, fontSize: 10 }, eventRow: { flexDirection: "row-reverse", alignItems: "center", gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderColor: C.border }, eventDate: { color: C.teal, fontSize: 10, fontWeight: "900" }, eventSummary: { color: C.ink, fontSize: 11, textAlign: "right", fontWeight: "800" }, eventMeta: { color: C.muted, fontSize: 9, textAlign: "right", marginTop: 4 }, dischargeButton: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 8, borderWidth: 1, borderColor: "#E9C7C3", backgroundColor: "#FBF0EE", borderRadius: 13, paddingVertical: 13, marginTop: 22 }, dischargeText: { color: C.red, fontSize: 12, fontWeight: "900" }, message: { color: C.teal, fontSize: 11, textAlign: "center", marginTop: 13, lineHeight: 18 }, footer: { color: C.muted, fontSize: 10, textAlign: "center", marginTop: 25 }, offline: { flexDirection: "row-reverse", alignItems: "center", gap: 8, backgroundColor: "#F8EFE5", borderRadius: 12, padding: 11 }, offlineText: { color: C.red, fontSize: 10, textAlign: "right", flex: 1 }, empty: { alignItems: "center", justifyContent: "center", backgroundColor: C.white, borderRadius: 17, borderWidth: 1, borderColor: C.border, padding: 25, gap: 9 }, title: { color: C.ink, fontSize: 15, fontWeight: "900", textAlign: "center" }, link: { color: C.teal, fontSize: 12, fontWeight: "900", marginTop: 10 }, loading: { flex: 1, backgroundColor: C.paper, alignItems: "center", justifyContent: "center", gap: 10 }, overlay: { flex: 1, backgroundColor: "rgba(18,34,29,0.4)", justifyContent: "center", padding: 15 }, modalScroll: { flexGrow: 1, justifyContent: "center", paddingVertical: 20 }, modal: { width: "100%", maxWidth: 500, alignSelf: "center", backgroundColor: C.white, borderRadius: 20, padding: 18 }, modalTitle: { color: C.ink, fontSize: 16, fontWeight: "900", textAlign: "right", marginBottom: 13 }, field: { marginBottom: 10 }, label: { color: C.ink, fontSize: 10, fontWeight: "900", textAlign: "right", marginBottom: 5 }, input: { height: 43, borderRadius: 11, borderWidth: 1, borderColor: C.border, backgroundColor: C.paper, paddingHorizontal: 11, color: C.ink, textAlign: "right", writingDirection: "rtl", fontSize: 12 }, hint: { color: C.muted, fontSize: 10, textAlign: "right", lineHeight: 17, marginBottom: 10 }, choiceRow: { flexDirection: "row-reverse", gap: 6, marginBottom: 12 }, choice: { flex: 1, borderWidth: 1, borderColor: C.border, borderRadius: 10, paddingVertical: 9, alignItems: "center" }, choiceSelected: { backgroundColor: C.pale, borderColor: C.teal }, choiceText: { color: C.muted, fontSize: 9, fontWeight: "800" }, choiceTextSelected: { color: C.deep }, note: { flexDirection: "row-reverse", alignItems: "center", gap: 7, backgroundColor: C.pale, borderRadius: 11, padding: 10, marginBottom: 12 }, noteText: { color: C.deep, fontSize: 10, textAlign: "right", flex: 1, lineHeight: 16 }, primary: { backgroundColor: C.teal, borderRadius: 12, paddingVertical: 12, alignItems: "center" }, primaryText: { color: C.white, fontSize: 12, fontWeight: "900" }, danger: { backgroundColor: C.red, borderRadius: 12, paddingVertical: 12, alignItems: "center" }, cancel: { color: C.muted, fontSize: 11, fontWeight: "800", textAlign: "center", marginTop: 12 }, unlockFab: { position: "absolute", bottom: 18, right: 17, flexDirection: "row-reverse", alignItems: "center", gap: 6, backgroundColor: C.deep, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 11 }, unlockText: { color: C.white, fontSize: 11, fontWeight: "900" },
});
