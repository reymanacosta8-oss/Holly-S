export function setupPush(db, storeId, appType = 'customer') {
  const enable = document.createElement('button');
  const disable = document.createElement('button');
  const status = document.createElement('p');

  enable.textContent = 'Activar notificaciones';
  disable.textContent = 'Desactivar notificaciones';

  enable.type = disable.type = 'button';
  status.setAttribute('role', 'status');

  async function request(body) {
    const { data, error } = await db.functions.invoke(
      'hm-push', { body }
    );
    if (error || data?.error) {
      throw new Error(data?.error || error.message);
    }
    return data;
  }

  enable.onclick = async () => {
    enable.disabled = true;
    try {
      if (!('serviceWorker' in navigator) ||
          !('PushManager' in window) ||
          !('Notification' in window)) {
        throw new Error(
          'Agrega la app a la pantalla de inicio y ábrela desde allí.'
        );
      }

      const permission = await Notification.requestPermission();

      if (permission !== 'granted') {
        throw new Error('Permiso no concedido');
      }

      const { data } = await db.auth.getSession();
      if (!data.session) {
        throw new Error('Inicia sesión primero');
      }

      await navigator.serviceWorker.register(
        './hm-push-sw.js', { scope: './' }
      );

      const reg = await navigator.serviceWorker.ready;
      const { publicKey } = await request({
        action: 'public_key'
      });

      const base64 = publicKey
        .replace(/-/g, '+')
        .replace(/_/g, '/');

      const key = Uint8Array.from(
        atob(base64.padEnd(
          Math.ceil(base64.length / 4) * 4, '='
        )),
        c => c.charCodeAt(0)
      );

      let sub = await reg.pushManager.getSubscription();

      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: key
        });
      }

      await request({
        action: 'subscribe',
        store_id: storeId,
        app_type: appType,
        subscription: sub.toJSON()
      });

      status.textContent = 'Dispositivo registrado correctamente';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      enable.disabled = false;
    }
  };

  async function unsubscribe() {
    if (!('serviceWorker' in navigator)) return;

    const reg = await navigator.serviceWorker
      .getRegistration('./');

    const sub = await reg?.pushManager.getSubscription();

    if (sub) {
      await request({
        action: 'unsubscribe',
        endpoint: sub.endpoint
      });
      await sub.unsubscribe();
    }
  }

  disable.onclick = async () => {
    try {
      await unsubscribe();
      status.textContent = 'Notificaciones desactivadas';
    } catch (error) {
      status.textContent = error.message;
    }
  };

  const logout = document.getElementById('logout');
  logout.before(enable, disable, status);

  return { unsubscribe };
}
