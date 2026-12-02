import "./scripts/load-env.js";
import type { ExpoConfig } from "expo/config";
const rawBundleId = "space.manus.dawacost.t135512545865733";
const bundleId = rawBundleId
    .replace(/[-_]/g, ".")
    .replace(/[^a-zA-Z0-9.]/g, "")
    .replace(/\.+/g, ".")
    .replace(/^\.+|\.+$/g, "")
    .toLowerCase()
    .split(".")
    .map((segment) => {
    return /^[a-zA-Z]/.test(segment) ? segment : "x" + segment;
})
    .join(".") || "space.manus.app";
const timestamp = bundleId.split(".").pop()?.replace(/^t/, "") ?? "";
const schemeFromBundleId = `manus${timestamp}`;
const env = {
    appName: "دوائي",
    appSlug: "dawacost",
    logoUrl: "https://files.manuscdn.com/user_upload_by_module/session_file/310519664115169432/PalfJGtFDLDxgUTm.png",
    scheme: schemeFromBundleId,
    iosBundleId: bundleId,
    androidPackage: bundleId,
};
const publicRuntime = {
    oauthPortalUrl: process.env.MANUS_OAUTH_PORTAL_URL ??
        process.env.VITE_OAUTH_PORTAL_URL ??
        process.env.EXPO_PUBLIC_OAUTH_PORTAL_URL ??
        "",
    oauthServerUrl: process.env.MANUS_OAUTH_API_URL ??
        process.env.OAUTH_SERVER_URL ??
        process.env.EXPO_PUBLIC_OAUTH_SERVER_URL ??
        "",
    appId: process.env.MANUS_PROJECT_ID ??
        process.env.VITE_APP_ID ??
        process.env.EXPO_PUBLIC_APP_ID ??
        "",
    apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL ?? "",
};
const config: ExpoConfig & {
    logoUrl: string;
} = {
    logoUrl: "https://files.manuscdn.com/user_upload_by_module/session_file/310519664115169432/PalfJGtFDLDxgUTm.png",
    name: env.appName,
    slug: env.appSlug,
    version: "1.0.0",
    extra: publicRuntime,
    orientation: "portrait",
    icon: "./assets/images/icon.png",
    scheme: env.scheme,
    userInterfaceStyle: "automatic",
    ios: {
        supportsTablet: true,
        bundleIdentifier: env.iosBundleId,
        "infoPlist": {
            "ITSAppUsesNonExemptEncryption": false
        }
    },
    android: {
        adaptiveIcon: {
            backgroundColor: "#0E1044",
            foregroundImage: "./assets/images/brand-mark-foreground.png",
            backgroundImage: "./assets/images/android-icon-background.png",
            monochromeImage: "./assets/images/brand-mark-monochrome.png",
        },
        predictiveBackGestureEnabled: false,
        package: env.androidPackage,
        permissions: ["POST_NOTIFICATIONS"],
        intentFilters: [
            {
                action: "VIEW",
                autoVerify: true,
                data: [
                    {
                        scheme: env.scheme,
                        host: "*",
                    },
                ],
                category: ["BROWSABLE", "DEFAULT"],
            },
        ],
    },
    web: {
        bundler: "metro",
        output: "static",
        favicon: "./assets/images/favicon.png",
    },
    plugins: [
        "expo-asset",
        "expo-router",
        "expo-image",
        "expo-sqlite",
        "expo-sharing",
        ["expo-image-picker", { photosPermission: "يسمح تطبيق دوائي باختيار صورة للدواء لمراجعتها يدويًا داخل التطبيق." }],
        [
            "expo-audio",
            {
                microphonePermission: "Allow $(PRODUCT_NAME) to access your microphone.",
            },
        ],
        [
            "expo-video",
            {
                supportsBackgroundPlayback: true,
                supportsPictureInPicture: true,
            },
        ],
        [
            "expo-splash-screen",
            {
                image: "./assets/images/splash-icon.png",
                imageWidth: 200,
                resizeMode: "contain",
                backgroundColor: "#F6F8F4",
                dark: {
                    backgroundColor: "#F6F8F4",
                },
            },
        ],
        [
            "expo-build-properties",
            {
                android: {
                    buildArchs: ["armeabi-v7a", "arm64-v8a"],
                    minSdkVersion: 24,
                },
            },
        ],
    ],
    experiments: {
        typedRoutes: true,
        reactCompiler: true,
    },
};
export default config;
