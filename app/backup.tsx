import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { DawacostColors as C } from "@/constants/dawacost-theme";
import { downloadBackupFile, localApiRequest, uploadBackupFile } from "@/lib/local-api-client";
import { phoneBackup, PHONE_STANDALONE } from "@/lib/phone";
type Row = {
    key: string;
    name: string;
    sizeBytes: number;
    when: string;
    reason: string;
    ref: any;
};
type Preview = {
    name: string;
    when: string;
    device: string;
    patients: number;
    admissions: number;
    ref: any;
};
const reasonLabel = (reason: string) => reason === "pre-restore" ? "نسخة أمان قبل استعادة" : reason === "auto" || reason === "scheduled" ? "تلقائية" : "يدوية";
const mb = (bytes: number) => `${(bytes / 1048576).toFixed(2)} MB`;
const errorText = (code: string) => ({
    backup_checksum_mismatch: "الملف تالف أو اتغير بعد النسخ (فشل فحص السلامة).",
    backup_integrity_failed: "الملف تالف (فحص قاعدة البيانات فشل).",
    backup_not_a_database: "الملف مش نسخة دوائي صالحة.",
    backup_schema_version_incompatible: "النسخة دي من إصدار مختلف للتطبيق ومش متوافقة.",
    backup_file_not_found: "الملف غير موجود.",
    restore_confirmation_required: "لازم تأكيد الاستعادة.",
}[code] ?? code);
export default function BackupScreen() {
    const router = useRouter();
    const [rows, setRows] = useState<Row[]>([]);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState("");
    const [preview, setPreview] = useState<Preview | null>(null);
    const [folder, setFolder] = useState("");
    const fetchRows = useCallback(async (): Promise<{
        rows: Row[];
        error?: string;
    }> => {
        try {
            if (PHONE_STANDALONE) {
                const list = await phoneBackup.listPhoneBackups();
                return { rows: list.map((f) => ({ key: f.uri, name: f.name, sizeBytes: f.sizeBytes, when: f.modifiedAt ? new Date(f.modifiedAt * 1000).toLocaleString("ar-EG") : "", reason: f.reason, ref: f })) };
            }
            const result = await localApiRequest<{
                backups: any[];
            }>("/api/backups", {}, true);
            return { rows: result.backups.map((b) => ({ key: b.path, name: b.fileName, sizeBytes: b.sizeBytes, when: new Date(b.createdAt).toLocaleString("ar-EG"), reason: b.reason, ref: b })) };
        }
        catch (error) {
            return { rows: [], error: errorText(error instanceof Error ? error.message : "خطأ") };
        }
    }, []);
    const applyRows = useCallback((loaded: {
        rows: Row[];
        error?: string;
    }) => {
        if (loaded.error)
            setMessage(loaded.error);
        else
            setRows(loaded.rows);
    }, []);
    const refresh = useCallback(async () => { applyRows(await fetchRows()); }, [fetchRows, applyRows]);
    useEffect(() => {
        let alive = true;
        fetchRows().then((loaded) => { if (alive)
            applyRows(loaded); });
        return () => { alive = false; };
    }, [fetchRows, applyRows]);
    const run = async (action: () => Promise<string | void>) => {
        setBusy(true);
        setMessage("");
        try {
            const text = await action();
            if (text)
                setMessage(text);
            await refresh();
        }
        catch (error) {
            setMessage(errorText(error instanceof Error ? error.message : "حدث خطأ"));
        }
        finally {
            setBusy(false);
        }
    };
    const backupNow = () => run(async () => {
        if (PHONE_STANDALONE) {
            const file = await phoneBackup.createPhoneBackup("manual");
            return `تم حفظ النسخة داخل التطبيق: ${file.name}. لحمايتها من ضياع الهاتف، انسخها على USB أو أرسلها.`;
        }
        const result = await localApiRequest<{
            backup: any;
        }>("/api/backups", { method: "POST", body: JSON.stringify({ directory: folder.trim() || undefined }) }, true);
        return `تم حفظ النسخة: ${result.backup.path}`;
    });
    const saveToUsb = (row: Row) => run(async () => { await phoneBackup.saveBackupToFolder(row.ref); return "تم حفظ نسخة في المجلد اللي اخترته. افتح المجلد وتأكد إن الملف ظاهر."; });
    const share = (row: Row) => run(async () => { await phoneBackup.shareBackup(row.ref); });
    const download = (row: Row) => run(async () => {
        const blob = await downloadBackupFile(row.ref.path);
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = row.name;
        a.click();
        URL.revokeObjectURL(url);
        return "تم تنزيل الملف. انقله للهاتف (كابل USB أو واتساب) واستعده من شاشة النسخ الاحتياطي في الهاتف.";
    });
    const pickForRestore = () => run(async () => {
        if (PHONE_STANDALONE) {
            const p = await phoneBackup.pickBackupForRestore();
            if (!p)
                return;
            setPreview({ name: p.name, when: p.info?.createdAt ? new Date(p.info.createdAt).toLocaleString("ar-EG") : "غير مسجل", device: p.info?.device === "windows" ? "الكمبيوتر" : p.info?.device === "phone" ? "الهاتف" : "غير معروف", patients: p.counts.patients ?? 0, admissions: p.counts.admissions ?? 0, ref: p });
        }
    });
    const pickOnWeb = (file: File | undefined) => {
        if (!file)
            return;
        run(async () => {
            const path = await uploadBackupFile(file.name, file);
            const v = await localApiRequest<{
                info: any;
                counts: Record<string, number>;
            }>("/api/backups/verify", { method: "POST", body: JSON.stringify({ path }) }, true);
            setPreview({ name: file.name, when: v.info?.createdAt ? new Date(v.info.createdAt).toLocaleString("ar-EG") : "غير مسجل", device: v.info?.device === "phone" ? "الهاتف" : v.info?.device === "windows" ? "الكمبيوتر" : "غير معروف", patients: v.counts.patients ?? 0, admissions: v.counts.admissions ?? 0, ref: { path } });
        });
    };
    const confirmRestore = () => {
        if (!preview)
            return;
        const go = () => run(async () => {
            let safety = "";
            if (PHONE_STANDALONE) {
                const r = await phoneBackup.restorePhoneBackup(preview.ref);
                safety = r.safety.name;
            }
            else {
                const r = await localApiRequest<{
                    safetyBackup: any;
                }>("/api/backups/restore", { method: "POST", body: JSON.stringify({ path: preview.ref.path, confirm: "RESTORE" }) }, true);
                safety = r.safetyBackup.fileName;
            }
            setPreview(null);
            return `تمت الاستعادة. البيانات الحالية قبلها اتحفظت في نسخة أمان: ${safety}`;
        });
        const text = `هتتحذف البيانات الحالية كلها وتتبدل بمحتوى الملف (${preview.patients} مريض، ${preview.admissions} إقامة). هتتاخد نسخة أمان تلقائيًا قبل الاستعادة. متأكد؟`;
        if (Platform.OS === "web") {
            if (window.confirm(text))
                go();
        }
        else
            Alert.alert("تأكيد الاستعادة", text, [{ text: "إلغاء", style: "cancel" }, { text: "استعادة", style: "destructive", onPress: go }]);
    };
    return (<SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.page}>
        <View style={styles.top}><Pressable onPress={() => router.back()} style={styles.back} accessibilityLabel="رجوع"><Ionicons name="arrow-forward" size={20} color={C.deep}/></Pressable><Text style={styles.title}>النسخ الاحتياطي ونقل البيانات</Text></View>
        <View style={styles.note}><Ionicons name="information-circle-outline" size={18} color={C.teal}/><Text style={styles.noteText}>الملف واحد وبنفس الشكل على الهاتف والكمبيوتر. الاستعادة بتبدّل كل البيانات بمحتوى الملف، ومفيش دمج تلقائي. اشتغل على جهاز واحد، وخد نسخة قبل ما تنتقل للتاني.</Text></View>

        {!PHONE_STANDALONE ? <><Text style={styles.label}>مجلد الحفظ (اختياري، مثل USB: E:\)</Text><TextInput value={folder} onChangeText={setFolder} placeholder="يُترك فارغًا لاستخدام مجلد التطبيق" placeholderTextColor={C.muted} style={styles.input} autoCapitalize="none"/></> : null}
        <Pressable style={[styles.primary, busy && { opacity: 0.6 }]} onPress={backupNow} disabled={busy}><Ionicons name="save-outline" size={19} color={C.white}/><Text style={styles.primaryText}>خد نسخة احتياطية دلوقتي</Text></Pressable>

        {PHONE_STANDALONE ? <Pressable style={styles.secondary} onPress={pickForRestore} disabled={busy}><Ionicons name="download-outline" size={19} color={C.deep}/><Text style={styles.secondaryText}>استعادة من ملف (USB أو من الكمبيوتر)</Text></Pressable>
            : <View style={styles.secondary}><Ionicons name="download-outline" size={19} color={C.deep}/><Text style={styles.secondaryText}>استعادة من ملف:</Text>{React.createElement("input", { type: "file", accept: ".sqlite", onChange: (e: any) => pickOnWeb(e.target.files?.[0]) })}</View>}

        {busy ? <ActivityIndicator color={C.teal} style={{ marginVertical: 12 }}/> : null}
        {message ? <Text style={styles.message}>{message}</Text> : null}

        {preview ? <View style={styles.preview}>
          <Text style={styles.previewTitle}>راجع الملف قبل الاستعادة</Text>
          <Text style={styles.previewLine}>الملف: {preview.name}</Text>
          <Text style={styles.previewLine}>تاريخ النسخة: {preview.when}</Text>
          <Text style={styles.previewLine}>اتعملت على: {preview.device}</Text>
          <Text style={styles.previewLine}>المحتوى: {preview.patients} مريض، {preview.admissions} إقامة</Text>
          <Pressable style={styles.danger} onPress={confirmRestore} disabled={busy}><Text style={styles.primaryText}>استعادة وتبديل البيانات الحالية</Text></Pressable>
          <Pressable onPress={() => setPreview(null)}><Text style={styles.cancel}>إلغاء</Text></Pressable>
        </View> : null}

        <Text style={styles.section}>النسخ المحفوظة ({rows.length})</Text>
        {rows.length === 0 ? <Text style={styles.muted}>لا توجد نسخ بعد.</Text> : rows.map((row) => (<View key={row.key} style={styles.card}>
            <Text style={styles.cardName}>{row.name}</Text>
            <Text style={styles.muted}>{reasonLabel(row.reason)} · {mb(row.sizeBytes)} · {row.when}</Text>
            <View style={styles.actions}>
              {PHONE_STANDALONE ? <>
                <Pressable style={styles.small} onPress={() => saveToUsb(row)} disabled={busy}><Text style={styles.smallText}>حفظ على USB / مجلد</Text></Pressable>
                <Pressable style={styles.small} onPress={() => share(row)} disabled={busy}><Text style={styles.smallText}>مشاركة</Text></Pressable>
              </> : <Pressable style={styles.small} onPress={() => download(row)} disabled={busy}><Text style={styles.smallText}>تنزيل لنقله للهاتف</Text></Pressable>}
            </View>
          </View>))}
      </ScrollView>
    </SafeAreaView>);
}
const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: C.paper }, page: { padding: 18, paddingBottom: 48, maxWidth: 760, width: "100%", alignSelf: "center" },
    top: { flexDirection: "row-reverse", alignItems: "center", gap: 10, marginBottom: 14 }, back: { width: 40, height: 40, borderRadius: 13, backgroundColor: C.white, borderWidth: 1, borderColor: C.border, alignItems: "center", justifyContent: "center" }, title: { flex: 1, color: C.ink, fontSize: 19, fontWeight: "900", textAlign: "right" },
    note: { flexDirection: "row-reverse", gap: 8, backgroundColor: C.pale, borderRadius: 14, padding: 13, marginBottom: 16 }, noteText: { flex: 1, color: C.ink, fontSize: 13, lineHeight: 21, textAlign: "right" },
    label: { color: C.ink, fontSize: 13, fontWeight: "800", textAlign: "right", marginBottom: 6 }, input: { height: 46, borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.white, paddingHorizontal: 12, color: C.ink, textAlign: "right", marginBottom: 12, fontSize: 14 },
    primary: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: C.teal, borderRadius: 14, paddingVertical: 14, marginBottom: 10 }, primaryText: { color: C.white, fontWeight: "900", fontSize: 14 },
    secondary: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: C.white, borderWidth: 1, borderColor: C.border, borderRadius: 14, paddingVertical: 14, marginBottom: 10 }, secondaryText: { color: C.deep, fontWeight: "800", fontSize: 14 },
    message: { color: C.deep, fontSize: 13, lineHeight: 21, textAlign: "right", backgroundColor: C.white, borderWidth: 1, borderColor: C.border, borderRadius: 12, padding: 12, marginVertical: 8 },
    preview: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, borderRadius: 16, padding: 16, marginVertical: 10 }, previewTitle: { color: C.ink, fontSize: 16, fontWeight: "900", textAlign: "right", marginBottom: 8 }, previewLine: { color: C.ink, fontSize: 14, textAlign: "right", marginBottom: 5 },
    danger: { backgroundColor: "#9B2C2C", borderRadius: 13, paddingVertical: 13, alignItems: "center", marginTop: 10 }, cancel: { color: C.deep, fontSize: 14, fontWeight: "700", textAlign: "center", marginTop: 12 },
    section: { color: C.ink, fontSize: 16, fontWeight: "900", textAlign: "right", marginTop: 18, marginBottom: 10 }, muted: { color: C.muted, fontSize: 12.5, textAlign: "right", lineHeight: 19 },
    card: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, borderRadius: 14, padding: 13, marginBottom: 9 }, cardName: { color: C.ink, fontSize: 13, fontWeight: "800", textAlign: "left", marginBottom: 4 },
    actions: { flexDirection: "row-reverse", gap: 8, marginTop: 10, flexWrap: "wrap" }, small: { backgroundColor: C.pale, borderRadius: 11, paddingHorizontal: 12, paddingVertical: 9 }, smallText: { color: C.deep, fontSize: 12.5, fontWeight: "800" },
    footer: { color: C.muted, fontSize: 11, textAlign: "center", marginTop: 28 },
});
