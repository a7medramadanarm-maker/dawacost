import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { DawacostColors as C } from "@/constants/dawacost-theme";
import { getLocalHostUrl, getPatients, hasManagerSession, verifyManagerSession, localApiRequest, managerLogin, managerLogout, managerSetup, setLocalHostUrl, type ApiResult, } from "@/lib/local-api-client";
import type { PatientRecord } from "@/lib/domain-v2";
import { parseNumericInput } from "@/lib/calculator";
import { phoneBackup, PHONE_STANDALONE } from "@/lib/phone";
const isDesktop = Platform.OS === "web";
function Field({ label, value, onChangeText, placeholder, secureTextEntry = false, keyboardType = "default" }: {
    label: string;
    value: string;
    onChangeText: (value: string) => void;
    placeholder?: string;
    secureTextEntry?: boolean;
    keyboardType?: "default" | "numeric" | "decimal-pad";
}) {
    return <View style={styles.field}><Text style={styles.fieldLabel}>{label}</Text><TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={C.muted} secureTextEntry={secureTextEntry} keyboardType={keyboardType} autoCapitalize="none" style={styles.input}/></View>;
}
export default function HomeScreen() {
    const router = useRouter();
    const [patients, setPatients] = useState<PatientRecord[]>([]);
    const [loading, setLoading] = useState(true);
    const [offline, setOffline] = useState(false);
    const [connectionError, setConnectionError] = useState("");
    const [hostDraft, setHostDraft] = useState("");
    const [managerUnlocked, setManagerUnlocked] = useState(false);
    const [managerConfigured, setManagerConfigured] = useState(false);
    const [accessReady, setAccessReady] = useState(!isDesktop);
    const [accessMode, setAccessMode] = useState<"login" | "setup" | null>(null);
    const [accessVisible, setAccessVisible] = useState(false);
    const [settingsVisible, setSettingsVisible] = useState(false);
    const [connectionVisible, setConnectionVisible] = useState(false);
    const [networkAddresses, setNetworkAddresses] = useState<string[]>([]);
    const [patientVisible, setPatientVisible] = useState(false);
    const [search, setSearch] = useState("");
    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [serviceRate, setServiceRate] = useState("0");
    const [patientName, setPatientName] = useState("");
    const [patientCode, setPatientCode] = useState("");
    const [busy, setBusy] = useState(false);
    const [toast, setToast] = useState("");
    const visiblePatients = useMemo(() => {
        const q = search.trim().toLocaleLowerCase();
        if (!q)
            return patients;
        return patients.filter((patient) => patient.fullName.toLocaleLowerCase().includes(q) || patient.patientCode.toLocaleLowerCase().includes(q));
    }, [patients, search]);
    const applyPatients = useCallback((result: ApiResult<PatientRecord[]>) => {
        setPatients(result.data);
        setOffline(result.offline);
        setConnectionError(result.error ?? "");
        setLoading(false);
    }, []);
    const loadPatients = useCallback(async () => { applyPatients(await getPatients()); }, [applyPatients]);
    const refreshPatients = useCallback(async () => {
        setLoading(true);
        await loadPatients();
    }, [loadPatients]);
    useEffect(() => {
        let alive = true;
        (async () => {
            const savedHost = await getLocalHostUrl();
            const hasToken = await hasManagerSession();
            const unlocked = hasToken ? await verifyManagerSession() : false;
            if (!alive)
                return;
            setHostDraft(savedHost.replace(/^https?:\/\//, ""));
            setManagerUnlocked(unlocked);
            if (isDesktop) {
                try {
                    const status = await localApiRequest<{
                        managerConfigured: boolean;
                    }>("/api/setup/status");
                    if (!alive)
                        return;
                    setManagerConfigured(status.managerConfigured);
                    setAccessMode(status.managerConfigured ? "login" : "setup");
                    setAccessVisible(!unlocked);
                }
                catch (error) {
                    if (!alive)
                        return;
                    setConnectionError(error instanceof Error ? error.message : "تعذر تشغيل الخادم المحلي");
                }
                setAccessReady(true);
            }
            else {
                setAccessReady(true);
                await loadPatients();
                if (PHONE_STANDALONE) {
                    try {
                        await phoneBackup.autoBackupIfDue();
                    }
                    catch { }
                }
            }
        })();
        return () => { alive = false; };
    }, [loadPatients]);
    useEffect(() => {
        if (!isDesktop || !managerUnlocked)
            return;
        let alive = true;
        getPatients().then((result) => { if (alive)
            applyPatients(result); });
        return () => { alive = false; };
    }, [managerUnlocked, applyPatients]);
    const openConnection = async () => {
        setConnectionVisible(true);
        if (isDesktop) {
            try {
                const network = await localApiRequest<{
                    addresses: string[];
                    port: number;
                }>("/api/network");
                setNetworkAddresses(network.addresses.map((address) => `${address}:${network.port}`));
            }
            catch {
                setNetworkAddresses([]);
            }
        }
    };
    const openSettings = async () => {
        try {
            const result = await localApiRequest<{
                defaultServiceRate: number;
            }>("/api/settings");
            setServiceRate(String(result.defaultServiceRate));
            setSettingsVisible(true);
        }
        catch (error) {
            setToast(error instanceof Error ? error.message : "تعذر تحميل الإعدادات");
        }
    };
    const saveSettings = async () => {
        const rate = parseNumericInput(serviceRate);
        if (!Number.isFinite(rate) || rate < 0) {
            setToast("أدخل نسبة رقمية تساوي صفرًا أو أكبر");
            return;
        }
        setBusy(true);
        try {
            await localApiRequest("/api/settings/default-service-rate", { method: "PATCH", body: JSON.stringify({ ratePercent: rate }) }, true);
            setSettingsVisible(false);
            setToast("تم حفظ النسبة الافتراضية للإقامات الجديدة");
        }
        catch (error) {
            setToast(error instanceof Error ? error.message : "تعذر حفظ الإعدادات");
        }
        finally {
            setBusy(false);
        }
    };
    const saveHost = async () => {
        try {
            await setLocalHostUrl(hostDraft);
            setConnectionVisible(false);
            setToast("تم حفظ عنوان جهاز Windows");
            await refreshPatients();
        }
        catch (error) {
            setToast(error instanceof Error ? error.message : "عنوان الخادم غير صالح");
        }
    };
    const submitAccess = async () => {
        if (!username.trim() || !password) {
            setToast("أدخل اسم المستخدم وكلمة المرور");
            return;
        }
        if (accessMode === "setup" && !/^\d{8,}$/.test(password)) {
            setToast("اختر كلمة مرور من 8 أرقام على الأقل");
            return;
        }
        setBusy(true);
        try {
            if (accessMode === "setup") {
                await managerSetup(username, password);
                setManagerConfigured(true);
            }
            await managerLogin(username, password);
            setManagerUnlocked(true);
            setAccessVisible(false);
            setPassword("");
            setToast("تم فتح صلاحية المدير");
        }
        catch (error) {
            const message = error instanceof Error ? error.message : "تعذر تسجيل الدخول";
            setToast(message === "weak_password" ? "اختر كلمة مرور من 8 أرقام على الأقل" : message);
        }
        finally {
            setBusy(false);
        }
    };
    const addPatient = async () => {
        if (!patientName.trim() || !patientCode.trim()) {
            setToast("اسم المريض والكود مطلوبان");
            return;
        }
        setBusy(true);
        try {
            await localApiRequest("/api/patients", { method: "POST", body: JSON.stringify({ fullName: patientName, patientCode }) }, true);
            setPatientName("");
            setPatientCode("");
            setPatientVisible(false);
            setToast("تم إضافة ملف المريض");
            await refreshPatients();
        }
        catch (error) {
            setToast(error instanceof Error ? error.message : "تعذر إضافة المريض");
        }
        finally {
            setBusy(false);
        }
    };
    const unlockManager = async () => {
        if (managerUnlocked) {
            await managerLogout();
            setManagerUnlocked(false);
            if (isDesktop)
                setAccessVisible(true);
            setToast("تم قفل صلاحية التعديل");
        }
        else {
            setAccessMode("login");
            setAccessVisible(true);
        }
    };
    if (!accessReady)
        return <View style={styles.loading}><ActivityIndicator color={C.teal} size="large"/><Text style={styles.muted}>جارٍ تجهيز دوائي...</Text></View>;
    if (isDesktop && !managerUnlocked) {
        return <SafeAreaView style={styles.safe}><View style={styles.gate}><View style={styles.logo}><Image source={require("@/assets/images/brand-mark.png")} style={{ width: 58, height: 58, borderRadius: 19 }} resizeMode="contain" accessible accessibilityLabel="شعار دوائي"/></View><Text style={styles.title}>دوائي</Text><Text style={styles.subtitle}>نظام متابعة الإقامات وتكلفة العلاج</Text><Text style={styles.body}>هذا الجهاز هو المضيف الرئيسي لقاعدة البيانات المحلية. سجّل دخول المدير للمتابعة.</Text><Pressable style={styles.primaryButton} onPress={() => setAccessVisible(true)}><Text style={styles.primaryButtonText}>{managerConfigured ? "تسجيل دخول المدير" : "إنشاء حساب المدير"}</Text></Pressable><Text style={styles.footer}>دوائي — رعاية منظمة كل يوم</Text></View>
      <Modal visible={accessVisible} transparent animationType="fade" onRequestClose={() => setAccessVisible(false)}><View style={styles.overlay}><View style={styles.modalCard}><Text style={styles.modalTitle}>{accessMode === "setup" ? "إعداد حساب المدير" : "تسجيل دخول المدير"}</Text><Field label="اسم المستخدم" value={username} onChangeText={setUsername} placeholder="اسم المستخدم"/><Field label="كلمة المرور" value={password} onChangeText={setPassword} secureTextEntry placeholder="8 أرقام على الأقل" keyboardType={accessMode === "setup" ? "numeric" : "default"}/><Pressable style={styles.primaryButton} onPress={submitAccess} disabled={busy}><Text style={styles.primaryButtonText}>{busy ? "جارٍ التحقق..." : "متابعة"}</Text></Pressable>{toast ? <Text style={styles.errorText}>{toast}</Text> : null}</View></View></Modal></SafeAreaView>;
    }
    return (<SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View style={styles.brandLine}><View style={styles.logoSmall}><Image source={require("@/assets/images/brand-mark.png")} style={{ width: 39, height: 39, borderRadius: 13 }} resizeMode="contain" accessible accessibilityLabel="شعار دوائي"/></View><View><Text style={styles.brand}>دوائي</Text><Text style={styles.brandSub}>رعاية منظمة، وتكلفة واضحة</Text></View></View>
          <View style={styles.headerActions}>
            <Pressable onPress={() => router.push("/backup")} style={styles.iconButton} accessibilityLabel="النسخ الاحتياطي"><Ionicons name="cloud-upload-outline" size={20} color={C.deep}/></Pressable>
            {PHONE_STANDALONE ? null : <Pressable onPress={openConnection} style={styles.iconButton} accessibilityLabel="عناوين الاتصال"><Ionicons name="wifi-outline" size={20} color={C.deep}/></Pressable>}
            {managerUnlocked ? <Pressable onPress={openSettings} style={styles.iconButton}><Ionicons name="settings-outline" size={20} color={C.deep}/></Pressable> : null}
            {PHONE_STANDALONE ? null : <Pressable onPress={unlockManager} style={[styles.managerButton, managerUnlocked && styles.managerButtonActive]}><Ionicons name={managerUnlocked ? "lock-open-outline" : "lock-closed-outline"} size={15} color={managerUnlocked ? C.white : C.deep}/><Text style={[styles.managerButtonText, managerUnlocked && { color: C.white }]}>{managerUnlocked ? "الوضع الإدارة" : "إدارة الملفات"}</Text></Pressable>}
          </View>
        </View>

        <View style={[styles.connectionBanner, offline && styles.connectionBannerOffline]}>
          <View style={styles.connectionDot}/><View style={{ flex: 1 }}><Text style={styles.connectionTitle}>{PHONE_STANDALONE ? "ملفاتك محفوظة على هذا الهاتف" : offline ? "يمكنك متابعة الملفات المحفوظة" : "بياناتك محدثة"}</Text><Text style={styles.connectionSub}>{offline ? (connectionError || "تحقق من اتصال الجهاز المضيف لتحديث الملفات.") : (PHONE_STANDALONE ? "تابع عملك حتى دون إنترنت، وخذ نسخة احتياطية بانتظام." : "آخر تحديث من جهازك المضيف.")}</Text></View><Pressable onPress={refreshPatients}><Ionicons name="refresh" size={18} color={C.deep}/></Pressable>
        </View>

        <View style={styles.hero}><View style={{ flex: 1 }}><Text style={styles.eyebrow}>مساحة عملك اليومية</Text><Text style={styles.heroTitle}>رعاية مرتبة، خطوة بخطوة</Text><Text style={styles.heroText}>تابع كل مريض وإقامته وعلاجه وتكلفته من مكان واحد.</Text></View><View style={styles.heroIcon}><Ionicons name="people" size={31} color={C.teal}/></View></View>

        <View style={styles.statsRow}><View style={styles.statCard}><Text style={styles.statValue}>{patients.length}</Text><Text style={styles.statLabel}>إجمالي المرضى</Text></View><View style={styles.statCard}><Text style={styles.statValue}>{visiblePatients.length}</Text><Text style={styles.statLabel}>نتائج الدليل</Text></View><View style={styles.statCard}><Text style={styles.statValue}>{offline ? "—" : "مباشر"}</Text><Text style={styles.statLabel}>حالة الاتصال</Text></View></View>

        <View style={styles.sectionHeader}><View><Text style={styles.sectionTitle}>المرضى</Text><Text style={styles.sectionSub}>ابحث بسهولة بالاسم أو كود المريض</Text></View>{managerUnlocked ? <Pressable style={styles.addButton} onPress={() => setPatientVisible(true)}><Ionicons name="add" size={18} color={C.white}/><Text style={styles.addButtonText}>مريض جديد</Text></Pressable> : null}</View>
        <View style={styles.searchBox}><Ionicons name="search" size={18} color={C.muted}/><TextInput value={search} onChangeText={setSearch} placeholder="اسم المريض أو الكود..." placeholderTextColor={C.muted} style={styles.searchInput}/></View>

        {loading ? <View style={styles.empty}><ActivityIndicator color={C.teal}/><Text style={styles.muted}>جارٍ تحميل الملفات...</Text></View> : visiblePatients.length === 0 ? <View style={styles.empty}><Ionicons name="folder-open-outline" size={30} color={C.teal}/><Text style={styles.emptyTitle}>{offline ? "لا توجد بيانات محفوظة على هذا الجهاز" : "لا توجد ملفات مرضى بعد"}</Text><Text style={styles.muted}>{offline ? "اتصل بشبكة المستشفى أو أدخل عنوان جهاز Windows المضيف." : managerUnlocked ? "ابدأ بإضافة أول ملف مريض." : "يمكنك عرض الملفات، وللإضافة يلزم تفعيل صلاحية المدير."}</Text>{PHONE_STANDALONE ? null : <Pressable onPress={openConnection}><Text style={styles.linkText}>إعداد الاتصال المحلي</Text></Pressable>}</View> : visiblePatients.map((patient) => (<Pressable key={patient.id} onPress={() => router.push({ pathname: "/patient/[patientId]", params: { patientId: patient.id } })} style={({ pressed }) => [styles.patientCard, pressed && styles.pressed]}>
            <View style={styles.patientAvatar}><Text style={styles.patientInitial}>{patient.fullName.trim().slice(0, 1) || "م"}</Text></View><View style={styles.patientInfo}><Text style={styles.patientName}>{patient.fullName}</Text><Text style={styles.patientCode}>كود المريض: {patient.patientCode}</Text></View><Ionicons name="chevron-back" size={19} color={C.muted}/>
          </Pressable>))}

        <View style={styles.quickActions}><Pressable style={styles.quickAction} onPress={() => router.push("/reports/monthly")} accessibilityRole="button"><Ionicons name="document-text-outline" size={20} color={C.teal}/><Text style={styles.quickActionText}>التقرير الشهري</Text></Pressable></View>
        <Text style={styles.footer}>دوائي — رعاية منظمة كل يوم</Text>
      </ScrollView>

      <Modal visible={accessVisible} transparent animationType="fade" onRequestClose={() => setAccessVisible(false)}><View style={styles.overlay}><View style={styles.modalCard}><Text style={styles.modalTitle}>{accessMode === "setup" ? "إعداد حساب المدير" : "تسجيل دخول المدير"}</Text><Field label="اسم المستخدم" value={username} onChangeText={setUsername} placeholder="اسم المستخدم"/><Field label="كلمة المرور" value={password} onChangeText={setPassword} secureTextEntry placeholder="كلمة المرور"/><Pressable style={styles.primaryButton} onPress={submitAccess} disabled={busy}><Text style={styles.primaryButtonText}>{busy ? "جارٍ التحقق..." : "تأكيد"}</Text></Pressable><Pressable onPress={() => setAccessVisible(false)}><Text style={styles.cancelText}>إلغاء</Text></Pressable>{toast ? <Text style={styles.errorText}>{toast}</Text> : null}</View></View></Modal>

      <Modal visible={connectionVisible} transparent animationType="slide" onRequestClose={() => setConnectionVisible(false)}><View style={styles.overlay}><View style={styles.modalCard}><Text style={styles.modalTitle}>الاتصال بجهاز Windows</Text><Text style={styles.body}>{isDesktop ? "هذه عناوين الشبكة المحلية التي يمكن للهاتف الاتصال بها. على Android أدخل أحد العناوين الظاهرة أدناه." : "اكتب عنوان جهاز Windows المضيف داخل شبكة المستشفى. لا يلزم وجود إنترنت."}</Text>{isDesktop ? <View style={styles.networkList}>{networkAddresses.length ? networkAddresses.map((address) => <Text key={address} style={styles.networkAddress}>{address}</Text>) : <Text style={styles.muted}>لم يتم العثور على عنوان شبكة محلية. اتصل بشبكة Wi-Fi أو فعّل USB tethering ثم أعد فتح هذه النافذة.</Text>}</View> : null}{!isDesktop ? <><Field label="عنوان الخادم المحلي" value={hostDraft} onChangeText={setHostDraft} placeholder="192.168.1.10:3210"/><Pressable style={styles.primaryButton} onPress={saveHost}><Text style={styles.primaryButtonText}>حفظ والاتصال</Text></Pressable></> : <Text style={styles.muted}>على الهاتف، افتح إعداد الاتصال وأدخل أحد العناوين الظاهرة أعلاه مع المنفذ 3210.</Text>}<Pressable onPress={() => setConnectionVisible(false)}><Text style={styles.cancelText}>إغلاق</Text></Pressable></View></View></Modal>

      <Modal visible={patientVisible} transparent animationType="slide" onRequestClose={() => setPatientVisible(false)}><View style={styles.overlay}><View style={styles.modalCard}><Text style={styles.modalTitle}>إضافة ملف مريض</Text><Field label="اسم المريض" value={patientName} onChangeText={setPatientName} placeholder="الاسم بالكامل"/><Field label="كود المريض" value={patientCode} onChangeText={setPatientCode} placeholder="الكود الفريد"/><Pressable style={styles.primaryButton} onPress={addPatient} disabled={busy}><Text style={styles.primaryButtonText}>{busy ? "جارٍ الحفظ..." : "حفظ الملف"}</Text></Pressable><Pressable onPress={() => setPatientVisible(false)}><Text style={styles.cancelText}>إلغاء</Text></Pressable></View></View></Modal>

      <Modal visible={settingsVisible} transparent animationType="slide" onRequestClose={() => setSettingsVisible(false)}><View style={styles.overlay}><View style={styles.modalCard}><Text style={styles.modalTitle}>إعدادات التكلفة</Text><Text style={styles.body}>النسبة الافتراضية تُطبّق على الإقامات الجديدة. لتغيير نسبة إقامة قائمة، افتح الإقامة وعدّل فترتها من هناك.</Text><Field label="نسبة الخدمة الافتراضية (%)" value={serviceRate} onChangeText={setServiceRate} keyboardType="decimal-pad" placeholder="0"/><Pressable style={styles.primaryButton} onPress={saveSettings} disabled={busy}><Text style={styles.primaryButtonText}>{busy ? "جارٍ الحفظ..." : "حفظ الإعدادات"}</Text></Pressable><Pressable onPress={() => setSettingsVisible(false)}><Text style={styles.cancelText}>إلغاء</Text></Pressable></View></View></Modal>

      {toast && !accessVisible ? <Pressable style={styles.toast} onPress={() => setToast("")}><Text style={styles.toastText}>{toast}</Text></Pressable> : null}
    </SafeAreaView>);
}
const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: C.paper }, page: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 40, maxWidth: 1040, width: "100%", alignSelf: "center" },
    header: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", marginBottom: 18, gap: 12 }, brandLine: { flexDirection: "row-reverse", alignItems: "center", gap: 10 }, logo: { width: 58, height: 58, borderRadius: 19, backgroundColor: C.teal, alignItems: "center", justifyContent: "center" }, logoSmall: { width: 39, height: 39, borderRadius: 13, backgroundColor: C.teal, alignItems: "center", justifyContent: "center" }, brand: { color: C.ink, fontSize: 23, fontWeight: "900", textAlign: "right" }, brandSub: { color: C.muted, fontSize: 11, textAlign: "right", marginTop: 1 }, headerActions: { flexDirection: "row-reverse", alignItems: "center", gap: 7 }, iconButton: { width: 44, height: 44, borderRadius: 15, backgroundColor: C.white, borderWidth: 1, borderColor: C.border, alignItems: "center", justifyContent: "center" }, managerButton: { flexDirection: "row-reverse", alignItems: "center", gap: 5, borderWidth: 1, borderColor: C.border, borderRadius: 13, backgroundColor: C.white, paddingHorizontal: 12, height: 44 }, managerButtonActive: { backgroundColor: C.deep, borderColor: C.deep }, managerButtonText: { fontSize: 11, color: C.deep, fontWeight: "800" },
    connectionBanner: { flexDirection: "row-reverse", alignItems: "center", gap: 10, backgroundColor: C.pale, borderRadius: 16, padding: 14, marginBottom: 18 }, connectionBannerOffline: { backgroundColor: "#F8EFE5" }, connectionDot: { width: 9, height: 9, borderRadius: 9, backgroundColor: C.teal }, connectionTitle: { color: C.ink, fontSize: 12, fontWeight: "800", textAlign: "right" }, connectionSub: { color: C.muted, fontSize: 10, textAlign: "right", marginTop: 3 },
    hero: { flexDirection: "row-reverse", alignItems: "center", backgroundColor: C.pale, borderRadius: 24, padding: 20, marginBottom: 16 }, eyebrow: { color: C.teal, fontSize: 11, fontWeight: "700", textAlign: "right" }, heroTitle: { color: C.deep, fontSize: 22, fontWeight: "900", textAlign: "right", marginTop: 7 }, heroText: { color: C.muted, fontSize: 12, textAlign: "right", marginTop: 7, lineHeight: 19 }, heroIcon: { width: 62, height: 62, borderRadius: 21, backgroundColor: C.white, alignItems: "center", justifyContent: "center", marginLeft: 14 },
    statsRow: { flexDirection: "row-reverse", gap: 9, marginBottom: 24 }, statCard: { flex: 1, backgroundColor: C.white, borderRadius: 18, borderWidth: 1, borderColor: C.border, paddingVertical: 15, paddingHorizontal: 14 }, statValue: { fontSize: 19, color: C.deep, fontWeight: "900", textAlign: "right" }, statLabel: { color: C.muted, fontSize: 10, textAlign: "right", marginTop: 4 }, sectionHeader: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }, sectionTitle: { fontSize: 17, color: C.ink, fontWeight: "900", textAlign: "right" }, sectionSub: { color: C.muted, fontSize: 11, textAlign: "right", marginTop: 4 }, addButton: { flexDirection: "row-reverse", alignItems: "center", gap: 4, borderRadius: 12, backgroundColor: C.teal, paddingHorizontal: 12, paddingVertical: 9 }, addButtonText: { color: C.white, fontWeight: "800", fontSize: 11 },
    searchBox: { flexDirection: "row-reverse", alignItems: "center", gap: 9, backgroundColor: C.white, borderWidth: 1, borderColor: C.border, borderRadius: 16, paddingHorizontal: 14, height: 52, marginBottom: 14 }, searchInput: { flex: 1, color: C.ink, fontSize: 14, textAlign: "right", writingDirection: "rtl" }, patientCard: { flexDirection: "row-reverse", alignItems: "center", gap: 12, backgroundColor: C.white, borderWidth: 1, borderColor: C.border, borderRadius: 18, padding: 15, marginBottom: 10 }, patientAvatar: { width: 42, height: 42, borderRadius: 14, backgroundColor: C.pale, alignItems: "center", justifyContent: "center" }, patientInitial: { color: C.deep, fontSize: 18, fontWeight: "900" }, patientInfo: { flex: 1 }, patientName: { color: C.ink, fontSize: 14, fontWeight: "800", textAlign: "right" }, patientCode: { color: C.muted, fontSize: 11, textAlign: "right", marginTop: 4 },
    empty: { alignItems: "center", justifyContent: "center", backgroundColor: C.white, borderRadius: 17, borderWidth: 1, borderColor: C.border, padding: 28, gap: 9 }, emptyTitle: { color: C.ink, fontWeight: "900", fontSize: 14, textAlign: "center" }, muted: { color: C.muted, fontSize: 11, textAlign: "center", lineHeight: 18 }, linkText: { color: C.teal, fontSize: 12, fontWeight: "800", marginTop: 4 }, quickActions: { flexDirection: "row-reverse", gap: 9, marginTop: 22 }, quickAction: { flex: 1, flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 7, backgroundColor: C.pale, borderRadius: 13, paddingVertical: 13 }, quickActionText: { color: C.deep, fontSize: 11, fontWeight: "800" }, footer: { color: C.muted, fontSize: 10, textAlign: "center", marginTop: 28 },
    loading: { flex: 1, backgroundColor: C.paper, alignItems: "center", justifyContent: "center", gap: 12 }, gate: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28 }, title: { color: C.ink, fontSize: 27, fontWeight: "900", marginTop: 13 }, subtitle: { color: C.teal, fontSize: 14, fontWeight: "800", marginTop: 5 }, body: { color: C.muted, fontSize: 12, lineHeight: 20, textAlign: "right", marginTop: 12, marginBottom: 12 },
    networkList: { backgroundColor: C.pale, borderRadius: 12, padding: 10, marginBottom: 10, gap: 5 }, networkAddress: { color: C.deep, fontSize: 13, fontWeight: "900", textAlign: "center" },
    overlay: { flex: 1, backgroundColor: "rgba(18,34,29,0.38)", justifyContent: "center", padding: 18 }, modalCard: { width: "100%", maxWidth: 480, alignSelf: "center", backgroundColor: C.white, borderRadius: 20, padding: 19, borderWidth: 1, borderColor: C.border }, modalTitle: { color: C.ink, fontSize: 17, fontWeight: "900", textAlign: "right", marginBottom: 14 }, field: { marginBottom: 12 }, fieldLabel: { color: C.ink, fontSize: 11, fontWeight: "800", textAlign: "right", marginBottom: 6 }, input: { height: 45, borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.paper, paddingHorizontal: 12, color: C.ink, textAlign: "right", writingDirection: "rtl", fontSize: 13 }, primaryButton: { backgroundColor: C.teal, borderRadius: 13, paddingVertical: 13, alignItems: "center", marginTop: 4 }, primaryButtonText: { color: C.white, fontSize: 13, fontWeight: "900" }, cancelText: { color: C.muted, fontSize: 12, fontWeight: "700", textAlign: "center", marginTop: 13 }, errorText: { color: C.red, fontSize: 11, textAlign: "center", marginTop: 10 }, toast: { position: "absolute", bottom: 18, alignSelf: "center", backgroundColor: C.deep, borderRadius: 13, paddingHorizontal: 17, paddingVertical: 12, maxWidth: "90%" }, toastText: { color: C.white, fontSize: 12, fontWeight: "700", textAlign: "center" }, pressed: { opacity: 0.82 },
});
