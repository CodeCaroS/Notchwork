import { useEffect, useState, type ReactNode } from 'react';
import { BottomSheet, Dialog } from '@codecaros/joinery-react';

const PHONE = '(max-width: 639px)';

function usePhone() {
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE).matches);
  useEffect(() => {
    const query = window.matchMedia(PHONE);
    const update = () => setPhone(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return phone;
}

interface SheetProps {
  id: string;
  title: string;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}

/**
 * Modal for notchwork's editors and texts, mobile first: a joinery
 * BottomSheet on phones (thumb reach, swipe down to close), a joinery
 * Dialog on wider screens. Mount it to open it; onClose fires on Escape,
 * the close button and a swipe.
 */
export function Sheet({ id, title, closeLabel, onClose, children, className }: SheetProps) {
  const phone = usePhone();
  return phone ? (
    <BottomSheet id={id} title={title} open closeLabel={closeLabel} onClose={onClose} className={className}>
      {children}
    </BottomSheet>
  ) : (
    <Dialog id={id} title={title} open closeLabel={closeLabel} onClose={onClose} className={className}>
      {children}
    </Dialog>
  );
}
