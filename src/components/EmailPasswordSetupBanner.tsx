import { ExternalLink, ShieldAlert } from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';

export function EmailPasswordSetupBanner() {
  const consoleUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;

  return (
    <div
      role="alert"
      className="p-4 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-right space-y-2.5 text-xs sm:text-sm text-[#78350F]"
    >
      <div className="flex items-start gap-2 font-bold text-[#92400E]">
        <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
        <span>مطلوب خطوة تفعيل واحدة لنظام اسم المستخدم وكلمة المرور</span>
      </div>
      <ol className="list-decimal list-inside space-y-1 text-xs leading-relaxed">
        <li>افتح إعدادات تسجيل الدخول في Firebase Console من الرابط أدناه.</li>
        <li>اضغط على <strong>Email/Password</strong> ثم فعّل الخيار الأول واضغط <strong>Save</strong>.</li>
        <li>ارجع للتطبيق وجرّب إنشاء الحساب أو تسجيل الدخول باسم المستخدم وكلمة المرور.</li>
      </ol>
      <a
        href={consoleUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 font-semibold text-[#0369A1] hover:underline"
      >
        <span>فتح صفحة التفعيل في Firebase Console</span>
        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
      </a>
    </div>
  );
}
