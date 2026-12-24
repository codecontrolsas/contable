'use client';

import { useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { Camera, Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { authClient } from '@/shared/lib/auth-client';
import { Avatar, AvatarFallback, AvatarImage } from '@/shared/components/ui/avatar';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { unwrapActionResult } from '@/shared/utils/action-result';
import { downscaleImage } from '@/shared/utils/downscale-image';

import { removeProfileAvatar, uploadProfileAvatar } from '../actions.server';
import { AVATAR_ALLOWED_TYPES, AVATAR_MAX_BYTES, AVATAR_MAX_SIDE } from '../constants';

interface Props {
  imageUrl: string | null;
  initials: string;
  fullName: string;
}

export function _ProfileAvatarCard({ imageUrl, initials, fullName }: Props) {
  const router = useRouter();
  const { refetch } = authClient.useSession();
  const inputRef = useRef<HTMLInputElement>(null);

  const onDone = (message: string) => {
    toast.success(message);
    void refetch();
    router.refresh();
  };

  const upload = useMutation({
    mutationFn: async (file: File) => {
      const small = await downscaleImage(file, AVATAR_MAX_SIDE);
      const formData = new FormData();
      formData.set('file', small);
      return unwrapActionResult(await uploadProfileAvatar(formData));
    },
    onSuccess: () => onDone('Foto actualizada'),
    onError: (error: Error) => toast.error(error.message),
  });

  const remove = useMutation({
    mutationFn: async () => unwrapActionResult(await removeProfileAvatar()),
    onSuccess: () => onDone('Foto quitada'),
    onError: (error: Error) => toast.error(error.message),
  });

  const handleFile = (file: File | undefined) => {
    if (inputRef.current) inputRef.current.value = '';
    if (!file) return;
    if (!AVATAR_ALLOWED_TYPES.includes(file.type)) return toast.error('Usá una imagen JPG, PNG o WebP');
    if (file.size > AVATAR_MAX_BYTES) return toast.error('La imagen no puede superar los 5 MB');
    upload.mutate(file);
  };

  const busy = upload.isPending || remove.isPending;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Foto de perfil</CardTitle>
        <CardDescription>Se ve en el menú de usuario. JPG, PNG o WebP de hasta 5 MB.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col items-center gap-4 sm:flex-row">
        <Avatar className="h-20 w-20 rounded-full">
          <AvatarImage src={imageUrl ?? undefined} alt={fullName} className="object-cover" />
          <AvatarFallback className="text-xl">{initials}</AvatarFallback>
        </Avatar>
        <div className="flex flex-wrap justify-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept={AVATAR_ALLOWED_TYPES.join(',')}
            className="hidden"
            data-testid="profile-avatar-input"
            onChange={(e) => handleFile(e.target.files?.[0])}
          />
          <Button type="button" variant="outline" disabled={busy} onClick={() => inputRef.current?.click()}>
            {upload.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Camera className="mr-2 h-4 w-4" />}
            {imageUrl ? 'Cambiar foto' : 'Subir foto'}
          </Button>
          {imageUrl && (
            <Button type="button" variant="ghost" disabled={busy} onClick={() => remove.mutate()}>
              {remove.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
              Quitar foto
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
