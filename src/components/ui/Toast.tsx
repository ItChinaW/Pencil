'use client';
import { Toaster as SonnerToaster, toast } from 'sonner';

export function Toaster() {
  return <SonnerToaster position="top-center" richColors />;
}

export const showError = (msg: string) => toast.error(msg);
export const showSuccess = (msg: string) => toast.success(msg);
