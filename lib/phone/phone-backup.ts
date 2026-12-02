import * as FileSystem from "expo-file-system/legacy";
import * as DocumentPicker from "expo-document-picker";
import * as Sharing from "expo-sharing";
import { attachFile, detachFile, inspectAttached, restoreFromAttached, snapshotInto, stampSnapshot, type BackupInfo } from "../../server/local/backup-core";
import { getPhoneDatabase } from "./phone-db";
const plain = (uri: string) => uri.replace(/^file:\/\//, "");
const backupsDir = () => `${FileSystem.documentDirectory}backups/`;
const stampName = (d = new Date()) => d.toISOString().replace(/[:.]/g, "-").slice(0, 19);
export type PhoneBackupFile = {
    uri: string;
    name: string;
    sizeBytes: number;
    modifiedAt: number | null;
    reason: string;
};
export type BackupPreview = {
    uri: string;
    name: string;
    info: BackupInfo | null;
    counts: Record<string, number>;
};
async function ensureDir(dir: string) {
    const info = await FileSystem.getInfoAsync(dir);
    if (!info.exists)
        await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
}
export async function createPhoneBackup(reason: "manual" | "auto" | "pre-restore" = "manual"): Promise<PhoneBackupFile> {
    const dir = backupsDir();
    await ensureDir(dir);
    const name = `dawacost-next-${stampName()}-${reason}-phone.sqlite`;
    const uri = `${dir}${name}`;
    const db = getPhoneDatabase();
    snapshotInto(db, plain(uri));
    stampSnapshot(db, plain(uri), "phone");
    attachFile(db, plain(uri), "verify_new");
    try {
        inspectAttached(db, "verify_new");
    }
    finally {
        detachFile(db, "verify_new");
    }
    const stat: any = await FileSystem.getInfoAsync(uri);
    return { uri, name, sizeBytes: Number(stat.size ?? 0), modifiedAt: stat.modificationTime ?? null, reason };
}
export async function listPhoneBackups(): Promise<PhoneBackupFile[]> {
    const dir = backupsDir();
    await ensureDir(dir);
    const names = (await FileSystem.readDirectoryAsync(dir)).filter((n) => n.endsWith(".sqlite"));
    const out: PhoneBackupFile[] = [];
    for (const name of names) {
        const stat: any = await FileSystem.getInfoAsync(`${dir}${name}`);
        const reason = /-pre-restore-/.test(name) ? "pre-restore" : /-auto-/.test(name) ? "auto" : "manual";
        out.push({ uri: `${dir}${name}`, name, sizeBytes: Number(stat.size ?? 0), modifiedAt: stat.modificationTime ?? null, reason });
    }
    return out.sort((a, b) => b.name.localeCompare(a.name));
}
export async function autoBackupIfDue(): Promise<PhoneBackupFile | null> {
    const list = await listPhoneBackups();
    const latest = list.find((f) => f.reason !== "pre-restore");
    const last = latest?.modifiedAt ? latest.modifiedAt * 1000 : 0;
    if (Date.now() - last < 24 * 3600 * 1000)
        return null;
    const db = getPhoneDatabase();
    const hasData = Number((db.prepare("SELECT count(*) AS c FROM patients").get() as any).c) > 0;
    if (!hasData)
        return null;
    return createPhoneBackup("auto");
}
export async function saveBackupToFolder(file: PhoneBackupFile): Promise<string> {
    const SAF = FileSystem.StorageAccessFramework;
    const perm = await SAF.requestDirectoryPermissionsAsync();
    if (!perm.granted)
        throw new Error("لم يتم اختيار مجلد");
    const base64 = await FileSystem.readAsStringAsync(file.uri, { encoding: FileSystem.EncodingType.Base64 });
    const target = await SAF.createFileAsync(perm.directoryUri, file.name.replace(/\.sqlite$/, ""), "application/octet-stream");
    await FileSystem.writeAsStringAsync(target, base64, { encoding: FileSystem.EncodingType.Base64 });
    return target;
}
export async function shareBackup(file: PhoneBackupFile) {
    if (!(await Sharing.isAvailableAsync()))
        throw new Error("المشاركة غير متاحة على هذا الجهاز");
    await Sharing.shareAsync(file.uri, { dialogTitle: "نسخة دوائي الاحتياطية", mimeType: "application/octet-stream" });
}
export async function pickBackupForRestore(): Promise<BackupPreview | null> {
    const result = await DocumentPicker.getDocumentAsync({ type: "*/*", copyToCacheDirectory: true, multiple: false });
    if (result.canceled || !result.assets?.[0])
        return null;
    const asset = result.assets[0];
    return inspectBackupFile(asset.uri, asset.name);
}
export function inspectBackupFile(uri: string, name: string): BackupPreview {
    const db = getPhoneDatabase();
    attachFile(db, plain(uri), "inspect_src");
    try {
        const { counts, info } = inspectAttached(db, "inspect_src");
        return { uri, name, info, counts };
    }
    finally {
        detachFile(db, "inspect_src");
    }
}
export async function restorePhoneBackup(preview: BackupPreview): Promise<{
    safety: PhoneBackupFile;
}> {
    inspectBackupFile(preview.uri, preview.name);
    const safety = await createPhoneBackup("pre-restore");
    const db = getPhoneDatabase();
    attachFile(db, plain(preview.uri), "restore_src");
    try {
        restoreFromAttached(db, "restore_src");
    }
    finally {
        detachFile(db, "restore_src");
    }
    return { safety };
}
