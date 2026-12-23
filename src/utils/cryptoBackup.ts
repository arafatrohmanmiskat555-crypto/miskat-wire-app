async function deriveAesKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt.buffer as ArrayBuffer,
      iterations: 120000,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptBackupPayload(
  payload: unknown,
  passphrase: string,
): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt);
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    key,
    plaintext,
  );

  const toB64 = (buf: Uint8Array) => btoa(String.fromCharCode(...buf));
  return JSON.stringify(
    {
      format: 'mishkat-wire-e2ee-backup-v1',
      salt: toB64(salt),
      iv: toB64(iv),
      ciphertext: toB64(new Uint8Array(ciphertext)),
      createdAt: Date.now(),
    },
    null,
    2,
  );
}

export async function decryptBackupPayload(
  encryptedJson: string,
  passphrase: string,
): Promise<unknown> {
  const parsed = JSON.parse(encryptedJson) as {
    format?: string;
    salt?: string;
    iv?: string;
    ciphertext?: string;
  };
  if (
    parsed.format !== 'mishkat-wire-e2ee-backup-v1' ||
    !parsed.salt ||
    !parsed.iv ||
    !parsed.ciphertext
  ) {
    throw new Error('Invalid Mishkat Wire Chat encrypted backup file.');
  }
  const fromB64 = (s: string) =>
    Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));

  const salt = fromB64(parsed.salt);
  const iv = fromB64(parsed.iv);
  const cipher = fromB64(parsed.ciphertext);
  const key = await deriveAesKey(passphrase, salt);

  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    key,
    cipher,
  );
  return JSON.parse(new TextDecoder().decode(decrypted));
}
