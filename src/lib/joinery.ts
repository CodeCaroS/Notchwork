import type { ReactNode } from 'react';

/** joinery shows elements in this text too, only its types say string (joinery issue #251). */
export const asText = (content: ReactNode) => content as string;
