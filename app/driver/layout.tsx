import AuthGate from '@/components/AuthGate';

export default function DriverLayout({ children }: { children: React.ReactNode }) {
  return <AuthGate role="driver">{children}</AuthGate>;
}

