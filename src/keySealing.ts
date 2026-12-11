type SodiumModule = typeof import('libsodium-wrappers');

let sodiumModulePromise: Promise<SodiumModule> | null = null;

async function loadSodium(): Promise<SodiumModule> {
  if (sodiumModulePromise === null) {
    sodiumModulePromise = import('libsodium-wrappers').then(async (module) => {
      // Vite/vitest отдают CJS-сборку libsodium-wrappers: рабочее API —
      // в default-экспорте, а не в именованных экспортах.
      const sodium = (('default' in module ? module.default : module) ??
        module) as unknown as SodiumModule;
      await sodium.ready;
      return sodium;
    });
  }
  return sodiumModulePromise;
}

/**
 * Шифрует значение sealed box'ом (libsodium crypto_box_seal) публичным
 * ключом Actions репозитория — ровно то, что ожидает GitHub Secrets API.
 * Значение существует только в аргументе и возвращённом шифротексте:
 * модуль ничего не сохраняет, не логирует и не держит в состоянии.
 * Загрузка libsodium ленивая, чтобы не грузить wasm всем посетителям.
 */
export async function sealToBase64(
  plaintext: string,
  publicKeyBase64: string,
): Promise<string> {
  const sodium = await loadSodium();
  const publicKey = sodium.from_base64(publicKeyBase64, sodium.base64_variants.ORIGINAL);
  const sealed = sodium.crypto_box_seal(sodium.from_string(plaintext), publicKey);
  return sodium.to_base64(sealed, sodium.base64_variants.ORIGINAL);
}
