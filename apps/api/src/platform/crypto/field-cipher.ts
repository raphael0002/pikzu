import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;

/**
 * Column-level encryption for personal data (phones, addresses, KYC, payout details).
 *
 * Token format: `v<keyVersion>.<iv>.<authTag>.<ciphertext>` (base64url parts).
 * `context` is bound as GCM additional data, so a ciphertext copied into another
 * column (e.g. a phone into a KYC field) fails to decrypt.
 * Keys rotate by prepending a new version; old versions stay for decryption.
 */
export class FieldCipher {
  private readonly keys = new Map<number, Buffer>();
  private readonly activeVersion: number;
  private readonly blindKey: Buffer;

  constructor(keySpec: string, blindIndexKey: string) {
    const entries = keySpec
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
    if (entries.length === 0) throw new Error('FIELD_ENCRYPTION_KEYS must contain at least one key');

    for (const entry of entries) {
      const [versionText, encoded] = entry.split(':');
      const version = Number(versionText);
      if (!Number.isInteger(version) || version < 1 || !encoded) {
        throw new Error(
          `Invalid encryption key entry "${versionText ?? ''}:…" (expected "<version>:<base64>")`,
        );
      }
      const key = Buffer.from(encoded, 'base64');
      if (key.length !== 32) throw new Error(`Encryption key v${version} must be 32 bytes`);
      this.keys.set(version, key);
    }
    this.activeVersion = Number(entries[0]!.split(':')[0]);
    this.blindKey = Buffer.from(blindIndexKey, 'utf8');
  }

  encrypt(plaintext: string, context: string): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, this.keys.get(this.activeVersion)!, iv);
    cipher.setAAD(Buffer.from(context, 'utf8'));
    const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    return [`v${this.activeVersion}`, iv, cipher.getAuthTag(), ciphertext]
      .map((part) => (typeof part === 'string' ? part : part.toString('base64url')))
      .join('.');
  }

  decrypt(token: string, context: string): string {
    const [versionPart, ivPart, tagPart, dataPart] = token.split('.');
    if (!versionPart?.startsWith('v') || !ivPart || !tagPart || dataPart === undefined) {
      throw new Error('Malformed encrypted value');
    }
    const key = this.keys.get(Number(versionPart.slice(1)));
    if (!key) throw new Error(`Unknown encryption key version ${versionPart}`);

    const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(ivPart, 'base64url'));
    decipher.setAAD(Buffer.from(context, 'utf8'));
    decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(dataPart, 'base64url')), decipher.final()]).toString(
      'utf8',
    );
  }

  encryptJson(value: unknown, context: string): string {
    return this.encrypt(JSON.stringify(value), context);
  }

  decryptJson<T>(token: string, context: string): T {
    return JSON.parse(this.decrypt(token, context)) as T;
  }

  /** Keyed hash for equality lookups on encrypted values (trimmed, lower-cased). */
  blindIndex(value: string): string {
    return createHmac('sha256', this.blindKey).update(value.trim().toLowerCase()).digest('hex');
  }
}
