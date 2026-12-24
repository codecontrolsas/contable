# Editar el perfil del usuario (ticket 977)

## Por qué
El usuario no puede cambiar nada de su cuenta. El ticket pide editar nombre y apellido, avatar y contraseña.

## Diseño aprobado
- Ítem **Mi perfil** en el menú del usuario (sidebar) → `/dashboard/profile`. Cada uno edita solo lo suyo: no hay permisos de rol, alcanza con la sesión.
- **Datos personales:** nombre y apellido obligatorios (máx. 100, como en el alta). El email se muestra pero no se edita. Se actualizan `firstName`, `lastName` y `name` ("Nombre Apellido").
- **Avatar:** JPG, PNG o WebP de hasta 5 MB; se achica en el navegador antes de subirlo. Se guarda en `users/{userId}/avatar` y en el usuario quedan `imageKey` e `image` (URL de `/api/storage`). La foto anterior se borra. Se puede quitar.
- **Contraseña:** actual + nueva + repetir, con las reglas del alta (8 caracteres, una mayúscula, un número) y distinta de la actual. Casilla "Cerrar sesión en los otros dispositivos", marcada de entrada. Se hace con `authClient.changePassword` en el cliente porque, si revoca las otras sesiones, Better Auth emite una cookie de sesión nueva.

## Fuera de alcance
Cambiar el email, eliminar la cuenta.

## Enfoques
- Nombre y avatar: server actions con Prisma (sin `cookieCache`, la sesión se lee de la base, así que alcanza con `refetch()` de `useSession`). Elegido: se pueden testear y validar en el servidor.
- Contraseña por server action con `auth.api.changePassword`: descartado, el proyecto no usa el plugin `nextCookies` y la cookie de la sesión nueva no llegaría al navegador.
