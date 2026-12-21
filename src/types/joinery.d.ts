// joinery ships plain JavaScript; these are the parts notchwork uses.
declare module '@codecaros/joinery-react' {
  import type { ButtonHTMLAttributes, ReactNode } from 'react';

  type BaseButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> & {
    children?: ReactNode;
  };

  export function Button(
    props: BaseButtonProps & {
      variant?: 'primary' | 'secondary' | 'quiet' | 'danger';
      size?: 'medium' | 'small';
      type?: 'button' | 'submit' | 'reset';
      loading?: boolean;
    },
  ): JSX.Element;

  export function HoldButton(
    props: BaseButtonProps & {
      duration?: number;
      onConfirm?: () => void;
      hint?: string;
    },
  ): JSX.Element;

  export function SegmentedControl(props: {
    label: string;
    options: Array<{ value: string; label: ReactNode }>;
    value: string;
    onChange?: (value: string) => void;
    className?: string;
  }): JSX.Element;

  export function ToggleSwitch(
    props: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange' | 'type'> & {
      label: ReactNode;
      checked?: boolean;
      disabled?: boolean;
      onChange?: (checked: boolean) => void;
    },
  ): JSX.Element;

  export function Dialog(props: {
    id: string;
    title: ReactNode;
    open?: boolean;
    onClose?: () => void;
    actions?: ReactNode;
    className?: string;
    children?: ReactNode;
  }): JSX.Element;

  export function BottomSheet(props: {
    id: string;
    title: ReactNode;
    open?: boolean;
    closeLabel?: string;
    onClose?: () => void;
    className?: string;
    children?: ReactNode;
  }): JSX.Element;

  export function ConfirmDialog(props: {
    id: string;
    title: ReactNode;
    open?: boolean;
    confirmLabel: string;
    cancelLabel: string;
    onConfirm?: () => void;
    onCancel?: () => void;
    className?: string;
    children?: ReactNode;
  }): JSX.Element;

  export function StatusMessage(props: {
    tone?: 'info' | 'ok' | 'error';
    className?: string;
    children?: ReactNode;
  }): JSX.Element;
}
