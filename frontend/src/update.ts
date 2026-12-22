import { CheckUpdate } from '../wailsjs/go/main/App';
import type { main } from '../wailsjs/go/models';

export async function checkForUpdates(current: string): Promise<main.UpdateInfo | null> {
  if (!current || current === 'dev') return null; // в dev-сборке не дёргаем GitHub
  try {
    const info = await CheckUpdate();
    return info && info.hasUpdate ? info : null;
  } catch {
    return null; // сеть/лимиты — молча считаем, что обновлений нет
  }
}