import { ThemedView } from "@/components/themed-view";
import * as Api from "@/lib/_core/api";
import * as Auth from "@/lib/_core/auth";
import * as Linking from "expo-linking";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
export default function OAuthCallback() {
    const router = useRouter();
    const params = useLocalSearchParams<{
        code?: string;
        state?: string;
        error?: string;
        sessionToken?: string;
        user?: string;
    }>();
    const [status, setStatus] = useState<"processing" | "success" | "error">("processing");
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    useEffect(() => {
        const handleCallback = async () => {
            console.log("[OAuth] Callback handler triggered");
            try {
                if (params.sessionToken) {
                    console.log("[OAuth] Session token found in params (web callback)");
                    await Auth.setSessionToken(params.sessionToken);
                    if (params.user) {
                        try {
                            const userJson = typeof atob !== "undefined"
                                ? atob(params.user)
                                : Buffer.from(params.user, "base64").toString("utf-8");
                            const userData = JSON.parse(userJson);
                            const userInfo: Auth.User = {
                                id: userData.id,
                                openId: userData.openId,
                                name: userData.name,
                                email: userData.email,
                                loginMethod: userData.loginMethod,
                                lastSignedIn: new Date(userData.lastSignedIn || Date.now()),
                            };
                            await Auth.setUserInfo(userInfo);
                            console.log("[OAuth] User info stored");
                        }
                        catch {
                            console.error("[OAuth] Failed to parse user data");
                        }
                    }
                    setStatus("success");
                    console.log("[OAuth] Web authentication successful, redirecting to home...");
                    setTimeout(() => {
                        router.replace("/(tabs)");
                    }, 1000);
                    return;
                }
                let url: string | null = null;
                if (params.code || params.state || params.error) {
                    console.log("[OAuth] Found params in route params");
                    const urlParams = new URLSearchParams();
                    if (params.code)
                        urlParams.set("code", params.code);
                    if (params.state)
                        urlParams.set("state", params.state);
                    if (params.error)
                        urlParams.set("error", params.error);
                    url = `?${urlParams.toString()}`;
                    console.log("[OAuth] Constructed callback URL from params");
                }
                else {
                    console.log("[OAuth] No params found, checking Linking.getInitialURL()...");
                    const initialUrl = await Linking.getInitialURL();
                    if (initialUrl) {
                        console.log("[OAuth] Initial callback URL present");
                        url = initialUrl;
                    }
                    else {
                        console.log("[OAuth] Initial callback URL missing");
                    }
                }
                const error = params.error || (url ? new URL(url, "http://dummy").searchParams.get("error") : null);
                if (error) {
                    console.error("[OAuth] Error parameter found");
                    setStatus("error");
                    setErrorMessage(error || "OAuth error occurred");
                    return;
                }
                let code: string | null = null;
                let state: string | null = null;
                let sessionToken: string | null = null;
                if (params.code && params.state) {
                    console.log("[OAuth] Using code and state from route params");
                    code = params.code;
                    state = params.state;
                }
                else if (url) {
                    console.log("[OAuth] Parsing code and state from callback URL");
                    try {
                        const urlObj = new URL(url);
                        code = urlObj.searchParams.get("code");
                        state = urlObj.searchParams.get("state");
                        sessionToken = urlObj.searchParams.get("sessionToken");
                        console.log("[OAuth] Parsed callback URL");
                    }
                    catch {
                        console.log("[OAuth] Failed to parse as full URL, trying regex");
                        const match = url.match(/[?&](code|state|sessionToken)=([^&]+)/g);
                        if (match) {
                            match.forEach((param) => {
                                const [key, value] = param.substring(1).split("=");
                                if (key === "code")
                                    code = decodeURIComponent(value);
                                if (key === "state")
                                    state = decodeURIComponent(value);
                                if (key === "sessionToken")
                                    sessionToken = decodeURIComponent(value);
                            });
                            console.log("[OAuth] Parsed callback query");
                        }
                    }
                }
                if (sessionToken) {
                    console.log("[OAuth] Session token found in URL, storing...");
                    await Auth.setSessionToken(sessionToken);
                    console.log("[OAuth] Session token stored successfully");
                    setStatus("success");
                    console.log("[OAuth] Redirecting to home...");
                    setTimeout(() => {
                        router.replace("/(tabs)");
                    }, 1000);
                    return;
                }
                if (!code || !state) {
                    console.error("[OAuth] Missing code or state parameter");
                    setStatus("error");
                    setErrorMessage("Missing code or state parameter");
                    return;
                }
                console.log("[OAuth] Exchanging code for session token...");
                const result = await Api.exchangeOAuthCode(code, state);
                console.log("[OAuth] Exchange completed");
                if (result.sessionToken) {
                    console.log("[OAuth] Session token received, storing...");
                    await Auth.setSessionToken(result.sessionToken);
                    console.log("[OAuth] Session token stored successfully");
                    if (result.user) {
                        console.log("[OAuth] User data received");
                        const userInfo: Auth.User = {
                            id: result.user.id,
                            openId: result.user.openId,
                            name: result.user.name,
                            email: result.user.email,
                            loginMethod: result.user.loginMethod,
                            lastSignedIn: new Date(result.user.lastSignedIn || Date.now()),
                        };
                        await Auth.setUserInfo(userInfo);
                        console.log("[OAuth] User info stored");
                    }
                    else {
                        console.log("[OAuth] No user data in result");
                    }
                    setStatus("success");
                    console.log("[OAuth] Authentication successful, redirecting to home...");
                    setTimeout(() => {
                        console.log("[OAuth] Executing redirect...");
                        router.replace("/(tabs)");
                    }, 1000);
                }
                else {
                    console.error("[OAuth] No session token in result");
                    setStatus("error");
                    setErrorMessage("No session token received");
                }
            }
            catch (error) {
                console.error("[OAuth] Callback error");
                setStatus("error");
                setErrorMessage(error instanceof Error ? error.message : "Failed to complete authentication");
            }
        };
        handleCallback();
    }, [params.code, params.state, params.error, params.sessionToken, params.user, router]);
    return (<SafeAreaView className="flex-1" edges={["top", "bottom", "left", "right"]}>
      <ThemedView className="flex-1 items-center justify-center gap-4 p-5">
        {status === "processing" && (<>
            <ActivityIndicator size="large"/>
            <Text className="mt-4 text-base leading-6 text-center text-foreground">
              Completing authentication...
            </Text>
          </>)}
        {status === "success" && (<>
            <Text className="text-base leading-6 text-center text-foreground">
              Authentication successful!
            </Text>
            <Text className="text-base leading-6 text-center text-foreground">
              Redirecting...
            </Text>
          </>)}
        {status === "error" && (<>
            <Text className="mb-2 text-xl font-bold leading-7 text-error">
              Authentication failed
            </Text>
            <Text className="text-base leading-6 text-center text-foreground">
              {errorMessage}
            </Text>
          </>)}
      </ThemedView>
    </SafeAreaView>);
}
