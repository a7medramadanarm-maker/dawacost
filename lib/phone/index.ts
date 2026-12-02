export const phoneRequest = null as unknown as (method: string, path: string, body: unknown) => {
    status: number;
    json: any;
};
export const phoneBackup = null as unknown as typeof import("./phone-backup");
export const PHONE_STANDALONE = false;
