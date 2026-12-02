import { Platform } from "react-native";
import { getApiBaseUrl } from "@/constants/oauth";
import * as Auth from "./auth";
type ApiResponse<T> = {
    data?: T;
    error?: string;
};
export async function apiCall<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = {
        "Content-Type": "application/json",
        ...((options.headers as Record<string, string>) || {}),
    };
    if (Platform.OS !== "web") {
        const sessionToken = await Auth.getSessionToken();
        console.log("[API] Native request prepared");
        if (sessionToken) {
            headers["Authorization"] = `Bearer ${sessionToken}`;
            console.log("[API] Authorization header added");
        }
    }
    else {
        console.log("[API] Web request prepared");
    }
    const baseUrl = getApiBaseUrl();
    const cleanBaseUrl = baseUrl.endsWith("/") ? baseUrl.slice(0, -1) : baseUrl;
    const cleanEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
    const url = baseUrl ? `${cleanBaseUrl}${cleanEndpoint}` : endpoint;
    try {
        console.log("[API] Making request...");
        const response = await fetch(url, {
            ...options,
            headers,
            credentials: "include",
        });
        console.log("[API] Response received");
        if (!response.ok) {
            const errorText = await response.text();
            console.error("[API] Error response received");
            let errorMessage = errorText;
            try {
                const errorJson = JSON.parse(errorText);
                errorMessage = errorJson.error || errorJson.message || errorText;
            }
            catch {
            }
            throw new Error(errorMessage || `API call failed: ${response.statusText}`);
        }
        const contentType = response.headers.get("content-type");
        if (contentType && contentType.includes("application/json")) {
            const data = await response.json();
            console.log("[API] JSON response received");
            return data as T;
        }
        const text = await response.text();
        console.log("[API] Text response received");
        return (text ? JSON.parse(text) : {}) as T;
    }
    catch (error) {
        console.error("[API] Request failed");
        if (error instanceof Error) {
            throw error;
        }
        throw new Error("Unknown error occurred");
    }
}
export async function exchangeOAuthCode(code: string, state: string): Promise<{
    sessionToken: string;
    user: any;
}> {
    console.log("[API] exchangeOAuthCode called");
    const params = new URLSearchParams({ code, state });
    const endpoint = `/api/oauth/mobile?${params.toString()}`;
    console.log("[API] Calling OAuth mobile endpoint");
    const result = await apiCall<{
        app_session_id: string;
        user: any;
    }>(endpoint);
    const sessionToken = result.app_session_id;
    console.log("[API] OAuth exchange completed");
    return {
        sessionToken,
        user: result.user,
    };
}
export async function logout(): Promise<void> {
    await apiCall<void>("/api/auth/logout", {
        method: "POST",
    });
}
export async function getMe(): Promise<{
    id: number;
    openId: string;
    name: string | null;
    email: string | null;
    loginMethod: string | null;
    lastSignedIn: string;
} | null> {
    try {
        const result = await apiCall<{
            user: any;
        }>("/api/auth/me");
        return result.user || null;
    }
    catch {
        console.error("[API] getMe failed");
        return null;
    }
}
export async function establishSession(token: string): Promise<boolean> {
    try {
        console.log("[API] establishSession: setting cookie on backend...");
        const baseUrl = getApiBaseUrl();
        const url = `${baseUrl}/api/auth/session`;
        const response = await fetch(url, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
            },
            credentials: "include",
        });
        if (!response.ok) {
            console.error("[API] establishSession failed");
            return false;
        }
        console.log("[API] establishSession: cookie set successfully");
        return true;
    }
    catch {
        console.error("[API] establishSession error");
        return false;
    }
}
