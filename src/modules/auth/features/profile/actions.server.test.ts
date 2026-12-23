import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  userId: 'user-1' as string | null,
  user: { imageKey: null as string | null },
  updates: [] as Record<string, unknown>[],
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/shared/lib/logger', () => ({ logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn(async () => state.userId) }));
vi.mock('@/shared/lib/storage', () => ({
  uploadFile: vi.fn(async (_buf: Buffer, name: string, opts: { folder: string }) => ({
    key: `${opts.folder}/${name}`,
    url: '',
    filename: name,
  })),
  deleteFile: vi.fn(async () => undefined),
  getPublicUrl: (key: string) => `/api/storage/${key}`,
}));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: vi.fn(async () => state.user),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        state.updates.push(data);
        return {};
      }),
    },
  },
}));

const actions = await import('./actions.server');
const { deleteFile, uploadFile } = await import('@/shared/lib/storage');

const image = (type = 'image/jpeg', size = 1000) => {
  const form = new FormData();
  form.set('file', new File([new Uint8Array(size)], 'foto.jpg', { type }));
  return form;
};

beforeEach(() => {
  state.userId = 'user-1';
  state.user = { imageKey: null };
  state.updates = [];
  vi.clearAllMocks();
});

describe('updateProfileName', () => {
  it('guarda nombre, apellido y el nombre completo', async () => {
    const result = await actions.updateProfileName({ firstName: ' Ana ', lastName: 'Pérez' });
    expect(result).toEqual({ ok: true, data: undefined });
    expect(state.updates).toEqual([{ firstName: 'Ana', lastName: 'Pérez', name: 'Ana Pérez' }]);
  });

  it('rechaza un nombre vacío', async () => {
    expect(await actions.updateProfileName({ firstName: '', lastName: 'Pérez' })).toEqual({
      ok: false,
      error: 'Requerido',
    });
    expect(state.updates).toHaveLength(0);
  });

  it('sin sesión no toca nada', async () => {
    state.userId = null;
    expect(await actions.updateProfileName({ firstName: 'Ana', lastName: 'Pérez' })).toEqual({
      ok: false,
      error: 'Tu sesión venció. Volvé a iniciar sesión',
    });
  });
});

describe('uploadProfileAvatar', () => {
  it('sube la foto a la carpeta del usuario y guarda la clave y la URL', async () => {
    const result = await actions.uploadProfileAvatar(image());
    expect(result.ok).toBe(true);
    const [update] = state.updates;
    expect(update.imageKey).toMatch(/^users\/user-1\/avatar\//);
    expect(update.image).toBe(`/api/storage/${update.imageKey}`);
    expect(result).toEqual({ ok: true, data: { imageUrl: update.image } });
  });

  it('borra la foto anterior', async () => {
    state.user = { imageKey: 'users/user-1/avatar/vieja.jpg' };
    await actions.uploadProfileAvatar(image());
    expect(deleteFile).toHaveBeenCalledWith('users/user-1/avatar/vieja.jpg');
  });

  it('si no se puede borrar la anterior, igual queda la nueva', async () => {
    state.user = { imageKey: 'users/user-1/avatar/vieja.jpg' };
    vi.mocked(deleteFile).mockRejectedValueOnce(new Error('S3 caído'));
    expect((await actions.uploadProfileAvatar(image())).ok).toBe(true);
  });

  it('rechaza tipos no permitidos y archivos de más de 5 MB', async () => {
    expect(await actions.uploadProfileAvatar(image('application/pdf'))).toEqual({
      ok: false,
      error: 'Usá una imagen JPG, PNG o WebP',
    });
    expect(await actions.uploadProfileAvatar(image('image/png', 5 * 1024 * 1024 + 1))).toEqual({
      ok: false,
      error: 'La imagen no puede superar los 5 MB',
    });
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it('un error del storage no expone el detalle', async () => {
    vi.mocked(uploadFile).mockRejectedValueOnce(new Error('connection refused'));
    expect(await actions.uploadProfileAvatar(image())).toEqual({
      ok: false,
      error: 'No se pudo subir la foto',
    });
  });
});

describe('removeProfileAvatar', () => {
  it('quita la foto del usuario y la borra del storage', async () => {
    state.user = { imageKey: 'users/user-1/avatar/vieja.jpg' };
    expect(await actions.removeProfileAvatar()).toEqual({ ok: true, data: undefined });
    expect(state.updates).toEqual([{ imageKey: null, image: null }]);
    expect(deleteFile).toHaveBeenCalledWith('users/user-1/avatar/vieja.jpg');
  });
});
