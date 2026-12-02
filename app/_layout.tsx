import "@/global.css";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { Platform } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import "react-native-reanimated";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ThemeProvider } from "@/lib/theme-provider";
export const unstable_settings = { anchor: "(tabs)" };
export default function RootLayout() {
    useEffect(() => {
        if (Platform.OS === "web" && typeof document !== "undefined") {
            document.documentElement.lang = "ar";
            document.documentElement.dir = "rtl";
        }
    }, []);
    return (<GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider>
        <SafeAreaProvider>
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="(tabs)"/>
            <Stack.Screen name="patient/[patientId]"/>
            <Stack.Screen name="admission/[admissionId]"/>
            <Stack.Screen name="calculator"/>
            <Stack.Screen name="reports/monthly"/>
            <Stack.Screen name="backup"/>
          </Stack>
          <StatusBar style="auto"/>
        </SafeAreaProvider>
      </ThemeProvider>
    </GestureHandlerRootView>);
}
