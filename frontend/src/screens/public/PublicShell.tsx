import type { ReactNode } from 'react';
import { Tractor } from 'lucide-react';
import { LangToggle } from '../../components/kit';
import { useI18n } from '../../i18n';

export function PublicShell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  const { t } = useI18n();
  return (
    <div className="min-h-screen bg-[#F9FAFB]">
      <header className="bg-[#17452C] text-white">
        <div className={`${wide ? 'max-w-4xl' : 'max-w-xl'} mx-auto px-3 py-3 flex items-center justify-between`}>
          <div className="flex items-center gap-2"><Tractor className="w-5 h-5" /><h1 className="text-[15px] font-semibold">{t('app.name')}</h1></div>
          <LangToggle />
        </div>
      </header>
      <main className={`${wide ? 'max-w-4xl' : 'max-w-xl'} mx-auto p-3 space-y-3`}>{children}</main>
      <footer className="text-center text-[11.5px] text-[#6B7280] py-6">{t('public.footer')}</footer>
    </div>
  );
}
