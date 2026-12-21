import { Component, ErrorInfo, ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="min-h-screen flex items-center justify-center bg-[#F7F8FA] p-6 text-center"
        >
          <div className="max-w-md bg-white border border-[#E2E8F0] rounded-2xl p-8 space-y-4">
            <h1 className="font-display text-2xl font-extrabold text-[#0B192C]">
              حدث خطأ غير متوقع
            </h1>
            <p className="text-sm text-[#526071] leading-relaxed">
              نعتذر عن هذا الخلل المؤقت. يمكنك إعادة تحميل الصفحة أو التواصل معنا مباشرة على
              واتساب.
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-[#0369A1] hover:bg-[#075985] rounded-lg cursor-pointer"
              >
                إعادة تحميل الصفحة
              </button>
              <a
                href="https://wa.me/201097482071"
                target="_blank"
                rel="noopener noreferrer"
                className="px-5 py-2.5 text-sm font-semibold text-[#0B192C] border border-[#CBD5E1] rounded-lg hover:bg-[#F1F5F9]"
              >
                واتساب 01097482071
              </a>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
