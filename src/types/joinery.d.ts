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

  type NavItem = { href: string; label: ReactNode; icon?: ReactNode; current?: boolean };

  export function AppBar(props: {
    title: ReactNode;
    home?: string;
    logo?: ReactNode;
    items?: NavItem[];
    navLabel?: string;
    skipTo?: string | null;
    skipLabel?: string;
    className?: string;
    children?: ReactNode;
  }): JSX.Element;

  export function BottomBar(props: { label: string; items: NavItem[]; className?: string }): JSX.Element;

  export function Toast(props: {
    open?: boolean;
    message?: ReactNode;
    duration?: number;
    onExpire?: () => void;
    className?: string;
  }): JSX.Element;

  export function UndoToast(props: {
    open?: boolean;
    message?: ReactNode;
    undoLabel?: string;
    duration?: number;
    onUndo?: () => void;
    onExpire?: () => void;
    className?: string;
  }): JSX.Element;

  export function CommandMenu(
    props: Omit<import('react').DialogHTMLAttributes<HTMLDialogElement>, 'onClose' | 'open'> & {
      id: string;
      open?: boolean;
      commands: Array<{ id: string; label: string; keywords?: string[]; shortcut?: string }>;
      recent?: string[];
      label?: string;
      placeholder?: string;
      emptyText?: string;
      runLabel?: string;
      apple?: boolean;
      onRun?: (id: string) => void;
      onClose?: () => void;
    },
  ): JSX.Element;

  type FieldBase = { id: string; label: ReactNode; hint?: ReactNode; error?: ReactNode; className?: string };

  export function TextField(
    props: FieldBase & { width?: 'xs' | 's' | 'm' | 'full' } & (
        | ({ multiline?: false } & Omit<import('react').InputHTMLAttributes<HTMLInputElement>, 'id' | 'className'>)
        | ({ multiline: true } & Omit<import('react').TextareaHTMLAttributes<HTMLTextAreaElement>, 'id' | 'className'>)
      ),
  ): JSX.Element;

  export function Select(
    props: FieldBase & {
      options: Array<{ value: string; label: ReactNode }>;
      value?: string;
      width?: 'xs' | 's' | 'm' | 'full';
      onChange?: (value: string) => void;
      disabled?: boolean;
    },
  ): JSX.Element;

  export function Checkbox(
    props: FieldBase & {
      checked?: boolean;
      onChange?: (checked: boolean) => void;
      disabled?: boolean;
    },
  ): JSX.Element;

  export function StatusMessage(props: {
    tone?: 'info' | 'ok' | 'error';
    className?: string;
    children?: ReactNode;
  }): JSX.Element;
}

declare module '@codecaros/joinery-core/behaviors/view.js' {
  export function changeView(
    update: () => void,
    options?: { direction?: 'forward' | 'back' },
  ): Promise<void>;
}
