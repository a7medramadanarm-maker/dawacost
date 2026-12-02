export function openHtmlPrintWindow(html: string) {
    if (typeof window === "undefined" || typeof document === "undefined") {
        throw new Error("الطباعة من المتصفح غير متاحة في هذا السياق");
    }
    const printWindow = window.open("", "_blank", "width=1100,height=800");
    if (!printWindow) {
        throw new Error("تعذر فتح نافذة الطباعة؛ اسمح بالنوافذ المنبثقة للتطبيق ثم أعد المحاولة");
    }
    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.focus();
    const openPrintDialog = () => {
        printWindow.setTimeout(() => printWindow.print(), 350);
    };
    if (printWindow.document.readyState === "complete") {
        openPrintDialog();
    }
    else {
        printWindow.addEventListener("load", openPrintDialog, { once: true });
    }
}
