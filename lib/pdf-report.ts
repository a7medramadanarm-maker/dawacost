import { calculateMedication, calculateServiceFee, formatMoney, formatNumber, medicationDateWindow, type Medication, type TreatmentDetails, } from "./calculator";
import { currentMonthKey, type MonthlyReport } from "./monthly-report";
function escapeHtml(value: string | number) {
    const entities: Record<string, string> = {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
    };
    return String(value).replace(/[&<>"']/g, (character) => entities[character]);
}
export function patientPdfFileName(patientName: string) {
    const safeName = patientName
        .normalize("NFC")
        .trim()
        .replace(/[<>:"\\|?*\u0000-\u001F]/g, "-")
        .replace(/\//g, "-")
        .replace(/\s+/g, " ")
        .replace(/[. ]+$/g, "")
        .slice(0, 80);
    return `${safeName || "تقرير المريض"}.pdf`;
}
export function createPatientPdfHtml(medications: Medication[], details: TreatmentDetails, periodDays: number) {
    const effectiveEndDate = details.calculationEndDate || details.endDate;
    const displayedEndDate = details.isOngoing ? `مستمرة حتى ${effectiveEndDate}` : details.endDate;
    const windows = medications.map((medication) => medicationDateWindow(medication, details.startDate, effectiveEndDate));
    const calculations = medications.map((medication, index) => calculateMedication(medication, windows[index]?.days ?? 0));
    const dailyTotal = calculations.reduce((sum, calculation) => sum + calculation.dailyCost, 0);
    const periodTotal = calculations.reduce((sum, calculation) => sum + calculation.totalCost, 0);
    const serviceRate = typeof details.serviceRate === "number" && Number.isFinite(details.serviceRate) && details.serviceRate >= 0 ? details.serviceRate : 0;
    const dailyServiceFee = calculateServiceFee(dailyTotal, serviceRate);
    const serviceFee = calculateServiceFee(periodTotal, serviceRate);
    const dailyWithService = dailyTotal + dailyServiceFee;
    const finalTotal = periodTotal + serviceFee;
    const generatedDate = new Intl.DateTimeFormat("ar-EG", { dateStyle: "long" }).format(new Date());
    const location = [details.department?.trim(), details.ward?.trim()].filter(Boolean).join(" / ") || "غير محدد";
    const medicationRows = medications.map((medication, index) => {
        const calculation = calculations[index];
        const window = windows[index];
        const medicationPeriod = window
            ? `${window.startDate} إلى ${window.endDate}<span class="subline">(${formatNumber(window.days)} يوم)</span>`
            : "راجع التواريخ المدخلة";
        const dose = `${formatNumber(medication.dose)} × ${formatNumber(medication.timesPerDay)} مرات يوميًا`;
        return `<tr>
      <td class="number-cell">${escapeHtml(formatNumber(index + 1))}</td>
      <td class="medicine-name">${escapeHtml(medication.name)}</td>
      <td class="period-cell">${escapeHtml(medicationPeriod).replace(/&lt;span class=&quot;subline&quot;&gt;/g, '<span class="subline">').replace(/&lt;\/span&gt;/g, "</span>")}</td>
      <td class="money-cell">${escapeHtml(formatMoney(calculation.unitPrice))}</td>
      <td>${escapeHtml(dose)}</td>
      <td class="number-cell">${escapeHtml(formatNumber(calculation.quantityPerDay))}</td>
      <td class="money-cell">${escapeHtml(formatMoney(calculation.dailyCost))}</td>
      <td class="money-cell total-medicine">${escapeHtml(formatMoney(calculation.totalCost))}</td>
    </tr>`;
    }).join("");
    const serviceRows = serviceRate > 0
        ? `<tr><th>نسبة رسم الخدمة</th><td>${escapeHtml(formatNumber(serviceRate))}%</td></tr>
       <tr><th>رسم الخدمة اليومي (${escapeHtml(formatNumber(serviceRate))}%)</th><td>${escapeHtml(formatMoney(dailyServiceFee))}</td></tr>
       <tr><th>رسم الخدمة للفترة (${escapeHtml(formatNumber(serviceRate))}%)</th><td>${escapeHtml(formatMoney(serviceFee))}</td></tr>`
        : "";
    return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(details.patientName)}</title>
  <style>
    @page { size: A4 portrait; margin: 11mm 13mm 13mm; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; color: #183A4B; background: #fff; direction: rtl; font-family: Tahoma, Arial, sans-serif; }
    body { font-size: 10.5pt; line-height: 1.4; }
    .report { width: 100%; max-width: 190mm; margin: 0 auto; }
    .header { display: grid; grid-template-columns: 31% 69%; direction: ltr; align-items: end; gap: 8px; padding-bottom: 7px; border-bottom: 2px solid #17445D; }
    .title-block { direction: rtl; text-align: right; }
    h1 { margin: 0; color: #17445D; font-size: 22pt; line-height: 1.1; font-weight: 900; }
    .subtitle { margin-top: 3px; color: #7B878B; font-size: 9pt; }
    .patient-code { direction: rtl; text-align: left; color: #183A4B; font-size: 10pt; font-weight: 800; border-right: 3px solid #1B7775; padding-right: 8px; white-space: nowrap; }
    .generated { margin-top: 2px; color: #7B878B; font-size: 8pt; }
    .section-title { margin: 8px 0 5px; color: #17445D; font-size: 13pt; font-weight: 900; border-right: 3px solid #1B7775; padding-right: 7px; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    .patient-info-table { margin-bottom: 2px; }
    .patient-info-table td, .patient-info-table th { border: 1px solid #CBD4D8; padding: 6px 8px; vertical-align: middle; }
    .patient-info-table th { width: 16%; color: #17445D; background: #E8F0F3; font-weight: 900; text-align: right; }
    .patient-info-table td { width: 34%; background: #fff; text-align: right; font-weight: 800; }
    .patient-info-table .info-card { min-height: 29px; }
    .info-label { display: block; color: #17445D; font-size: 8.5pt; font-weight: 900; }
    .info-value { display: block; color: #183A4B; font-size: 10.5pt; font-weight: 800; overflow-wrap: anywhere; }
    .info-card.info-name .info-value, .info-card.info-code .info-value { font-size: 11pt; }
    .daily-total { background: #EDF5F7 !important; }
    .daily-total small { display: block; color: #718086; font-size: 7.5pt; font-weight: 400; }
    .medication-table { font-size: 8.6pt; }
    .medication-table col.col-number { width: 5%; }
    .medication-table col.col-name { width: 16%; }
    .medication-table col.col-period { width: 21%; }
    .medication-table col.col-price { width: 10%; }
    .medication-table col.col-dose { width: 14%; }
    .medication-table col.col-quantity { width: 9%; }
    .medication-table col.col-daily { width: 12%; }
    .medication-table col.col-total { width: 13%; }
    .medication-table th, .medication-table td { border: 1px solid #CBD4D8; padding: 6px 3px; text-align: center; vertical-align: middle; overflow-wrap: anywhere; }
    .medication-table thead th { color: #fff; background: #17445D; font-size: 8.7pt; font-weight: 900; line-height: 1.25; }
    .medication-table tbody tr:nth-child(even) td { background: #F7F9FA; }
    .medication-table tbody tr { break-inside: avoid; page-break-inside: avoid; }
    .medicine-name { font-weight: 900; text-align: right !important; }
    .number-cell { font-weight: 900; }
    .period-cell { line-height: 1.25; }
    .period-cell .subline { display: block; color: #667981; font-size: 8pt; }
    .money-cell { direction: ltr; unicode-bidi: isolate; white-space: nowrap; font-size: 8pt; }
    .total-medicine { font-weight: 900; color: #17445D; }
    .empty-row td { padding: 18px; color: #718086; }
    .cost-summary { margin-top: 6px; }
    .cost-summary th, .cost-summary td { border: 1px solid #CBD4D8; padding: 6px 9px; }
    .cost-summary th { width: 70%; text-align: right; background: #FAFCFD; color: #183A4B; font-weight: 800; }
    .cost-summary td { width: 30%; text-align: left; direction: ltr; unicode-bidi: isolate; white-space: nowrap; color: #183A4B; font-weight: 900; }
    .cost-summary .service-row th, .cost-summary .service-row td { background: #F4F8F7; }
    .cost-summary .grand-final th { color: #fff; background: #17445D; }
    .cost-summary .grand-final td { color: #17445D; background: #E6F0F3; border-color: #17445D; font-size: 11pt; }
    .metric-alias { display: block; color: #7B878B; font-size: 7.5pt; font-weight: 400; }
    .footer { margin-top: 7px; padding-top: 5px; border-top: 1px solid #DDE3E6; color: #7B878B; font-size: 7.5pt; line-height: 1.45; text-align: center; }
    .footer strong { color: #17445D; font-size: 8.5pt; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; page-break-inside: avoid; }
    @media screen { body { background: #E9EEEF; padding: 18px; } .report { background: #fff; padding: 11mm 13mm 13mm; box-shadow: 0 2px 15px #0001; } }
    @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
  </style>
</head>
<body>
  <main class="report">
    <header class="header">
      <div class="patient-code">كود المريض: ${escapeHtml(details.patientCode)}<div class="generated">تاريخ الإصدار: ${escapeHtml(generatedDate)}</div></div>
      <div class="title-block"><h1>ملخص تكلفة العلاج</h1><div class="subtitle">بيان تفصيلي بالأدوية المقررة والتكلفة اليومية والإجمالية</div></div>
    </header>

    <h2 class="section-title">بيانات المريض والإقامة</h2>
    <table class="patient-info-table" aria-label="بيانات المريض وفترة الإقامة">
      <tbody>
        <tr>
          <th>اسم المريض</th>
          <td class="info-card info-name"><strong class="info-value">${escapeHtml(details.patientName)}</strong></td>
          <th>كود المريض</th>
          <td class="info-card info-code"><strong class="info-value">${escapeHtml(details.patientCode)}</strong></td>
        </tr>
        <tr>
          <th>القسم / الجناح</th>
          <td class="info-card"><strong class="info-value">${escapeHtml(location)}</strong></td>
          <th>فترة الإقامة</th>
          <td class="info-card"><strong class="info-value">${escapeHtml(displayedEndDate)}</strong><small>من ${escapeHtml(details.startDate)}</small></td>
        </tr>
        <tr>
          <th>تاريخ الدخول</th>
          <td class="info-card"><strong class="info-value">${escapeHtml(details.startDate)}</strong></td>
          <th>تاريخ الخروج</th>
          <td class="info-card"><strong class="info-value">${escapeHtml(displayedEndDate)}</strong></td>
        </tr>
        <tr>
          <th>مدة الإقامة</th>
          <td class="info-card"><strong class="info-value">${escapeHtml(formatNumber(periodDays))} يوم</strong></td>
          <th>التكلفة اليومية</th>
          <td class="info-card daily-total"><strong class="info-value">${escapeHtml(formatMoney(dailyWithService))}</strong><small>تشمل رسم الخدمة اليومي ${escapeHtml(formatMoney(dailyServiceFee))}</small></td>
        </tr>
      </tbody>
    </table>

    <h2 class="section-title">تفاصيل الأدوية والتكلفة</h2>
    <table class="medication-table" aria-label="تفاصيل الأدوية والتكلفة">
      <colgroup><col class="col-number"><col class="col-name"><col class="col-period"><col class="col-price"><col class="col-dose"><col class="col-quantity"><col class="col-daily"><col class="col-total"></colgroup>
      <thead><tr><th>#</th><th>اسم الدواء</th><th>فترة الاستخدام</th><th>سعر الحبة</th><th>الجرعة</th><th>الكمية اليومية</th><th>التكلفة اليومية</th><th>إجمالي الدواء</th></tr></thead>
      <tbody>${medicationRows || `<tr class="empty-row"><td colspan="8">لا توجد أدوية مسجلة.</td></tr>`}</tbody>
    </table>

    <h2 class="section-title">ملخص التكلفة</h2>
    <table class="cost-summary" aria-label="ملخص تكلفة العلاج">
      <tbody>
        <tr><th>التكلفة اليومية الكلية</th><td>${escapeHtml(formatMoney(dailyTotal))}</td></tr>
        <tr><th>إجمالي يوم واحد</th><td>${escapeHtml(formatMoney(dailyWithService))}</td></tr>
        <tr><th>إجمالي تكلفة الأدوية للفترة</th><td>${escapeHtml(formatMoney(periodTotal))}</td></tr>
        ${serviceRows}
        <tr class="grand-final"><th>إجمالي تكلفة العلاج بالكامل<span class="metric-alias">الإجمالي النهائي شامل الخدمة</span></th><td>${escapeHtml(formatMoney(finalTotal))}</td></tr>
      </tbody>
    </table>

    <footer class="footer">حُسبت التكلفة من البيانات المدخلة فقط. لا تمثل وصفة أو توصية طبية، ولا يقترح التطبيق أو يعدل جرعات العلاج.<br><strong>Prepared By Eng Ahmad Ramadan</strong></footer>
  </main>
</body>
</html>`;
}
export function createMonthlyReportHtml(report: MonthlyReport) {
    const generatedDate = new Intl.DateTimeFormat("ar-EG", { dateStyle: "long" }).format(new Date());
    const currentMonth = currentMonthKey();
    const isPastMonth = report.monthKey < currentMonth;
    const isFutureMonth = report.monthKey > currentMonth;
    const actualLabel = report.isCurrentMonth || isFutureMonth ? "المصروف الفعلي حتى اليوم" : "المصروف الفعلي للشهر";
    const forecastLabel = report.isCurrentMonth
        ? "التوقع الإجمالي حتى نهاية الشهر (يشمل الفعلي)"
        : isPastMonth ? "الإجمالي النهائي للشهر" : "التوقع الإجمالي للشهر";
    const forecastDaysLabel = isPastMonth ? "نهائي" : "متوقع";
    const selectedStatus = report.selectedStatus === "current" || (!report.selectedStatus && report.currentPatients.length) ? "كشف المقيمين" : "كشف المغادرين";
    const selectedDepartment = report.selectedDepartmentScope && report.selectedDepartmentScope !== "all" ? report.selectedDepartmentScope : "كل المستشفى";
    const isDepartmentScoped = selectedDepartment !== "كل المستشفى";
    const patientRows = report.patients.map((patient) => {
        const visits = patient.visits.length
            ? patient.visits.map((visit) => {
                const medicationDetails = isDepartmentScoped
                    ? `<div class="medicine">أدوية الزيارة كاملة (دون توزيع دوائي حسب القسم): ${visit.medications.map((medication) => escapeHtml(medication.name)).join("، ") || "لا توجد أدوية مسجلة"}</div>`
                    : visit.medications.map((medication) => `<div class="medicine">${escapeHtml(medication.name)}: ${escapeHtml(formatNumber(medication.daysInMonth))} يوم فعلي (${escapeHtml(formatMoney(medication.monthCost))}) / ${escapeHtml(formatNumber(medication.forecastDaysInMonth))} يوم ${escapeHtml(forecastDaysLabel)} (${escapeHtml(formatMoney(medication.forecastMonthCost))})</div>`).join("");
                const locationDetails = visit.locationBreakdown.length > 1 || (isDepartmentScoped && visit.locationBreakdown.length === 1)
                    ? `<div class="location-breakdown">${visit.locationBreakdown.map((location) => `<div class="location-detail"><strong>${escapeHtml(location.department)} / ${escapeHtml(location.ward)}</strong> — ${escapeHtml(formatNumber(location.actualStayDays))} يوم فعلي (${escapeHtml(formatMoney(location.actualCost))})، منها خدمة ${escapeHtml(formatMoney(location.actualServiceFee))} / ${escapeHtml(formatNumber(location.forecastStayDays))} يوم ${escapeHtml(forecastDaysLabel)} (${escapeHtml(formatMoney(location.forecastCost))})، منها خدمة ${escapeHtml(formatMoney(location.forecastServiceFee))}</div>`).join("")}</div>`
                    : "";
                const locationLabel = isDepartmentScoped
                    ? `القسم المحدد: ${escapeHtml(selectedDepartment)}`
                    : `الموقع الأساسي: ${escapeHtml(visit.department)} / ${escapeHtml(visit.ward)}`;
                const dailyLabel = isDepartmentScoped ? "اليومي للزيارة كاملة" : "اليومي";
                const serviceMeta = visit.serviceRatePercent > 0
                    ? ` · رسم الخدمة (${escapeHtml(formatNumber(visit.serviceRatePercent))}%): ${escapeHtml(formatMoney(visit.serviceFeeInMonth))} فعلي / ${escapeHtml(formatMoney(visit.forecastServiceFeeInMonth))} متوقع`
                    : "";
                return `<section class="visit">
            <div class="visit-title">زيارة ${escapeHtml(visit.startDate)} إلى ${escapeHtml(visit.endDate)}</div>
            <div class="visit-meta">${locationLabel} · ${escapeHtml(formatNumber(visit.stayDaysInMonth))} يوم فعلي / ${escapeHtml(formatNumber(visit.forecastStayDaysInMonth))} يوم ${escapeHtml(forecastDaysLabel)} · ${dailyLabel} ${escapeHtml(formatMoney(visit.dailyCost))}${serviceMeta} · فعلي ${escapeHtml(formatMoney(visit.monthCost))} · ${escapeHtml(forecastLabel)} ${escapeHtml(formatMoney(visit.forecastMonthCost))}</div>
            ${locationDetails}
            ${medicationDetails}
          </section>`;
            }).join("")
            : `<div class="no-visit">لا توجد إقامة متداخلة مع الشهر المحدد</div>`;
        return `<tr>
      <td class="patient"><strong>${escapeHtml(patient.patientName || "مريض دون اسم")}</strong><div class="code">كود: ${escapeHtml(patient.patientCode || "—")}</div></td>
      <td class="daily">${escapeHtml(formatMoney(patient.latestDailyCost))}</td>
      <td>${escapeHtml(formatNumber(patient.monthDays))}</td>
      <td class="amount">${escapeHtml(formatMoney(patient.monthCost))}</td>
      <td class="forecast-amount">${escapeHtml(formatMoney(patient.forecastMonthCost))}</td>
      <td class="visits">${visits}</td>
    </tr>`;
    }).join("");
    const departmentGroups = report.departments.map((department) => {
        const wardRows = department.wards.map((ward) => `<tr class="ward-row">
      <td class="hierarchy-name">الجناح: ${escapeHtml(ward.name)}</td>
      <td>${escapeHtml(formatNumber(ward.monthlyPatientCount))}</td>
      <td>${escapeHtml(formatNumber(ward.visitCount))}</td>
      <td>${escapeHtml(formatNumber(ward.actualStayDays))}</td>
      <td>${escapeHtml(formatNumber(ward.forecastStayDays))}</td>
      <td class="daily">${escapeHtml(formatMoney(ward.dailyCost))}</td>
      <td class="amount">${escapeHtml(formatMoney(ward.actualCost))}</td>
      <td class="forecast-amount">${escapeHtml(formatMoney(ward.forecastCost))}</td>
    </tr>`).join("");
        return `<section class="department-group">
      <h2>القسم: ${escapeHtml(department.name)}</h2>
      <table class="hierarchy-table" aria-label="${escapeHtml(`ملخص القسم ${department.name} والأجنحة التابعة`)}">
        <colgroup><col class="hierarchy-name-col"><col class="count-col"><col class="count-col"><col class="days-col"><col class="days-col"><col class="money-col"><col class="money-col"><col class="money-col"></colgroup>
        <thead><tr><th>التصنيف</th><th>المرضى</th><th>الزيارات</th><th>أيام فعلية</th><th>أيام ${escapeHtml(forecastDaysLabel)}</th><th>التكلفة اليومية</th><th>المصروف الفعلي</th><th>${escapeHtml(forecastLabel)}</th></tr></thead>
        <tbody>
          <tr class="department-row">
            <td class="hierarchy-name">إجمالي القسم</td>
            <td>${escapeHtml(formatNumber(department.monthlyPatientCount))}</td>
            <td>${escapeHtml(formatNumber(department.visitCount))}</td>
            <td>${escapeHtml(formatNumber(department.actualStayDays))}</td>
            <td>${escapeHtml(formatNumber(department.forecastStayDays))}</td>
            <td class="daily">${escapeHtml(formatMoney(department.dailyCost))}</td>
            <td class="amount">${escapeHtml(formatMoney(department.actualCost))}</td>
            <td class="forecast-amount">${escapeHtml(formatMoney(department.forecastCost))}</td>
          </tr>
          ${wardRows || `<tr><td colspan="8">لا توجد أجنحة مصنفة.</td></tr>`}
        </tbody>
      </table>
    </section>`;
    }).join("");
    const warning = report.invalidVisitCount
        ? `<div class="warning">تنبيه: ${escapeHtml(formatNumber(report.invalidVisitCount))} ورقة بتواريخ إقامة أو أدوية غير صالحة؛ استُبعدت من إجمالي الشهر.</div>`
        : "";
    return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(selectedStatus)} - ${escapeHtml(report.monthLabel)}</title>
  <style>
    @page { size: A4 landscape; margin: 10mm; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; color: #183A3A; background: #fff; direction: rtl; font-family: Tahoma, Arial, system-ui, sans-serif; }
    body { font-size: 8pt; }
    header { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding-bottom: 9px; border-bottom: 2px solid #0D6960; }
    .brand { color: #0D6960; font-size: 15pt; font-weight: 900; }
    h1 { margin: 0; font-size: 16pt; }
    .month { margin-top: 3px; color: #0D6960; font-weight: 800; font-size: 11pt; }
    .generated { color: #718584; font-size: 7pt; white-space: nowrap; }
    .metrics { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; margin: 9px 0; }
    .metric { padding: 6px 8px; border: 1px solid #DDE7E2; border-radius: 6px; background: #F7F9F5; }
    .metric-label { display: block; color: #718584; font-size: 7pt; margin-bottom: 3px; }
    .metric-value { color: #183A3A; font-weight: 900; font-size: 10pt; }
    .metric.emphasis { background: #E8F1EA; border-color: #B8D2C4; }
    .metric.emphasis .metric-value { color: #0D6960; }
    .warning { margin: 7px 0; padding: 6px 8px; color: #9A4338; border: 1px solid #EBC8BD; background: #FFF4EE; border-radius: 6px; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 7pt; }
    col.patient { width: 13%; } col.daily { width: 11%; } col.days { width: 7%; } col.total { width: 12%; } col.forecast { width: 12%; } col.visits { width: 45%; }
    .hierarchy-summary { margin: 11px 0; }
    .hierarchy-summary > h2 { margin: 0 0 6px; color: #183A3A; font-size: 13pt; }
    .department-group { margin: 8px 0; break-inside: avoid; page-break-inside: avoid; }
    .department-group h2 { margin: 0; padding: 6px 8px; color: #0D6960; background: #E8F1EA; border: 1px solid #D5E1DA; font-size: 11pt; }
    .hierarchy-table { font-size: 7pt; }
    .hierarchy-table col.hierarchy-name-col { width: 19%; }
    .hierarchy-table col.count-col { width: 8%; }
    .hierarchy-table col.days-col { width: 9%; }
    .hierarchy-table col.money-col { width: 15.75%; }
    .location-breakdown { margin: 3px 0; padding: 4px 6px; background: #F7F9F5; border-right: 2px solid #B8D2C4; }
    .location-detail { margin: 2px 0; color: #718584; font-size: 9pt; line-height: 1.4; }
    .location-detail strong { color: #0D6960; }
    .hierarchy-table th, .hierarchy-table td { padding: 4px; }
    .department-row { background: #F0F5E7; font-weight: 900; }
    .ward-row { background: #fff; }
    .hierarchy-name { text-align: right; font-weight: 800; }
    thead { display: table-header-group; }
    th, td { border: 1px solid #D5E1DA; padding: 5px; text-align: center; vertical-align: top; overflow-wrap: anywhere; }
    th { color: #0D6960; background: #E8F1EA; font-size: 7pt; }
    tbody tr { break-inside: avoid; page-break-inside: avoid; }
    tbody tr:nth-child(even) { background: #FAFCF9; }
    td.patient { text-align: right; }
    .code { color: #718584; font-size: 6.5pt; margin-top: 3px; }
    td.daily, td.amount, td.forecast-amount { color: #0D6960; font-weight: 900; }
    td.forecast-amount { background: #F0F5E7; }
    td.visits { text-align: right; }
    .total-row { font-weight: 900; background: #E8F1EA !important; color: #0D6960; }
    .total-row th, .total-row td { border-top: 2px solid #0D6960; }
    .visit { padding: 3px 0; border-bottom: 1px dashed #D5E1DA; }
    .visit:last-child { border-bottom: 0; }
    .visit-title { font-weight: 900; color: #183A3A; }
    .visit-meta { color: #0D6960; margin: 2px 0; }
    .medicine { color: #718584; font-size: 6.5pt; margin: 1px 0; }
    .no-visit { color: #718584; }
    footer { margin-top: 8px; padding-top: 6px; border-top: 1px solid #DDE7E2; color: #718584; font-size: 6.5pt; line-height: 1.5; }
    /* Larger print typography remains legible for Arabic data on paper. */
    body { font-size: 11pt; line-height: 1.5; }
    h1 { font-size: 20pt; }
    .brand { font-size: 18pt; }
    .month { font-size: 14pt; }
    .generated, .metric-label, .code, .visit-meta, .medicine, .no-visit, footer { font-size: 10pt; }
    .metrics { gap: 9px; margin: 14px 0; }
    .metric { padding: 10px 12px; }
    .metric-value { font-size: 14pt; }
    table { font-size: 10.5pt; }
    .hierarchy-table { font-size: 10.5pt; }
    .hierarchy-summary > h2 { font-size: 18pt; }
    .department-group h2 { font-size: 18pt; padding: 8px; }
    .hierarchy-table th, .hierarchy-table td { padding: 7px 5px; }
    .location-detail { font-size: 10pt; }
    th { font-size: 11pt; padding: 8px; }
    td { font-size: 10.5pt; padding: 8px; }
    .visit { padding: 6px 0; }
    .visit-title { font-size: 11pt; }
    @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
  </style>
</head>
<body>
  <header>
    <div class="brand">دوائي</div>
    <div><h1>كشف التكلفة الشهرية — ${escapeHtml(selectedStatus)}</h1><div class="month">${escapeHtml(report.monthLabel)} · ${escapeHtml(selectedDepartment)}</div></div>
    <div class="generated">تاريخ الإصدار: ${escapeHtml(generatedDate)}</div>
  </header>
  <section class="metrics">
    <div class="metric"><span class="metric-label">عدد المرضى في ${escapeHtml(selectedStatus)}</span><strong class="metric-value">${escapeHtml(formatNumber(report.patients.length))}</strong></div>
    <div class="metric"><span class="metric-label">مجموع تكلفة اليوم بحسب أحدث ورقة لكل مريض</span><strong class="metric-value">${escapeHtml(formatMoney(report.totalDailyCost))}</strong></div>
    <div class="metric emphasis"><span class="metric-label">${escapeHtml(actualLabel)}</span><strong class="metric-value">${escapeHtml(formatMoney(report.totalMonthCost))}</strong></div>
    <div class="metric emphasis"><span class="metric-label">${escapeHtml(forecastLabel)}</span><strong class="metric-value">${escapeHtml(formatMoney(report.totalForecastMonthCost))}</strong></div>
    <div class="metric"><span class="metric-label">أيام الإقامة الفعلية</span><strong class="metric-value">${escapeHtml(formatNumber(report.totalVisitDays))}</strong></div>
  </section>
  ${warning}
  <section class="hierarchy-summary" aria-label="ملخص التكلفة حسب الأقسام والأجنحة">
    <h2>ملخص التكلفة حسب القسم والجناح</h2>
    ${departmentGroups || `<div class="no-visit">لا توجد تصنيفات قسم أو جناح للفترة المحددة.</div>`}
  </section>
  <table aria-label="التقرير المالي الشهري لجميع المرضى">
    <colgroup><col class="patient"><col class="daily"><col class="days"><col class="total"><col class="forecast"><col class="visits"></colgroup>
    <thead><tr><th>المريض / الكود</th><th>تكلفة اليوم</th><th>أيام فعلية</th><th>${escapeHtml(actualLabel)}</th><th>${escapeHtml(forecastLabel)}</th><th>الزيارات وتفاصيل الأدوية</th></tr></thead>
    <tbody>${patientRows || `<tr><td colspan="6">لا توجد بيانات مرضى محفوظة.</td></tr>`}<tr class="total-row"><th>الإجمالي المحدد — ${escapeHtml(selectedStatus)}</th><td>${escapeHtml(formatMoney(report.totalDailyCost))}</td><td>${escapeHtml(formatNumber(report.totalVisitDays))}</td><td>${escapeHtml(formatMoney(report.totalMonthCost))}</td><td>${escapeHtml(formatMoney(report.totalForecastMonthCost))}</td><td>${escapeHtml(formatNumber(report.visitCount))} زيارة</td></tr></tbody>
  </table>
  <footer>تكلفة اليوم لكل مريض محسوبة من أحدث ورقة علاج محفوظة. التوقع الإجمالي للشهر الجاري يشمل المصروف الفعلي حتى ${escapeHtml(report.asOfDate)} والتكلفة المتبقية المتوقعة للزيارات المستمرة؛ وتظهر الأشهر السابقة بإجماليها النهائي. تُوزع تكاليف الزيارات المنتقلة حسب القسم والجناح الساريين في كل فترة. هذه أرقام مالية مبنية على البيانات المدخلة وليست توصية طبية.<br><strong>Prepared By Eng Ahmad Ramadan</strong></footer>
</body>
</html>`;
}
