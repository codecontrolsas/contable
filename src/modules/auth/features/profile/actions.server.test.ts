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

const JPEG = [0xff, 0xd8, 0xff, 0xe0];
const image = (type = 'image/jpeg', size = 1000, name = 'foto.jpg', head = JPEG) => {
  const content = new Uint8Array(size);
  content.set(head);
  const form = new FormData();
  form.set('file', new File([content], name, { type }));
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
    expect(update.imageKey).toMatch(/^users\/user-1\/avatar\/avatar\.jpg$/);
    expect(update.image).toBe(`/api/storage/${update.imageKey}`);
    expect(update.imageUrl).toBe(update.image);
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

  it('la extensión sale del contenido, no del nombre que manda el navegador', async () => {
    const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    await actions.uploadProfileAvatar(image('image/jpeg', 1000, 'x.docx', png));
    expect(state.updates[0].imageKey).toBe('users/user-1/avatar/avatar.png');
  });

  it('rechaza un archivo que dice ser imagen pero no lo es', async () => {
    const zip = [0x50, 0x4b, 0x03, 0x04];
    expect(await actions.uploadProfileAvatar(image('image/png', 1000, 'x.docx', zip))).toEqual({
      ok: false,
      error: 'Usá una imagen JPG, PNG o WebP',
    });
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it('rechaza tipos no permitidos y archivos de más de 5 MB', async () => {
    expect(await actions.uploadProfileAvatar(image('application/pdf', 1000, 'f.pdf', [0x25, 0x50, 0x44, 0x46]))).toEqual({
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
    expect(state.updates).toEqual([{ imageKey: null, image: null, imageUrl: null }]);
    expect(deleteFile).toHaveBeenCalledWith('users/user-1/avatar/vieja.jpg');
  });
});
