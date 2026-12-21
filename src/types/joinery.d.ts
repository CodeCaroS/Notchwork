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

  export function Dialog(props: {
    id: string;
    title: ReactNode;
    open?: boolean;
    onClose?: () => void;
    actions?: ReactNode;
    className?: string;
    children?: ReactNode;
  }): JSX.Element;

  export function StatusMessage(props: {
    tone?: 'info' | 'ok' | 'error';
    className?: string;
    children?: ReactNode;
  }): JSX.Element;
}
