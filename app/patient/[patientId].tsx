import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { DawacostColors as C } from "@/constants/dawacost-theme";
import { getAdmissions, getPatients, hasManagerSession, localApiRequest, verifyManagerSession } from "@/lib/local-api-client";
import type { AdmissionRecord, PatientRecord } from "@/lib/domain-v2";
function parseDate(value: string): string {
    const input = value.trim().replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 1776));
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input);
    if (iso)
        return input;
    const local = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(input);
    if (local)
        return `${local[3]}-${local[2].padStart(2, "0")}-${local[1].padStart(2, "0")}`;
    throw new Error("أدخل التاريخ بصيغة يوم/شهر/سنة");
}
function formatDate(value: string | null) {
    if (!value)
        return "مستمرة";
    const [year, month, day] = value.split("-");
    return `${day}/${month}/${year}`;
}
export default function PatientProfileScreen() {
    const { patientId: rawId } = useLocalSearchParams<{
        patientId: string;
    }>();
    const patientId = Array.isArray(rawId) ? rawId[0] : rawId;
    const router = useRouter();
    const [patient, setPatient] = useState<PatientRecord | null>(null);
    const [admissions, setAdmissions] = useState<AdmissionRecord[]>([]);
    const [loading, setLoading] = useState(true);
    const [offline, setOffline] = useState(false);
    const [managerUnlocked, setManagerUnlocked] = useState(false);
    const [newAdmissionVisible, setNewAdmissionVisible] = useState(false);
    const [admittedOn, setAdmittedOn] = useState("");
    const [department, setDepartment] = useState("");
    const [ward, setWard] = useState("");
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState("");
    const [deleteTarget, setDeleteTarget] = useState<AdmissionRecord | null>(null);
    const fetchPatient = useCallback(async () => {
        if (!patientId)
            return null;
        const [patientsResult, admissionsResult, hasToken] = await Promise.all([getPatients(), getAdmissions(patientId), hasManagerSession()]);
        return { patientsResult, admissionsResult, unlocked: hasToken ? await verifyManagerSession() : false };
    }, [patientId]);
    const applyPatient = useCallback((loaded: Awaited<ReturnType<typeof fetchPatient>>) => {
        if (loaded) {
            setPatient(loaded.patientsResult.data.find((entry) => entry.id === patientId) ?? null);
            setAdmissions(loaded.admissionsResult.data);
            setOffline(loaded.patientsResult.offline || loaded.admissionsResult.offline);
            setManagerUnlocked(loaded.unlocked);
        }
        setLoading(false);
    }, [patientId]);
    const refresh = useCallback(async () => { setLoading(true); applyPatient(await fetchPatient()); }, [fetchPatient, applyPatient]);
    useEffect(() => {
        let alive = true;
        fetchPatient().then((loaded) => { if (alive)
            applyPatient(loaded); });
        return () => { alive = false; };
    }, [fetchPatient, applyPatient]);
    const createAdmission = async () => {
        try {
            const date = parseDate(admittedOn);
            setBusy(true);
            const result = await localApiRequest<{
                admission: AdmissionRecord;
            }>(`/api/patients/${encodeURIComponent(patientId)}/admissions`, {
                method: "POST", body: JSON.stringify({ admittedOn: date, department, ward }),
            }, true);
            setNewAdmissionVisible(false);
            setAdmittedOn("");
            setDepartment("");
            setWard("");
            setMessage("تم إنشاء إقامة جديدة. أدخل علاجها من صفحة الإقامة؛ لم يتم نسخ علاج سابق.");
            await refresh();
            router.push({ pathname: "/admission/[admissionId]", params: { admissionId: result.admission.id } });
        }
        catch (error) {
            setMessage(error instanceof Error ? error.message : "تعذر إنشاء الإقامة");
        }
        finally {
            setBusy(false);
        }
    };
    const deleteAdmission = async () => {
        if (!deleteTarget)
            return;
        setBusy(true);
        try {
            await localApiRequest(`/api/admissions/${encodeURIComponent(deleteTarget.id)}`, { method: "DELETE" }, true);
            setDeleteTarget(null);
            setMessage("تم حذف ورقة الإقامة وتوابعها من الدليل.");
            await refresh();
        }
        catch (error) {
            setMessage(error instanceof Error ? error.message : "تعذر حذف ورقة الإقامة");
        }
        finally {
            setBusy(false);
        }
    };
    if (loading)
        return <View style={styles.loading}><ActivityIndicator color={C.teal}/><Text style={styles.muted}>جارٍ تحميل ملف المريض...</Text></View>;
    if (!patient)
        return <SafeAreaView style={styles.safe}><View style={styles.empty}><Text style={styles.heading}>ملف المريض غير متاح</Text><Pressable onPress={() => router.back()}><Text style={styles.link}>العودة إلى دليل المرضى</Text></Pressable></View></SafeAreaView>;
    if (Platform.OS === "web" && !managerUnlocked)
        return <SafeAreaView style={styles.safe}><View style={styles.empty}><Ionicons name="lock-closed" size={27} color={C.teal}/><Text style={styles.heading}>يلزم تسجيل دخول المدير</Text><Text style={styles.muted}>ارجع إلى الصفحة الرئيسية وسجّل الدخول للمتابعة على Windows.</Text><Pressable onPress={() => router.back()}><Text style={styles.link}>العودة</Text></Pressable></View></SafeAreaView>;
    return (<SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.page}>
        <View style={styles.top}><Pressable onPress={() => router.back()} style={styles.back}><Ionicons name="arrow-forward" size={20} color={C.deep}/></Pressable><Text style={styles.topTitle}>ملف المريض</Text><View style={{ width: 40 }}/></View>
        <View style={styles.identity}><View style={styles.avatar}><Ionicons name="person" size={27} color={C.teal}/></View><Text style={styles.name}>{patient.fullName}</Text><Text style={styles.code}>كود المريض: {patient.patientCode}</Text><Text style={styles.caption}>الملف دائم؛ كل دخول للمستشفى يُسجّل كإقامة مستقلة.</Text></View>
        <View style={styles.sectionHead}><View><Text style={styles.heading}>سجل الإقامات</Text><Text style={styles.muted}>الإقامات السابقة والحالية محفوظة دون دمج</Text></View>{managerUnlocked ? <Pressable style={styles.addButton} onPress={() => { setAdmittedOn(""); setNewAdmissionVisible(true); }}><Ionicons name="add" size={17} color={C.white}/><Text style={styles.addText}>إقامة جديدة</Text></Pressable> : null}</View>
        {offline ? <View style={styles.offline}><Ionicons name="cloud-offline-outline" size={16} color={C.red}/><Text style={styles.offlineText}>تعرض البيانات المخزنة على الجهاز؛ تفاصيل الإقامات قد تحتاج اتصالًا بالمضيف لتحديثها.</Text></View> : null}
        {admissions.length === 0 ? <View style={styles.empty}><Ionicons name="bed-outline" size={28} color={C.teal}/><Text style={styles.heading}>لا توجد إقامات مسجلة</Text><Text style={styles.muted}>عند عودة المريض بعد خروجه، أنشئ إقامة جديدة. سيبدأ سجل العلاج فيها فارغًا.</Text></View> : admissions.map((admission) => (<View key={admission.id} style={styles.admissionCard}>
            <Pressable onPress={() => router.push({ pathname: "/admission/[admissionId]", params: { admissionId: admission.id } })} style={({ pressed }) => [styles.admissionMain, pressed && { opacity: 0.8 }]}>
              <View style={styles.admissionIcon}><Ionicons name="bed" size={19} color={C.teal}/></View><View style={styles.admissionInfo}><View style={styles.admissionTitleRow}><Text style={styles.admissionTitle}>إقامة {formatDate(admission.admittedOn)}</Text><View style={[styles.status, admission.status === "open" ? styles.statusOpen : styles.statusClosed]}><Text style={[styles.statusText, admission.status === "open" ? { color: C.teal } : { color: C.muted }]}>{admission.status === "open" ? "داخل المستشفى" : "غادر"}</Text></View></View><Text style={styles.detail}>{`الخروج: ${formatDate(admission.dischargedOn)} · ${admission.department || "قسم غير محدد"}${admission.ward ? ` / ${admission.ward}` : ""}`}</Text></View><Ionicons name="chevron-back" size={18} color={C.muted}/>
            </Pressable>
            {managerUnlocked ? <Pressable onPress={() => setDeleteTarget(admission)} style={styles.deleteButton} accessibilityRole="button" accessibilityLabel="حذف ورقة الإقامة"><Ionicons name="trash-outline" size={17} color={C.red}/></Pressable> : null}
          </View>))}
        {message ? <Text style={styles.message}>{message}</Text> : null}
        <Text style={styles.footer}>Prepared by Ahmad Ramadan</Text>
      </ScrollView>
      <Modal visible={newAdmissionVisible} transparent animationType="slide" onRequestClose={() => setNewAdmissionVisible(false)}><View style={styles.overlay}><View style={styles.modal}><Text style={styles.modalTitle}>تسجيل إقامة جديدة</Text><Text style={styles.label}>تاريخ الدخول (يوم/شهر/سنة)</Text><TextInput value={admittedOn} onChangeText={setAdmittedOn} placeholder="02/12/2026" placeholderTextColor={C.muted} style={styles.input}/><Text style={styles.label}>القسم</Text><TextInput value={department} onChangeText={setDepartment} placeholder="اسم القسم" placeholderTextColor={C.muted} style={styles.input}/><Text style={styles.label}>الجناح</Text><TextInput value={ward} onChangeText={setWard} placeholder="اسم الجناح (اختياري)" placeholderTextColor={C.muted} style={styles.input}/><View style={styles.note}><Ionicons name="information-circle-outline" size={17} color={C.teal}/><Text style={styles.noteText}>لن يتم استرجاع العلاج السابق تلقائيًا. ستدخل علاج الإقامة الجديدة بنفسك.</Text></View><Pressable style={styles.primary} onPress={createAdmission} disabled={busy}><Text style={styles.primaryText}>{busy ? "جارٍ الحفظ..." : "إنشاء الإقامة"}</Text></Pressable><Pressable onPress={() => setNewAdmissionVisible(false)}><Text style={styles.cancel}>إلغاء</Text></Pressable></View></View></Modal>
      <Modal visible={Boolean(deleteTarget)} transparent animationType="fade" onRequestClose={() => setDeleteTarget(null)}><View style={styles.overlay}><View style={styles.modal}><Text style={styles.modalTitle}>حذف ورقة الإقامة؟</Text><Text style={styles.noteText}>سيتم حذف الإقامة وعلاجها وتغييرات موقعها من الجهاز. لا يمكن التراجع عن هذا الإجراء.</Text><Pressable style={styles.danger} onPress={deleteAdmission} disabled={busy}><Text style={styles.primaryText}>{busy ? "جارٍ الحذف..." : "تأكيد الحذف"}</Text></Pressable><Pressable onPress={() => setDeleteTarget(null)}><Text style={styles.cancel}>إلغاء</Text></Pressable></View></View></Modal>
    </SafeAreaView>);
}
const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: C.paper }, page: { padding: 18, paddingBottom: 40, maxWidth: 900, width: "100%", alignSelf: "center" }, top: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", marginBottom: 17 }, back: { width: 40, height: 40, borderRadius: 13, backgroundColor: C.white, borderWidth: 1, borderColor: C.border, alignItems: "center", justifyContent: "center" }, topTitle: { color: C.ink, fontSize: 17, fontWeight: "900" }, identity: { backgroundColor: C.deep, borderRadius: 20, padding: 21, alignItems: "center", marginBottom: 25 }, avatar: { width: 57, height: 57, borderRadius: 19, backgroundColor: C.pale, alignItems: "center", justifyContent: "center", marginBottom: 11 }, name: { color: C.white, fontSize: 21, fontWeight: "900" }, code: { color: "#D2E4DA", fontSize: 12, marginTop: 5 }, caption: { color: "#B8CEC2", fontSize: 11, marginTop: 12, textAlign: "center" }, sectionHead: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", marginBottom: 13 }, heading: { color: C.ink, fontSize: 16, fontWeight: "900", textAlign: "right" }, muted: { color: C.muted, fontSize: 11, textAlign: "right", lineHeight: 18, marginTop: 5 }, addButton: { flexDirection: "row-reverse", gap: 4, alignItems: "center", backgroundColor: C.teal, borderRadius: 12, paddingHorizontal: 11, paddingVertical: 9 }, addText: { color: C.white, fontSize: 11, fontWeight: "800" }, admissionCard: { flexDirection: "row-reverse", alignItems: "center", gap: 10, backgroundColor: C.white, borderRadius: 15, borderWidth: 1, borderColor: C.border, padding: 8, marginBottom: 9 }, admissionMain: { flex: 1, flexDirection: "row-reverse", alignItems: "center", gap: 10, padding: 5 }, admissionIcon: { width: 39, height: 39, borderRadius: 13, backgroundColor: C.pale, alignItems: "center", justifyContent: "center" }, admissionInfo: { flex: 1 }, admissionTitleRow: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: 8 }, admissionTitle: { color: C.ink, fontSize: 13, fontWeight: "900" }, detail: { color: C.muted, fontSize: 10, textAlign: "right", marginTop: 6 }, status: { borderRadius: 20, paddingHorizontal: 8, paddingVertical: 4 }, statusOpen: { backgroundColor: C.pale }, statusClosed: { backgroundColor: C.soft }, statusText: { fontSize: 9, fontWeight: "800" }, deleteButton: { width: 36, height: 36, borderRadius: 11, backgroundColor: "#FBF0EE", alignItems: "center", justifyContent: "center" }, empty: { alignItems: "center", padding: 25, backgroundColor: C.white, borderWidth: 1, borderColor: C.border, borderRadius: 16, gap: 8 }, link: { color: C.teal, fontWeight: "800", marginTop: 10 }, offline: { flexDirection: "row-reverse", alignItems: "center", gap: 7, padding: 11, backgroundColor: "#F8EFE5", borderRadius: 12, marginBottom: 12 }, offlineText: { flex: 1, color: C.red, fontSize: 10, textAlign: "right" }, message: { color: C.teal, fontSize: 11, textAlign: "center", marginTop: 15, lineHeight: 18 }, footer: { color: C.muted, fontSize: 10, textAlign: "center", marginTop: 25 }, loading: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: C.paper, gap: 10 }, overlay: { flex: 1, justifyContent: "center", padding: 17, backgroundColor: "rgba(18,34,29,0.4)" }, modal: { maxWidth: 480, width: "100%", alignSelf: "center", backgroundColor: C.white, borderRadius: 20, padding: 18 }, modalTitle: { color: C.ink, fontSize: 17, fontWeight: "900", textAlign: "right", marginBottom: 14 }, label: { color: C.ink, fontSize: 11, fontWeight: "800", textAlign: "right", marginBottom: 6 }, input: { backgroundColor: C.paper, borderWidth: 1, borderColor: C.border, borderRadius: 12, paddingHorizontal: 12, height: 44, marginBottom: 12, color: C.ink, textAlign: "right" }, note: { flexDirection: "row-reverse", alignItems: "center", gap: 7, backgroundColor: C.pale, borderRadius: 12, padding: 10, marginBottom: 12 }, noteText: { flex: 1, color: C.deep, fontSize: 10, textAlign: "right", lineHeight: 17 }, primary: { backgroundColor: C.teal, borderRadius: 12, paddingVertical: 13, alignItems: "center" }, danger: { backgroundColor: C.red, borderRadius: 12, paddingVertical: 13, alignItems: "center" }, primaryText: { color: C.white, fontWeight: "900", fontSize: 12 }, cancel: { color: C.muted, fontSize: 12, fontWeight: "700", textAlign: "center", marginTop: 12 },
});
