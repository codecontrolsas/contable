import { redirect } from 'next/navigation';

import { getCurrentUser } from '@/shared/lib/current-user';

import { _ProfileAvatarCard } from './components/_ProfileAvatarCard';
import { _ProfileNameForm } from './components/_ProfileNameForm';
import { _ProfilePasswordForm } from './components/_ProfilePasswordForm';

/** Mi perfil: cada usuario edita sus datos, su foto y su contraseña. */
export async function Profile() {
  const user = await getCurrentUser();
  if (!user) redirect('/sign-in');

  const firstName = user.firstName ?? '';
  const lastName = user.lastName ?? '';
  const fullName = [firstName, lastName].filter(Boolean).join(' ') || user.email;
  const initials = (firstName[0] ?? '') + (lastName[0] ?? '') || user.email[0];

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Mi perfil</h2>
        <p className="text-muted-foreground">Tus datos, tu foto y tu contraseña.</p>
      </div>
      <_ProfileAvatarCard imageUrl={user.imageUrl} initials={initials.toUpperCase()} fullName={fullName} />
      <_ProfileNameForm firstName={firstName} lastName={lastName} email={user.email} />
      <_ProfilePasswordForm />
    </div>
  );
}
