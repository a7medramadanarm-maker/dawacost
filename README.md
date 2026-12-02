# دوائي

تطبيق عربي لإدارة المرضى والإقامات والعلاجات وتكاليفها والتقارير المحلية بصيغة PDF.

## المتطلبات

- Node.js 22 أو أحدث
- pnpm 9
- حساب Expo لاستخدام EAS Build

## تشغيل المشروع

```bash
pnpm install
pnpm db:push
pnpm dev
```

## فحص المشروع

```bash
pnpm check
pnpm lint
pnpm test:domain-v2
pnpm test:e2e
```

## بناء APK

بعد تسجيل الدخول إلى Expo:

```bash
npx eas-cli@latest login
npx eas-cli@latest build:configure --platform android
npx eas-cli@latest build --platform android --profile preview
```

ملف `eas.json` مضبوط بحيث ينتج ملف APK قابلًا للتثبيت على أجهزة Android. بناء المتجر يستخدم profile باسم `production` ويخرج AAB.

## الهوية

- اسم التطبيق: دوائي
- Android package: `space.manus.dawacost.t135512545865733`
- اتجاه الواجهة: RTL / portrait

البيانات الطبية والمالية محلية. التطبيق يحسب التكاليف من البيانات المدخلة ولا يقدم وصفات أو توصيات جرعات.
