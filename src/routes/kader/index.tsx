import { createFileRoute } from '@tanstack/react-router';
import { AuthGuard } from '@/lib/auth-client';
import { DefaultLayout } from '@/src/components/DefaultLayout';
import ListKader from '@/src/components/Kader/ListKader';

export const Route = createFileRoute('/kader/')({
  component: KaderHome,
});

function KaderHome() {
  return (
    <AuthGuard>
      <DefaultLayout>
        <ListKader />
      </DefaultLayout>
    </AuthGuard>
  );
}
